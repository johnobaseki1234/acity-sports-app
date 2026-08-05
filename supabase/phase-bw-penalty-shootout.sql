-- ============================================================
-- FENRIX: Phase BW — Penalty shootouts: make the ledger period-aware
-- Run in: Supabase Dashboard -> SQL Editor
-- ============================================================
-- Fenrix already had a shootout CONVENTION and a full display layer
-- (src/lib/football/matchPhases.ts, FootballMatchHero, FootballMatchSummary):
--
--     period 1-2  regulation      period 3-4  extra time      period 5+  shootout
--     a kick is a `penalty_scored` / `penalty_miss` event in period >= 5
--
-- matchPhases.ts said outright that nothing could produce those periods yet
-- because the scorer console ends a football match at period 2. Wiring the
-- console is the app-side half of this change; this file is the DB half.
--
-- THE BUG THIS FIXES — the convention was never safe to actually produce.
-- `penalty_scored` is worth 1 in football's scoring_rules, and neither
-- update_match_score() nor player_stats filters on period. So the moment a
-- real shootout kick was logged:
--   • update_match_score() would add it to home_score/away_score — a 1-1 draw
--     won 4-2 on penalties would have been stored as a 5-3 win, corrupting
--     the result, the standings and the goal difference;
--   • player_stats would count every converted kick as a career goal; and
--   • phase-bv's goalkeeper `ga` CTE would charge kicks to the opposing
--     keeper as goals conceded.
-- The client-side reader (goalsByPeriod) already skipped period >= 5, but the
-- database is the authority for match.home_score, so the client was right and
-- alone. Everything below teaches the DB the same period rule.
--
-- Football only: the period >= 5 guard is applied via the sport slug, so
-- basketball overtime (period 5+ is legitimate scoring there) is untouched.
-- ============================================================

-- ── 1. Shootout tally columns ───────────────────────────────
-- Derived, never client-written. These exist so the bracket trigger can read
-- a winner cheaply without re-aggregating the ledger; the UI keeps deriving
-- its kick-by-kick sheet from match_events as it already does.
alter table public.matches add column if not exists home_shootout_score int;
alter table public.matches add column if not exists away_shootout_score int;

comment on column public.matches.home_shootout_score is
  'Derived by update_match_score() from non-voided penalty_scored events in period >= 5 (football shootout convention). NULL when no shootout was taken. Never written by the client.';

-- ── 2. Score trigger: exclude the shootout, tally it separately ──
create or replace function update_match_score()
returns trigger language plpgsql security definer as $$
declare
  sport_rules jsonb;
  sport_slug text;
  home_id uuid;
  away_id uuid;
  new_home int := 0;
  new_away int := 0;
  m_id uuid := coalesce(new.match_id, old.match_id);
  v_home_sets int[];
  v_away_sets int[];
  v_home_sets_won int := 0;
  v_away_sets_won int := 0;
  so_home int := 0;
  so_away int := 0;
  so_total int := 0;
  -- Football's shootout period floor. Mirrors FOOTBALL_SHOOTOUT_PERIOD in
  -- src/lib/football/matchPhases.ts — keep the two in step.
  shootout_period constant int := 5;
