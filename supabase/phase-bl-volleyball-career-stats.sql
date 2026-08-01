-- ============================================================
-- FENRIX: Phase BL — Volleyball reaches the career stat views
--
-- RUN THIS IN THE SUPABASE SQL EDITOR (direct Postgres is unreachable from
-- this workstation — see [[project_db_access_blocked]]).
--
-- The volleyball console has been faithfully recording fourteen event types
-- since phase-Y. None of them reached `player_stats`:
--
--   • kill / ace / dig / assist / block_assist and every error class were
--     counted by NO column at all, so a volleyball player's career page and
--     every leaderboard showed nothing.
--   • The one overlap, `block`, was counted into the BASKETBALL `blocks`
--     column — so a middle blocker's rejections landed in a basketball field
--     and were indistinguishable from a shot-block.
--
-- This adds volleyball's own columns. Basketball and football are untouched:
-- every new column counts one volleyball-only event type, and `blocks` keeps
-- its existing meaning for basketball while `vb_blocks` is what the
-- volleyball surfaces read.
--
-- Efficiency figures are deliberately NOT computed here. Fenrix logs
-- rally-ending touches, not every contact, so hitting % is terminal-only —
-- the UI derives and labels it as such (see lib/volleyball/stats.ts) rather
-- than this view publishing a number that looks like the full-attempt metric
-- a DataVolley user would expect.
--
-- Idempotent. New columns appended LAST — `create or replace view` can only
-- add trailing columns — with the same finished/friendly/void filtering as
-- every other stat.
-- ============================================================

-- ── player_stats: + volleyball columns ──────────────────────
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
    count(*) filter (where me.event_type = 'shot_missed')                                    as shots_missed,
    count(*) filter (where me.event_type = 'tackle')                                         as tackles,
    count(*) filter (where me.event_type = 'interception')                                   as interceptions,
    count(*) filter (where me.event_type = 'clearance')                                      as clearances,
    count(*) filter (where me.event_type = 'shot_blocked')                                   as shots_blocked,
    count(*) filter (where me.event_type = 'points_2')                                       as two_pointers_made,
    count(*) filter (where me.event_type in ('points_2','missed_2pt'))                        as two_pointers_attempted,
    count(*) filter (where me.event_type = 'points_3')                                       as three_pointers_made,
    count(*) filter (where me.event_type in ('points_3','missed_3pt'))                        as three_pointers_attempted,
    count(*) filter (where me.event_type = 'free_throw_made')                                 as free_throws_made,
    count(*) filter (where me.event_type in ('free_throw_made','free_throw_missed'))          as free_throws_attempted,
    count(*) filter (where me.event_type in ('rebound','rebound_offensive','rebound_defensive')) as rebounds,
    count(*) filter (where me.event_type = 'steal')                                          as steals,
    count(*) filter (where me.event_type = 'block')                                          as blocks,
    -- ── Volleyball ──────────────────────────────────────────
    count(*) filter (where me.event_type = 'kill')                                           as vb_kills,
    count(*) filter (where me.event_type = 'ace')                                            as vb_aces,
    -- Same underlying event as `blocks` above, exposed under a volleyball name
    -- so a volleyball board never has to read a basketball column.
    count(*) filter (where me.event_type = 'block')                                          as vb_blocks,
    count(*) filter (where me.event_type = 'block_assist')                                   as vb_block_assists,
    count(*) filter (where me.event_type = 'dig')                                            as vb_digs,
    count(*) filter (where me.event_type = 'assist')                                         as vb_set_assists,
    count(*) filter (where me.event_type = 'attack_error')                                   as vb_attack_errors,
    count(*) filter (where me.event_type = 'service_error')                                  as vb_service_errors,
    count(*) filter (where me.event_type = 'reception_error')                                as vb_reception_errors,
    count(*) filter (where me.event_type in
      ('ball_handling_error','net_fault','foot_fault','double_contact'))                     as vb_other_errors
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
  coalesce(ga.goals_against, 0)             as goals_against,
  coalesce(ev.shots_missed, 0)              as shots_missed,
  coalesce(ev.tackles, 0)                   as tackles,
  coalesce(ev.interceptions, 0)             as interceptions,
  coalesce(ev.clearances, 0)                as clearances,
  coalesce(ev.shots_blocked, 0)             as shots_blocked,
  -- ── Volleyball (appended last — trailing columns only) ────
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
  -- Rally-winning points: the one volleyball total worth ranking on.
  coalesce(ev.vb_kills, 0) + coalesce(ev.vb_aces, 0) + coalesce(ev.vb_blocks, 0) as vb_points
from players p
left join teams t       on t.id = p.team_id
left join team_sport ts on ts.team_id = p.team_id
left join ev            on ev.pid = p.id
left join ast           on ast.pid = p.id
left join cs            on cs.pid = p.id
left join ga            on ga.pid = p.id;

grant select on player_stats to anon, authenticated;

-- ── Verify: a volleyball player with recorded kills now has them ──
select
  (select count(*) from player_stats where sport_slug = 'volleyball' and vb_points > 0) as volleyball_scorers,
  (select count(*) from player_stats where vb_kills > 0)                                as players_with_kills;

select 'phase-bl applied' as status;
