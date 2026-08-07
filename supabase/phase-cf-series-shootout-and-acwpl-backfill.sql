-- ============================================================
-- FENRIX: Phase CF — Series engine misses shootout winners + ACWPL backfill
-- Run in: Supabase Dashboard -> SQL Editor
-- CREATE OR REPLACE, so it's safe to run whether prod currently has phase-bb's
-- or phase-bz's version of the function live — this supersedes either one.
-- Requires phase-bw-penalty-shootout.sql already applied (that's what
-- populates matches.home_shootout_score/away_shootout_score in the first
-- place; without it this is a no-op change in behavior).
-- ============================================================
-- BUG REPORT: the ACWPL Championship Series card (Orion vs Firestorm) showed
-- "SERIES NOT STARTED" / 0-0 / 0 PLAYED even after Game 1 finished 4-4, with
-- Firestorm winning 4-2 on penalties.
--
-- Two separate bugs, both fixed here:
--
-- 1. DATA BUG — Game 1 (and the already-scheduled Game 2) were created
--    through the general "New Match" admin form instead of the series
--    scheduler (scheduleSeriesGame in admin/tournaments/actions.ts), so
--    neither match ever got matches.playoff_series_id / series_game_number
--    set. recompute_playoff_series() only tallies
--    `matches where playoff_series_id = p_series_id` — an unlinked match is
--    completely invisible to it, which alone explains "0 PLAYED".
--
-- 2. LOGIC BUG (the real root cause) — recompute_playoff_series() (phase-bz)
--    only ever compares home_score to away_score to decide a game's winner.
--    A penalty shootout does NOT change the stored score (phase-bw keeps the
--    match at its drawn scoreline by design — see that file's header), so a
--    shootout-decided game reads as a plain draw to this function: neither
--    team's win tally moves, and the game folds into the points-clinch
--    "draws" bucket instead. For a genuine league draw that's correct: for a
--    knockout series game that went to penalties specifically because the
--    tie needed a winner, it's wrong — that team won the game, not drew it.
--    advance_bracket_winner() (phase-bw) already treats a shootout tally as
--    decisive for single-elim bracket advancement; this brings the series
--    engine in line with that same convention.
--
-- Nothing here is ACWPL-specific: the shootout check is guarded by
-- home_shootout_score/away_shootout_score both being non-null and unequal,
-- which is only ever true for a football match that actually went to
-- penalties. Sports without a shootout convention (basketball) always have
-- both columns NULL, so this is a no-op for them — verified against phase-bz's
-- own note that its points-clinch math is algebraically inert for basketball.
-- ============================================================


-- ── 1. Shootout-aware series recompute ───────────────────────
create or replace function public.recompute_playoff_series(p_series_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  s               record;
  cfg             jsonb;
  pts_win         int;
  pts_draw        int;
  a_wins          int;
  b_wins          int;
  draws           int;
  games_played    int;
  games_remaining int;
  a_points        int;
  b_points        int;
  a_max_points    int;
  b_max_points    int;
  win_team        uuid;
  win_seed        int;
  new_status      text;
  node            record;
  parent_id       uuid;
begin
  select * into s from playoff_series where id = p_series_id;
  if s is null then return; end if;

  select se.standings_config into cfg from seasons se where se.id = s.season_id;
  pts_win  := coalesce((cfg->>'points_win')::int, 3);
  pts_draw := coalesce((cfg->>'points_draw')::int, 1);

  -- A drawn scoreline with a decisive shootout tally is a WIN for the
  -- shootout winner, not a draw — mirrors advance_bracket_winner()'s own
  -- shootout tiebreak (phase-bw). Everything else is unchanged from phase-bz.
  select
    count(*) filter (where
      (m.home_team_id = s.team_a_id and coalesce(m.home_score,0) > coalesce(m.away_score,0)) or
      (m.away_team_id = s.team_a_id and coalesce(m.away_score,0) > coalesce(m.home_score,0)) or
      (coalesce(m.home_score,0) = coalesce(m.away_score,0)
        and m.home_shootout_score is not null and m.away_shootout_score is not null
        and m.home_shootout_score <> m.away_shootout_score
        and ((m.home_team_id = s.team_a_id and m.home_shootout_score > m.away_shootout_score) or
             (m.away_team_id = s.team_a_id and m.away_shootout_score > m.home_shootout_score)))),
    count(*) filter (where
      (m.home_team_id = s.team_b_id and coalesce(m.home_score,0) > coalesce(m.away_score,0)) or
      (m.away_team_id = s.team_b_id and coalesce(m.away_score,0) > coalesce(m.home_score,0)) or
      (coalesce(m.home_score,0) = coalesce(m.away_score,0)
        and m.home_shootout_score is not null and m.away_shootout_score is not null
        and m.home_shootout_score <> m.away_shootout_score
        and ((m.home_team_id = s.team_b_id and m.home_shootout_score > m.away_shootout_score) or
             (m.away_team_id = s.team_b_id and m.away_shootout_score > m.home_shootout_score)))),
    count(*) filter (where coalesce(m.home_score,0) = coalesce(m.away_score,0)
      and not (m.home_shootout_score is not null and m.away_shootout_score is not null
               and m.home_shootout_score <> m.away_shootout_score))
  into a_wins, b_wins, draws
  from matches m
  where m.playoff_series_id = p_series_id and m.status = 'finished';

  games_played    := a_wins + b_wins + draws;
  games_remaining := greatest(s.best_of - games_played, 0);
  a_points        := a_wins * pts_win + draws * pts_draw;
  b_points        := b_wins * pts_win + draws * pts_draw;
  a_max_points    := a_points + games_remaining * pts_win;
  b_max_points    := b_points + games_remaining * pts_win;

  -- Condition 1: outright, first to required_wins.
  if s.team_a_id is not null and a_wins >= s.required_wins then
    win_team := s.team_a_id;
  elsif s.team_b_id is not null and b_wins >= s.required_wins then
    win_team := s.team_b_id;

  -- Condition 2: mathematically uncatchable on points, before either side
  -- reaches required_wins. Only meaningful with games left to play; once
  -- games_remaining = 0 with no win-count winner, that's a genuine deadlock
  -- (equal wins, enough draws) that a formula shouldn't silently resolve —
  -- left in_progress for an admin to schedule a decider.
  elsif games_remaining > 0 and s.team_a_id is not null and s.team_b_id is not null then
    if a_points > b_max_points then
      win_team := s.team_a_id;
    elsif b_points > a_max_points then
      win_team := s.team_b_id;
    else
      win_team := null;
    end if;
  else
    win_team := null;
  end if;

  if win_team is not null then
    new_status := 'complete';
  elsif s.team_a_id is not null and s.team_b_id is not null then
    new_status := 'in_progress';
  else
    new_status := 'pending';
  end if;

  update playoff_series
    set team_a_wins = a_wins,
        team_b_wins = b_wins,
        winner_team_id = win_team,
        status = new_status
    where id = p_series_id;

  select * into node from tournament_nodes where id = s.node_id;
  if node is null or node.parent_node_id is null then return; end if;

  select ps.id into parent_id from playoff_series ps where ps.node_id = node.parent_node_id;
  if parent_id is null then return; end if;

  win_seed := case when win_team = s.team_a_id then s.seed_a
                   when win_team = s.team_b_id then s.seed_b
                   else null end;

  if s."position" % 2 = 0 then
    update playoff_series set team_a_id = win_team, seed_a = win_seed where id = parent_id;
  else
    update playoff_series set team_b_id = win_team, seed_b = win_seed where id = parent_id;
  end if;
end;
$$;

-- Existing trg_series_game_change trigger (phase-bb) already calls this
-- function by name on every series-game insert/delete/status/score/shootout
-- change — no trigger changes needed, CREATE OR REPLACE is enough. (The
-- trigger's `update of` column list already includes home_score/away_score;
-- phase-bw's update_match_score() writes the shootout columns in the SAME
-- statement as home_score/away_score, so this recompute always sees fresh
-- shootout data without needing home_shootout_score/away_shootout_score
-- added to the trigger's watch list.)


-- ── 2. Backfill: link the ACWPL games that predate this fix ──
-- Two Orion vs Firestorm matches exist for ACWPL Season 1 but were created
-- via the general match form, not the series scheduler, so they were never
-- linked to the series. Game 1 already finished 4-4, Firestorm won 4-2 on
-- penalties; Game 2 is scheduled. Linking them fires trg_series_game_change,
-- which recomputes the series under the fixed function above.
update public.matches
   set playoff_series_id = '48c1657c-63e8-4ebf-a97a-8286f84d18df',
       series_game_number = 1
 where id = 'ca307281-c48a-40b3-ade7-c2154fbdfebf'
   and playoff_series_id is null;

update public.matches
   set playoff_series_id = '48c1657c-63e8-4ebf-a97a-8286f84d18df',
       series_game_number = 2
 where id = '6ec62c09-a8ad-4fa6-88cf-6d6587da09c0'
   and playoff_series_id is null;

-- Explicit recompute too, so this script is correct even if the two matches
-- above were already linked by some other path (the UPDATEs would then be
-- no-ops and the trigger wouldn't fire).
select public.recompute_series_and_ancestors('48c1657c-63e8-4ebf-a97a-8286f84d18df');

-- ── VERIFY ────────────────────────────────────────────────────
select 'series' as check, team_a_wins, team_b_wins, status, winner_team_id
  from public.playoff_series where id = '48c1657c-63e8-4ebf-a97a-8286f84d18df';

select 'phase-cf applied' as status;