begin
  select m.home_team_id, m.away_team_id, s.scoring_rules, s.slug
    into home_id, away_id, sport_rules, sport_slug
    from matches m
    join seasons se on se.id = m.season_id
    join sports s on s.id = se.sport_id
    where m.id = m_id;

  if sport_slug = 'volleyball' then
    select
      coalesce(array_agg(set_home order by period), '{}'),
      coalesce(array_agg(set_away order by period), '{}'),
      coalesce(count(*) filter (where set_home > set_away), 0),
      coalesce(count(*) filter (where set_away > set_home), 0)
    into v_home_sets, v_away_sets, v_home_sets_won, v_away_sets_won
    from (
      select
        me.period,
        count(*) filter (
          where me.voided_at is null and (me.details->>'point_to') = 'home'
        ) as set_home,
        count(*) filter (
          where me.voided_at is null and (me.details->>'point_to') = 'away'
        ) as set_away
      from match_events me
      where me.match_id = m_id
      group by me.period
      having exists (
        select 1 from match_events se
        where se.match_id = m_id
          and se.period = me.period
          and se.event_type = 'set_end'
          and se.voided_at is null
      )
    ) completed_sets;

    update matches
      set home_score = v_home_sets_won,
          away_score = v_away_sets_won,
          home_sets  = v_home_sets,
          away_sets  = v_away_sets
      where id = m_id;

    return coalesce(new, old);
  end if;

  -- Match score. For football, shootout-period events are NOT goals.
  select
    coalesce(sum(case when me.team_id = home_id then (sport_rules->>(me.event_type))::int else 0 end), 0),
    coalesce(sum(case when me.team_id = away_id then (sport_rules->>(me.event_type))::int else 0 end), 0)
  into new_home, new_away
  from match_events me
  where me.match_id = m_id
    and me.voided_at is null
    and (sport_rules->>(me.event_type)) is not null
    and not (sport_slug = 'football' and coalesce(me.period, 1) >= shootout_period);

  -- Shootout tally, football only.
  if sport_slug = 'football' then
    select
      coalesce(count(*) filter (where me.event_type = 'penalty_scored' and me.team_id = home_id), 0),
      coalesce(count(*) filter (where me.event_type = 'penalty_scored' and me.team_id = away_id), 0),
      count(*)
    into so_home, so_away, so_total
    from match_events me
    where me.match_id = m_id
      and me.voided_at is null
      and coalesce(me.period, 1) >= shootout_period
      -- 'penalty_missed' is a legacy spelling kept alive by matchPhases.ts.
      and me.event_type in ('penalty_scored', 'penalty_miss', 'penalty_missed');
  end if;

  update matches
    set home_score = new_home,
        away_score = new_away,
        -- No kicks on the ledger => no shootout. NULL (not 0) so the UI can
        -- tell "not taken" from "taken and nobody converted".
        home_shootout_score = case when so_total = 0 then null else so_home end,
        away_shootout_score = case when so_total = 0 then null else so_away end
  where id = m_id;

  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_update_match_score on match_events;
create trigger trg_update_match_score
  after insert or delete or update on match_events
  for each row execute function update_match_score();

-- ── 3. player_stats: shootout kicks are not career goals ────
-- Full-view replace carrying phase-bv's goalkeeper spell logic forward. The
-- only change is the new `not_shootout` guard, applied to the goal tally and
-- to the keeper's goals-against so a shootout inflates neither.
create or replace view player_stats as
with kick as (
  -- One place that decides "this event is a shootout kick", so the rule can't
  -- drift between the CTEs below.
  select me.*,
    (s.slug = 'football' and coalesce(me.period, 1) >= 5) as is_shootout
  from match_events me
  join matches m  on m.id = me.match_id
  join seasons se on se.id = m.season_id
  join sports  s  on s.id = se.sport_id
),
ev as (
  select
    k.player_id as pid,
    count(*) filter (where k.event_type in ('goal','penalty_scored') and not k.is_shootout) as goals,
    count(*) filter (where k.event_type = 'yellow_card')                                    as yellow_cards,
    count(*) filter (where k.event_type = 'red_card')                                       as red_cards,
    count(*) filter (where k.event_type = 'own_goal')                                       as own_goals,
    count(*) filter (where k.event_type = 'save')                                           as saves,
    count(*) filter (where k.event_type = 'shot_on_target')                                 as shots_on_target,
    count(*) filter (where k.event_type = 'shot_missed')                                    as shots_missed,
    count(*) filter (where k.event_type = 'tackle')                                         as tackles,
    count(*) filter (where k.event_type = 'interception')                                   as interceptions,
    count(*) filter (where k.event_type = 'clearance')                                      as clearances,
    count(*) filter (where k.event_type = 'shot_blocked')                                   as shots_blocked,
    count(*) filter (where k.event_type = 'points_2')                                       as two_pointers_made,
    count(*) filter (where k.event_type in ('points_2','missed_2pt'))                        as two_pointers_attempted,
    count(*) filter (where k.event_type = 'points_3')                                       as three_pointers_made,
    count(*) filter (where k.event_type in ('points_3','missed_3pt'))                        as three_pointers_attempted,
    count(*) filter (where k.event_type = 'free_throw_made')                                 as free_throws_made,
    count(*) filter (where k.event_type in ('free_throw_made','free_throw_missed'))          as free_throws_attempted,
    count(*) filter (where k.event_type in ('rebound','rebound_offensive','rebound_defensive')) as rebounds,
    count(*) filter (where k.event_type = 'rebound_offensive')                               as offensive_rebounds,
    count(*) filter (where k.event_type = 'rebound_defensive')                               as defensive_rebounds,
    count(*) filter (where k.event_type = 'steal')                                          as steals,
    count(*) filter (where k.event_type = 'block')                                          as blocks,
    count(*) filter (where k.event_type = 'turnover')                                        as turnovers,
    count(*) filter (where k.event_type = 'foul')                                            as personal_fouls,
    count(*) filter (where k.event_type = 'technical_foul')                                  as technical_fouls,
    count(*) filter (where k.event_type = 'kill')                                           as vb_kills,
    count(*) filter (where k.event_type = 'ace')                                            as vb_aces,
    count(*) filter (where k.event_type = 'block')                                          as vb_blocks,
    count(*) filter (where k.event_type = 'block_assist')                                   as vb_block_assists,
    count(*) filter (where k.event_type = 'dig')                                            as vb_digs,
    count(*) filter (where k.event_type = 'assist')                                         as vb_set_assists,
    count(*) filter (where k.event_type = 'attack_error')                                   as vb_attack_errors,
    count(*) filter (where k.event_type = 'service_error')                                  as vb_service_errors,
    count(*) filter (where k.event_type = 'reception_error')                                as vb_reception_errors,
    count(*) filter (where k.event_type in
      ('ball_handling_error','net_fault','foot_fault','double_contact'))                     as vb_other_errors
  from kick k
  join matches m on m.id = k.match_id
  where k.player_id is not null
    and k.voided_at is null
    and m.status = 'finished'
    and m.match_type <> 'friendly'
  group by k.player_id
),
ast as (
  select k.assist_player_id as pid, count(*) as assists
  from kick k
  join matches m on m.id = k.match_id
  where k.assist_player_id is not null
    and k.voided_at is null
    and m.status = 'finished'
    and m.match_type <> 'friendly'
    -- A penalty is won, not assisted (audit M8).
    and k.event_type <> 'penalty_scored'
  group by k.assist_player_id
),

