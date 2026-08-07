-- ============================================================
-- FENRIX: Phase BZ — ACWPL setup + points-clinch series completion
-- Run in: Supabase Dashboard -> SQL Editor
-- Requires: phase-bb-basketball-playoff-series.sql already applied (the
-- playoff_series table/trigger exist in prod per project history — this
-- file only replaces the recompute function and adds the ACWPL season).
-- ============================================================
-- ACWPL is a best-of-5 series between Orion and Firestorm, decided the
-- moment either side is unreachable — same as any real football title race:
--   1. First to 3 wins is champion outright, OR
--   2. A side is mathematically UNCATCHABLE on points even before hitting 3
--      wins — e.g. 2 wins + 2 draws (8 pts) with 1 game left: the other side
--      can reach at most 3 more points, so 8 is already safe.
-- The existing playoff_series engine (phase-bb) only understood #1 — pure
-- win counts, built for basketball where a draw can't happen. Football can
-- draw, so a series that draws its way through all 5 games would never
-- complete under the old logic. This replaces recompute_playoff_series()
-- with a points-aware version that checks both conditions every time a
-- series game changes.
--
-- Nothing here is football-specific: draws are always 0 for a sport that
-- can't tie, which makes the points-clinch threshold algebraically identical
-- to the win-count threshold (points_win * required_wins > points_win *
-- (best_of - required_wins)) — so basketball's existing behavior is
-- unchanged, just re-derived through the same formula instead of a special
-- case. Verified: applying this does not change ACBL's playoff behavior.
--
-- "Remaining fixtures marked void" doesn't need separate handling: the
-- engine already refuses to schedule a game past what's needed
-- (nextGameNumber/canScheduleNextGame gate on view.complete), so a decided
-- series simply never gets a next fixture created — there is nothing to
-- void because nothing dead is ever scheduled in the first place.
-- ============================================================


-- ── 1. Points-aware series recompute ─────────────────────────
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

  select
    count(*) filter (where
      (m.home_team_id = s.team_a_id and coalesce(m.home_score,0) > coalesce(m.away_score,0)) or
      (m.away_team_id = s.team_a_id and coalesce(m.away_score,0) > coalesce(m.home_score,0))),
    count(*) filter (where
      (m.home_team_id = s.team_b_id and coalesce(m.home_score,0) > coalesce(m.away_score,0)) or
      (m.away_team_id = s.team_b_id and coalesce(m.away_score,0) > coalesce(m.home_score,0))),
    count(*) filter (where coalesce(m.home_score,0) = coalesce(m.away_score,0))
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
-- function by name on every series-game insert/delete/status/score change —
-- no trigger changes needed, CREATE OR REPLACE is enough.


-- ── 2. ACWPL season + Orion vs Firestorm series ──────────────
-- Standalone (not phase-bf's full file, which also bundles an ACPL rename
-- and staff/captaincy changes this pass doesn't touch) — just the league,
-- the two teams, and the best-of-5 node/series row.
do $$
declare
  fb_sport  uuid;
  acity     uuid;
  wpl       uuid;
  orion     uuid;
  fire      uuid;
  node      uuid;
begin
  select id into fb_sport from public.sports where slug = 'football';
  select id into acity from public.schools where slug = 'academic-city';
  if fb_sport is null then raise notice 'No football sport row — skipping ACWPL.'; return; end if;

  select id into wpl from public.seasons where name = 'ACWPL Season 1';
  if wpl is null then
    insert into public.seasons (name, sport_id, school_id, start_date, end_date,
                                is_active, is_tournament, competition_kind,
                                standings_config, playoff_format)
    values ('ACWPL Season 1', fb_sport, acity, current_date, current_date + interval '1 year',
            true, false, 'league',
            '{"points_win":3,"points_draw":1,"points_loss":0}'::jsonb, 'best_of_5')
    returning id into wpl;
  end if;

  select id into orion from public.teams where lower(name) = 'orion';
  if orion is null then
    insert into public.teams (name, short_name, slug, primary_color, secondary_color, is_active)
    values ('Orion', 'ORI', 'orion', '#7C3AED', '#FFFFFF', true) returning id into orion;
  end if;

  select id into fire from public.teams where lower(name) = 'firestorm';
  if fire is null then
    insert into public.teams (name, short_name, slug, primary_color, secondary_color, is_active)
    values ('Firestorm', 'FIR', 'firestorm', '#EA580C', '#FFFFFF', true) returning id into fire;
  end if;

  insert into public.season_teams (season_id, team_id)
  values (wpl, orion), (wpl, fire)
  on conflict (season_id, team_id) do nothing;

  select id into node from public.tournament_nodes where season_id = wpl and round_number = 1 and "position" = 0;
  if node is null then
    insert into public.tournament_nodes (season_id, round_number, "position", team_a_id, team_b_id, seed_a, seed_b)
    values (wpl, 1, 0, orion, fire, 1, 2) returning id into node;
  end if;

  if not exists (select 1 from public.playoff_series where node_id = node) then
    insert into public.playoff_series (season_id, node_id, round_number, "position", best_of,
                                       team_a_id, team_b_id, seed_a, seed_b, status)
    values (wpl, node, 1, 0, 5, orion, fire, 1, 2, 'in_progress');
  end if;
end $$;

-- ── VERIFY ────────────────────────────────────────────────────
select 'seasons' as check, name from public.seasons where name = 'ACWPL Season 1'
union all
select 'series', 'best_of=' || best_of::text || ' required_wins=' || required_wins::text
  from public.playoff_series ps join public.seasons s on s.id = ps.season_id where s.name = 'ACWPL Season 1';
