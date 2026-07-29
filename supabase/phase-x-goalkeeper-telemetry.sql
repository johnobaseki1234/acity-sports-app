-- ============================================================
-- FENRIX: Phase X — Goalkeeper telemetry (Saves + Clean Sheets)
-- Run via: node scripts/run-sql.mjs supabase/phase-x-goalkeeper-telemetry.sql
-- Idempotent — safe to re-run.
-- ============================================================
-- This app is event-sourced: player telemetry is DERIVED from the
-- match_events ledger (never stored as mutable counters). So rather than
-- add saves_count / clean_sheet_earned columns + a full-time trigger, we:
--   1. Add a "save" event type to football so the scorer HUD can log it.
--      (player_stats.saves + computeSingleGameStats already aggregate it.)
--   2. Extend the player_stats view with a derived clean_sheets column,
--      attributed to the goalkeeper named in the submitted match lineup.
-- ============================================================

-- ── 1. Football gains a "save" event ────────────────────────
-- requires_player so it attributes to the keeper; never affects the score.
UPDATE public.sports
SET event_types = event_types::jsonb || '[
  {"type": "save", "color": "blue", "label": "Save", "affects_score": false, "requires_player": true, "icon": "🧤"}
]'::jsonb
WHERE slug = 'football'
  AND NOT (event_types::jsonb @> '[{"type": "save"}]'::jsonb);

-- ── 2. player_stats view: add derived clean_sheets ──────────
-- A clean sheet = a FINISHED match in which this player was the goalkeeper
-- (slot "gk" of the submitted lineup) and the opponent scored zero. There is
-- no fabrication: keepers only accrue a clean sheet for matches where a
-- lineup with a GK was actually submitted. The rebuild otherwise preserves
-- every column from phase-i verbatim.
create or replace view player_stats as
with ev as (
  select
    me.player_id as pid,
    count(*) filter (where me.event_type in ('goal','penalty_scored'))                       as goals,
    count(*) filter (where me.event_type = 'yellow_card')                                    as yellow_cards,
    count(*) filter (where me.event_type = 'red_card')                                       as red_cards,
    count(*) filter (where me.event_type = 'own_goal')                                       as own_goals,
    count(*) filter (where me.event_type = 'save')                                           as saves,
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
  group by me.player_id
),
ast as (
  select me.assist_player_id as pid, count(*) as assists
  from match_events me
  join matches m on m.id = me.match_id
  where me.assist_player_id is not null
    and me.voided_at is null
    and m.status = 'finished'
  group by me.assist_player_id
),
cs as (
  -- Clean sheets: keeper of a finished match whose opponent scored 0.
  select l.player_id as pid, count(*) as clean_sheets
  from match_lineups l
  join matches m on m.id = l.match_id
  where m.status = 'finished'
    and l.submitted_at is not null
    and (lower(coalesce(l.slot_id, '')) = 'gk'
         or lower(coalesce(l.position_in_formation, '')) = 'gk')
    and (
      (l.team_id = m.home_team_id and coalesce(m.away_score, 0) = 0)
      or (l.team_id = m.away_team_id and coalesce(m.home_score, 0) = 0)
    )
  group by l.player_id
),
team_sport as (
  -- one sport per team (most recent season wins) — avoids row fan-out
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
  -- Appended last: create-or-replace can only ADD trailing columns to a view.
  coalesce(cs.clean_sheets, 0)              as clean_sheets
from players p
left join teams t       on t.id = p.team_id
left join team_sport ts on ts.team_id = p.team_id
left join ev            on ev.pid = p.id
left join ast           on ast.pid = p.id
left join cs            on cs.pid = p.id;

grant select on player_stats to anon, authenticated;

-- Verify
select slug, jsonb_array_length(event_types::jsonb) as event_count
from public.sports where slug = 'football';