-- ── Goalkeeper spell timeline (audit M7, from phase-bv) ─────
lineup_gk as (
  select l.match_id, l.team_id, l.player_id as start_gk
  from match_lineups l
  where l.submitted_at is not null
    and (lower(coalesce(l.slot_id, '')) = 'gk'
         or lower(coalesce(l.position_in_formation, '')) = 'gk')
),
gk_change as (
  select distinct on (me.match_id, me.team_id)
    me.match_id,
    me.team_id,
    me.player_id as incoming_gk,
    coalesce(me.match_minute, 0) as change_minute
  from match_events me
  join lineup_gk lg
    on lg.match_id = me.match_id
   and lg.team_id  = me.team_id
  where me.event_type = 'substitution'
    and me.voided_at is null
    and (me.details->>'player_out_id') = lg.start_gk::text
  order by me.match_id, me.team_id, coalesce(me.match_minute, 0) asc, me.created_at asc
),
gk_spells as (
  select
    lg.match_id, lg.team_id, lg.start_gk as player_id,
    0 as from_minute, coalesce(gc.change_minute, 9999) as to_minute_exclusive
  from lineup_gk lg
  left join gk_change gc
    on gc.match_id = lg.match_id and gc.team_id = lg.team_id
  union all
  select
    gc.match_id, gc.team_id, gc.incoming_gk as player_id,
    gc.change_minute as from_minute, 9999 as to_minute_exclusive
  from gk_change gc
),
cs as (
  select distinct gs.player_id as pid, gs.match_id
  from gk_spells gs
  join matches m on m.id = gs.match_id
  where m.status = 'finished'
    and m.match_type <> 'friendly'
    and (
      (gs.team_id = m.home_team_id and coalesce(m.away_score, 0) = 0)
      or (gs.team_id = m.away_team_id and coalesce(m.home_score, 0) = 0)
    )
),
cs_count as (
  select pid, count(*) as clean_sheets from cs group by pid
),
ga as (
  -- Shootout kicks excluded: conceding in a shootout is not a goal against.
  select gs.player_id as pid,
    count(*) as goals_against
  from gk_spells gs
  join matches m on m.id = gs.match_id
  join kick k
    on k.match_id = gs.match_id
   and k.voided_at is null
   and not k.is_shootout
   and coalesce(k.match_minute, 0) >= gs.from_minute
   and coalesce(k.match_minute, 0) <  gs.to_minute_exclusive
   and (
     (k.event_type in ('goal', 'penalty_scored') and k.team_id <> gs.team_id)
     or (k.event_type = 'own_goal' and k.team_id = gs.team_id)
   )
  where m.status = 'finished'
    and m.match_type <> 'friendly'
  group by gs.player_id
),

