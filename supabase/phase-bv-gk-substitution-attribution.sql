-- ============================================================
-- FENRIX: Phase BV — Goalkeeper substitution-aware attribution
-- Run in: Supabase Dashboard -> SQL Editor
-- Closes: Medium audit M7 (GK clean_sheets/goals_against attribution) and
-- re-applies M8 (penalty-assist exclusion), which phase-bn already fixed —
-- copied forward unchanged here so this stays a single, complete
-- `create or replace view player_stats` like every prior phase file.
-- ============================================================
-- THE BUG (M7): `cs`/`ga` joined match_lineups directly, so goals_against and
-- clean_sheets credited a keeper's ENTIRE match to whichever player(s) sat in
-- the GK slot — a keeper subbed off at half-time was charged the second
-- half's goals too, and if a subsequent keeper also somehow carried a GK
-- lineup row, both were charged the FULL match, double-counting the same
-- goals across two players.
--
-- THE FIX: build a per-team "goalkeeper spell" timeline from data already on
-- the ledger — no new event type, no scorer console change:
--   1. `lineup_gk` — the starting keeper, from the submitted lineup's GK slot.
--   2. `gk_change` — the FIRST substitution event on that team where the
--      OUTGOING player (details->>'player_out_id') is that starting keeper.
--      A sub can only outgoing-match the current keeper if it genuinely is a
--      goalkeeper-for-goalkeeper change, so this needs no explicit "this sub
--      is a GK swap" tag — the ledger already implies it.
--   3. `gk_spells` — two rows per team when a change happened (starting
--      keeper from minute 0 up to the change, incoming keeper from the
--      change to full time), one row when it didn't.
--   4. goals_against is now summed per spell, matching each goal's own
--      `match_minute` against the spell window that covers it — a keeper is
--      only charged for goals conceded while they were actually on the pitch.
--   5. clean_sheets now credits EVERY keeper who had a spell in a match the
--      team won 0-nil (previously a subbed-in keeper who finished a shutout
--      was missed entirely, since they never appear in match_lineups).
--
-- KNOWN REMAINING LIMITATION (documented, not silently ignored): this models
-- at most ONE goalkeeper change per match. A second keeper swap in the same
-- game — vanishingly rare, but possible — will have the second incoming
-- keeper's spell run to full time instead of ending at their own
-- substitution, over-crediting them for goals conceded after they too came
-- off. Modelling arbitrary N changes needs a recursive walk of the sub
-- chain; deferred until a real match actually needs it rather than
-- speculatively built now.
-- ============================================================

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
    count(*) filter (where me.event_type = 'rebound_offensive')                               as offensive_rebounds,
    count(*) filter (where me.event_type = 'rebound_defensive')                               as defensive_rebounds,
    count(*) filter (where me.event_type = 'steal')                                          as steals,
    count(*) filter (where me.event_type = 'block')                                          as blocks,
    count(*) filter (where me.event_type = 'turnover')                                        as turnovers,
    count(*) filter (where me.event_type = 'foul')                                            as personal_fouls,
    count(*) filter (where me.event_type = 'technical_foul')                                  as technical_fouls,
    count(*) filter (where me.event_type = 'kill')                                           as vb_kills,
    count(*) filter (where me.event_type = 'ace')                                            as vb_aces,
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
    -- A penalty is won, not assisted (audit M8, carried forward from phase-bn).
    and me.event_type <> 'penalty_scored'
  group by me.assist_player_id
),

-- ── Goalkeeper spell timeline (audit M7) ────────────────────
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
  -- Spell 1: the starting keeper, minute 0 up to the change (or full time).
  select
    lg.match_id, lg.team_id, lg.start_gk as player_id,
    0 as from_minute, coalesce(gc.change_minute, 9999) as to_minute_exclusive
  from lineup_gk lg
  left join gk_change gc
    on gc.match_id = lg.match_id and gc.team_id = lg.team_id
  union all
  -- Spell 2: the incoming keeper, only when a genuine GK-for-GK sub happened.
  select
    gc.match_id, gc.team_id, gc.incoming_gk as player_id,
    gc.change_minute as from_minute, 9999 as to_minute_exclusive
  from gk_change gc
),
cs as (
  -- Every keeper who had a spell in a match their team kept a clean sheet in
  -- — a 0-nil result means 0 conceded in EVERY spell, so crediting every
  -- keeper who played is correct, not a double count (unlike goals_against,
  -- which must be split because a shutout can't happen if any goal did).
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
  -- Goals against, charged to whichever spell covers the conceding event's
  -- own match_minute — the substitution-aware fix for M7. An own_goal is
  -- logged with team_id = the team AT FAULT (phase-p convention), so it
  -- counts against that same team's keeper spell; a normal goal/penalty
  -- counts against the OPPOSING team's keeper spell.
  select gs.player_id as pid,
    count(*) as goals_against
  from gk_spells gs
  join matches m on m.id = gs.match_id
  join match_events me
    on me.match_id = gs.match_id
   and me.voided_at is null
   and coalesce(me.match_minute, 0) >= gs.from_minute
   and coalesce(me.match_minute, 0) <  gs.to_minute_exclusive
   and (
     (me.event_type in ('goal', 'penalty_scored') and me.team_id <> gs.team_id)
     or (me.event_type = 'own_goal' and me.team_id = gs.team_id)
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

select 'phase-bv applied' as status;
