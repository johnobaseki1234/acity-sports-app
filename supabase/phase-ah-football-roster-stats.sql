-- ============================================================
-- FENRIX: Phase AH — Football roster stats (SOT + GK goals-against)
-- Run via: node scripts/run-sql.mjs supabase/phase-ah-football-roster-stats.sql
-- Idempotent.
-- ============================================================
-- The football team roster needs shots-on-target and (for keepers) goals
-- conceded. Both are DERIVED read-only columns on the existing player_stats
-- view — no table/schema/data change. Appended LAST (create-or-replace view
-- can only add trailing columns). Same friendly/void filtering as every other
-- stat; GA mirrors the clean_sheets logic (submitted-lineup GK).

create or replace view player_stats as
with ev as (
  select
    me.player_id as pid,
    count(*) filter (where me.event_type in ('goal','penalty_scored'))                       as goals,
    count(*) filter (where me.event_type = 'yellow_card')                                    as yellow_cards,
    count(*) filter (where me.event_type = 'red_card')                                       as red_cards,
    count(*) filter (where me.event_type = 'own_goal')                                       as own_goals,
    count(*) filter (where me.event_type = 'save')                                           as saves,
    count(*) filter (where me.event_type = 'shot_on_target')                                 as shots_on_target,
    count(*) filter (where me.event_type = 'points_2')                                       as two_pointers_made,
    count(*) filter (where me.event_type in ('points_2','missed_2pt'))                        as two_pointers_attempted,
    count(*) filter (where me.event_type = 'points_3')                                       as three_pointers_made,
    count(*) filter (where me.event_type in ('points_3','missed_3pt'))                        as three_pointers_attempted,
    count(*) filter (where me.event_type = 'free_throw_made')                                 as free_throws_made,
    count(*) filter (where me.event_type in ('free_throw_made','free_throw_missed'))          as free_throws_attempted,
    count(*) filter (where me.event_type in ('rebound','rebound_offensive','rebound_defensive')) as rebounds,
    count(*) filter (where me.event_type = 'steal')                                          as steals,
    count(*) filter (where me.event_type = 'block')                                          as blocks
  from match_events me
  join matches m on m.id = me.match_id
  where me.player_id is not null
    and me.voided_at is null
    and m.status = 'finished'
    and m.match_type <> 'friendly'
  group by me.player_id
),
ast as (
  select me.assist_player_id as pid, count(*) as assists
  from match_events me
  join matches m on m.id = me.match_id
  where me.assist_player_id is not null
    and me.voided_at is null
    and m.status = 'finished'
    and m.match_type <> 'friendly'
  group by me.assist_player_id
),
cs as (
  select l.player_id as pid, count(*) as clean_sheets
  from match_lineups l
  join matches m on m.id = l.match_id
  where m.status = 'finished'
    and m.match_type <> 'friendly'
    and l.submitted_at is not null
    and (lower(coalesce(l.slot_id, '')) = 'gk'
         or lower(coalesce(l.position_in_formation, '')) = 'gk')
    and (
      (l.team_id = m.home_team_id and coalesce(m.away_score, 0) = 0)
      or (l.team_id = m.away_team_id and coalesce(m.home_score, 0) = 0)
    )
  group by l.player_id
),
ga as (
  -- Goals conceded by the submitted goalkeeper: opponent's score in each
  -- finished, non-friendly match the keeper was the submitted GK for.
  select l.player_id as pid,
    sum(
      case
        when l.team_id = m.home_team_id then coalesce(m.away_score, 0)
        when l.team_id = m.away_team_id then coalesce(m.home_score, 0)
        else 0
      end
    ) as goals_against
  from match_lineups l
  join matches m on m.id = l.match_id
  where m.status = 'finished'
    and m.match_type <> 'friendly'
    and l.submitted_at is not null
    and (lower(coalesce(l.slot_id, '')) = 'gk'
         or lower(coalesce(l.position_in_formation, '')) = 'gk')
  group by l.player_id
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
  coalesce(cs.clean_sheets, 0)              as clean_sheets,
  coalesce(ev.shots_on_target, 0)           as shots_on_target,
  coalesce(ga.goals_against, 0)             as goals_against
from players p
left join teams t       on t.id = p.team_id
left join team_sport ts on ts.team_id = p.team_id
left join ev            on ev.pid = p.id
left join ast           on ast.pid = p.id
left join cs            on cs.pid = p.id
left join ga            on ga.pid = p.id;

grant select on player_stats to anon, authenticated;

select 'phase-ah applied' as status;