team_sport as (
  select distinct on (t.id) t.id as team_id, s.slug as sport_slug
  from teams t
  left join season_teams st on st.team_id = t.id
  left join seasons se on se.id = st.season_id
  left join sports s on s.id = se.sport_id
  order by t.id, se.start_date desc nulls last
)
select
  p.id                          as player_id,
  p.name                        as player_name,
  p.jersey_number,
  p."position",
  p.team_id,
  t.name                        as team_name,
  t.short_name                  as team_short_name,
  ts.sport_slug,
  coalesce(ev.goals, 0)                     as goals,
  coalesce(ast.assists, 0)                  as assists,
  coalesce(ev.yellow_cards, 0)              as yellow_cards,
  coalesce(ev.red_cards, 0)                 as red_cards,
  coalesce(ev.own_goals, 0)                 as own_goals,
  coalesce(ev.saves, 0)                     as saves,
  coalesce(ev.two_pointers_made, 0)         as two_pointers_made,
  coalesce(ev.two_pointers_attempted, 0)    as two_pointers_attempted,
  coalesce(ev.three_pointers_made, 0)       as three_pointers_made,
  coalesce(ev.three_pointers_attempted, 0)  as three_pointers_attempted,
  coalesce(ev.free_throws_made, 0)          as free_throws_made,
  coalesce(ev.free_throws_attempted, 0)     as free_throws_attempted,
  coalesce(ev.rebounds, 0)                  as rebounds,
  coalesce(ev.steals, 0)                    as steals,
  coalesce(ev.blocks, 0)                    as blocks,
  coalesce(cs_count.clean_sheets, 0)        as clean_sheets,
  coalesce(ev.shots_on_target, 0)           as shots_on_target,
  coalesce(ga.goals_against, 0)             as goals_against,
  coalesce(ev.shots_missed, 0)              as shots_missed,
  coalesce(ev.tackles, 0)                   as tackles,
  coalesce(ev.interceptions, 0)             as interceptions,
  coalesce(ev.clearances, 0)                as clearances,
  coalesce(ev.shots_blocked, 0)             as shots_blocked,
  coalesce(ev.vb_kills, 0)                  as vb_kills,
  coalesce(ev.vb_aces, 0)                   as vb_aces,
  coalesce(ev.vb_blocks, 0)                 as vb_blocks,
  coalesce(ev.vb_block_assists, 0)          as vb_block_assists,
  coalesce(ev.vb_digs, 0)                   as vb_digs,
  coalesce(ev.vb_set_assists, 0)            as vb_set_assists,
  coalesce(ev.vb_attack_errors, 0)          as vb_attack_errors,
  coalesce(ev.vb_service_errors, 0)         as vb_service_errors,
  coalesce(ev.vb_reception_errors, 0)       as vb_reception_errors,
  coalesce(ev.vb_other_errors, 0)           as vb_other_errors,
  coalesce(ev.vb_kills, 0) + coalesce(ev.vb_aces, 0) + coalesce(ev.vb_blocks, 0) as vb_points,
  coalesce(ev.turnovers, 0)                 as turnovers,
  coalesce(ev.personal_fouls, 0)            as personal_fouls,
  coalesce(ev.technical_fouls, 0)           as technical_fouls,
  coalesce(ev.offensive_rebounds, 0)        as offensive_rebounds,
  coalesce(ev.defensive_rebounds, 0)        as defensive_rebounds,
  0                                         as minutes_played
from players p
left join teams t       on t.id = p.team_id
left join team_sport ts on ts.team_id = p.team_id
left join ev            on ev.pid = p.id
left join ast           on ast.pid = p.id
left join cs_count      on cs_count.pid = p.id
left join ga            on ga.pid = p.id;

grant select on player_stats to anon, authenticated;

-- ── 4. Bracket advancement: shootout breaks a level tie ─────
create or replace function public.advance_bracket_winner()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  node    record;
  leg1    record;
  leg2    record;
  winner  uuid;
  winner_seed int;
  agg_a   int;
  agg_b   int;
  so_a    int;
  so_b    int;
begin
  if new.status <> 'finished' then
    return new;
  end if;

  select * into node from tournament_nodes
    where match_id = new.id or leg2_match_id = new.id;
  if node is null or node.parent_node_id is null then
    return new;
  end if;

  if node.two_legged then
    if node.match_id is null or node.leg2_match_id is null then
      return new;
    end if;
    select * into leg1 from matches where id = node.match_id;
    select * into leg2 from matches where id = node.leg2_match_id;
    if leg1 is null or leg2 is null
       or leg1.status <> 'finished' or leg2.status <> 'finished' then
      return new;
    end if;

    agg_a :=
      (case when leg1.home_team_id = node.team_a_id then coalesce(leg1.home_score, 0)
            when leg1.away_team_id = node.team_a_id then coalesce(leg1.away_score, 0)
            else 0 end)
    + (case when leg2.home_team_id = node.team_a_id then coalesce(leg2.home_score, 0)
            when leg2.away_team_id = node.team_a_id then coalesce(leg2.away_score, 0)
            else 0 end);
    agg_b :=
      (case when leg1.home_team_id = node.team_b_id then coalesce(leg1.home_score, 0)
            when leg1.away_team_id = node.team_b_id then coalesce(leg1.away_score, 0)
            else 0 end)
    + (case when leg2.home_team_id = node.team_b_id then coalesce(leg2.home_score, 0)
            when leg2.away_team_id = node.team_b_id then coalesce(leg2.away_score, 0)
            else 0 end);

    if agg_a > agg_b then
      winner := node.team_a_id;
    elsif agg_b > agg_a then
      winner := node.team_b_id;
    else
      -- Level on aggregate: the shootout is taken at the end of the SECOND
      -- leg, so only that match's kicks decide it.
      so_a := case when leg2.home_team_id = node.team_a_id then leg2.home_shootout_score
                   when leg2.away_team_id = node.team_a_id then leg2.away_shootout_score
                   else null end;
      so_b := case when leg2.home_team_id = node.team_b_id then leg2.home_shootout_score
                   when leg2.away_team_id = node.team_b_id then leg2.away_shootout_score
                   else null end;
      if so_a is null or so_b is null or so_a = so_b then
        return new; -- no shootout on the ledger: still an admin decision
      end if;
      winner := case when so_a > so_b then node.team_a_id else node.team_b_id end;
    end if;
  else
    if coalesce(new.home_score, 0) > coalesce(new.away_score, 0) then
      winner := new.home_team_id;
    elsif coalesce(new.away_score, 0) > coalesce(new.home_score, 0) then
      winner := new.away_team_id;
    elsif new.home_shootout_score is not null
      and new.away_shootout_score is not null
      and new.home_shootout_score <> new.away_shootout_score then
      winner := case when new.home_shootout_score > new.away_shootout_score
                     then new.home_team_id else new.away_team_id end;
    else
      return new;
    end if;
  end if;

  winner_seed := case when winner = node.team_a_id then node.seed_a else node.seed_b end;

  if node."position" % 2 = 0 then
    update tournament_nodes
      set team_a_id = winner, seed_a = winner_seed
      where id = node.parent_node_id;
  else
    update tournament_nodes
      set team_b_id = winner, seed_b = winner_seed
      where id = node.parent_node_id;
  end if;

  return new;
end;
$$;

-- Also fires when a shootout tally changes, not just on the status flip:
-- voiding a kick on an already-finished tie must re-advance the bracket, or a
-- correction would silently leave the wrong team in the next round. The body
-- early-returns unless status = 'finished', so extra firings are inert.
drop trigger if exists trg_advance_bracket_winner on public.matches;
create trigger trg_advance_bracket_winner
  after update of status, home_shootout_score, away_shootout_score on public.matches
  for each row execute function public.advance_bracket_winner();

-- ── 5. Backfill any match already carrying shootout events ──
-- update_match_score() lives on match_events, so the recompute has to be
-- triggered by touching an EVENT row, not the match row. Touching updated_at
-- is enough (the before-update trigger refreshes it anyway) and re-derives
-- home_score/away_score/shootout columns for that match under the new rules.
--
-- Expected to affect zero rows on the current database — the console could
-- never produce a period >= 5 football event before this phase — so this is a
-- safety net for any hand-inserted row, not a migration step anyone depends on.
update public.match_events me
set updated_at = me.updated_at
where me.match_id in (
  select m.id
  from matches m
  join seasons se on se.id = m.season_id
  join sports  s  on s.id = se.sport_id
  join match_events e on e.match_id = m.id
  where s.slug = 'football' and coalesce(e.period, 1) >= 5
);

select 'phase-bw applied' as status;
