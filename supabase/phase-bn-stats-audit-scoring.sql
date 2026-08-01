-- ============================================================
-- FENRIX: Phase BN — Season-aware stats, basketball fundamentals,
--                     scorer-scope hardening, and an admin audit log.
--
-- RUN THIS IN THE SUPABASE SQL EDITOR (direct Postgres is unreachable from
-- this workstation — see [[project_db_access_blocked]]).
--
-- Four independent High-priority fixes from the audit, grouped because they
-- are all DDL that has to be applied by hand anyway.
--
--   1. (H2) player_stats gains the basketball fundamentals no box score can
--      omit — turnovers, personal fouls, technical fouls, and the offensive /
--      defensive rebound split — plus `minutes_played`. Every one is a pure
--      count over event types the console already records.
--
--   2. (H3) A new `player_season_stats` view keyed on (player_id, season_id),
--      so a profile can show "this season" not just "all time", and the
--      per-competition boards can read ONE source instead of a second
--      hand-rolled aggregator that applied different rules.
--
--   3. (H6) can_score_match() no longer lets a scorer write to a FINISHED
--      match, and no longer treats a null-school season as open to every
--      scorer in the network. Post-match corrections move to a separate,
--      admin-only door.
--
--   4. (H9) A genuine admin_audit_log — append-only, service-role writes —
--      so "who cancelled that fixture / archived that team / completed that
--      transfer" has an answer.
--
-- Idempotent. New view columns are appended LAST (create-or-replace can only
-- add trailing columns) with the same finished/friendly/void filtering as
-- every other stat.
-- ============================================================


-- ============================================================
-- 1. (H9) admin_audit_log
-- ============================================================
create table if not exists public.admin_audit_log (
  id           uuid        primary key default gen_random_uuid(),
  actor_id     uuid        references auth.users(id) on delete set null,
  action       text        not null,          -- e.g. 'team.reset', 'match.delete'
  entity_type  text        not null,          -- e.g. 'team', 'match', 'transfer'
  entity_id    uuid,
  entity_label text,                          -- human-readable, survives deletion
  details      jsonb,
  created_at   timestamptz not null default now()
);

create index if not exists idx_admin_audit_created on public.admin_audit_log (created_at desc);
create index if not exists idx_admin_audit_actor   on public.admin_audit_log (actor_id, created_at desc);

alter table public.admin_audit_log enable row level security;

-- Admins may READ the trail; nobody may edit or delete it through the API.
-- Writes come exclusively from the service-role client in auditLog(), which
-- bypasses RLS — so there is deliberately no INSERT policy here.
drop policy if exists "admin_read_audit" on public.admin_audit_log;
create policy "admin_read_audit" on public.admin_audit_log
  for select using (public.is_admin());

grant select on public.admin_audit_log to authenticated;
-- No insert/update/delete grant to anon or authenticated: the log is
-- append-only, and only the service role appends.


-- ============================================================
-- 2. (H6) Tighten can_score_match()
-- ============================================================
-- Two holes closed:
--   • A scorer could write to a FINISHED match — retroactively rewriting a
--     result and every derived stat months later. Live/scheduled only now.
--   • A null-school season (tournaments, friendlies containers, cross-school
--     cups) was scoreable by EVERY scorer in the network. A School_Scorer now
--     needs an explicit school match; only a System_Admin gets the open case.
create or replace function public.can_score_match(p_match_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from   public.user_roles ur
    join   public.matches    m  on m.id = p_match_id
    left join public.seasons s  on s.id = m.season_id
    where  ur.user_id = auth.uid()
    and    m.status in ('scheduled', 'live', 'halftime')
    and (
      ur.role = 'System_Admin'
      or (
        ur.role = 'School_Scorer'
        and s.school_id is not null
        and ur.school_id = s.school_id
      )
    )
  );
$$;

-- Post-match corrections need their own, narrower door: a System_Admin only,
-- and only through server code that also writes the audit log. This does NOT
-- widen can_score_match — it is a separate predicate the amend path checks.
create or replace function public.can_amend_match(p_match_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin();
$$;

grant execute on function public.can_score_match(uuid) to anon, authenticated;
grant execute on function public.can_amend_match(uuid) to anon, authenticated;


-- ============================================================
-- 3. (H2) player_stats + basketball fundamentals
-- ============================================================
-- `minutes_played` is derived from the substitution ledger where possible and
-- otherwise left at 0 (documented, not fabricated): basketball logs each swap
-- as a `substitution` event but not a game clock, so true minutes need a clock
-- the console does not yet capture. The column exists so the TS type stops
-- lying about it; it reads 0 until minute-tracking lands.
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
    -- ── New basketball fundamentals (H2) ──
    count(*) filter (where me.event_type = 'turnover')                                        as turnovers,
    count(*) filter (where me.event_type = 'foul')                                            as personal_fouls,
    count(*) filter (where me.event_type = 'technical_foul')                                  as technical_fouls,
    -- ── Volleyball (phase-bl) ──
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
    -- A penalty is won, not assisted — no professional provider credits an
    -- assist on penalty_scored, so exclude it here (audit M8).
    and me.event_type <> 'penalty_scored'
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
  -- ── New trailing columns (H2) ──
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
left join cs            on cs.pid = p.id
left join ga            on ga.pid = p.id;

grant select on player_stats to anon, authenticated;


-- ============================================================
-- 4. (H3) player_season_stats — the same aggregates, keyed by season
-- ============================================================
-- One row per (player, season) instead of one lifetime row per player. This
-- is what lets a profile say "ACPL Season 1: 7 goals" and lets the Leaders
-- boards read a single source rather than a second aggregator with its own
-- (subtly different) rules. Career totals are just this summed over seasons.
create or replace view player_season_stats as
with ev as (
  select
    me.player_id as pid,
    m.season_id  as season_id,
    count(distinct me.match_id)                                                              as appearances_evented,
    count(*) filter (where me.event_type in ('goal','penalty_scored'))                        as goals,
    count(*) filter (where me.event_type = 'yellow_card')                                     as yellow_cards,
    count(*) filter (where me.event_type = 'red_card')                                        as red_cards,
    count(*) filter (where me.event_type = 'own_goal')                                        as own_goals,
    count(*) filter (where me.event_type = 'save')                                            as saves,
    count(*) filter (where me.event_type = 'shot_on_target')                                  as shots_on_target,
    count(*) filter (where me.event_type = 'shot_missed')                                     as shots_missed,
    count(*) filter (where me.event_type = 'tackle')                                          as tackles,
    count(*) filter (where me.event_type = 'interception')                                    as interceptions,
    count(*) filter (where me.event_type = 'clearance')                                       as clearances,
    count(*) filter (where me.event_type = 'shot_blocked')                                    as shots_blocked,
    count(*) filter (where me.event_type = 'points_2')                                        as two_pointers_made,
    count(*) filter (where me.event_type in ('points_2','missed_2pt'))                         as two_pointers_attempted,
    count(*) filter (where me.event_type = 'points_3')                                        as three_pointers_made,
    count(*) filter (where me.event_type in ('points_3','missed_3pt'))                         as three_pointers_attempted,
    count(*) filter (where me.event_type = 'free_throw_made')                                  as free_throws_made,
    count(*) filter (where me.event_type in ('free_throw_made','free_throw_missed'))           as free_throws_attempted,
    count(*) filter (where me.event_type in ('rebound','rebound_offensive','rebound_defensive')) as rebounds,
    count(*) filter (where me.event_type = 'rebound_offensive')                                as offensive_rebounds,
    count(*) filter (where me.event_type = 'rebound_defensive')                                as defensive_rebounds,
    count(*) filter (where me.event_type = 'steal')                                           as steals,
    count(*) filter (where me.event_type = 'block')                                           as blocks,
    count(*) filter (where me.event_type = 'turnover')                                         as turnovers,
    count(*) filter (where me.event_type = 'foul')                                             as personal_fouls,
    count(*) filter (where me.event_type = 'technical_foul')                                   as technical_fouls,
    count(*) filter (where me.event_type = 'kill')                                            as vb_kills,
    count(*) filter (where me.event_type = 'ace')                                             as vb_aces,
    count(*) filter (where me.event_type = 'block')                                           as vb_blocks,
    count(*) filter (where me.event_type = 'dig')                                             as vb_digs
  from match_events me
  join matches m on m.id = me.match_id
  where me.player_id is not null
    and me.voided_at is null
    and m.status = 'finished'
    and m.match_type <> 'friendly'
  group by me.player_id, m.season_id
),
ast as (
  select me.assist_player_id as pid, m.season_id as season_id, count(*) as assists
  from match_events me
  join matches m on m.id = me.match_id
  where me.assist_player_id is not null
    and me.voided_at is null
    and m.status = 'finished'
    and m.match_type <> 'friendly'
    -- Exclude penalty assists (audit M8) — see the career CTE above.
    and me.event_type <> 'penalty_scored'
  group by me.assist_player_id, m.season_id
),
-- Appearances = evented matches UNION submitted starters (football), so a
-- quiet 90 minutes still counts. Mirrors player_game_counts, but per season.
appear as (
  select pid, season_id, count(distinct match_id) as appearances
  from (
    select me.player_id as pid, m.season_id, me.match_id
    from match_events me
    join matches m on m.id = me.match_id
    where me.player_id is not null and me.voided_at is null
      and m.status = 'finished' and m.match_type <> 'friendly'
    union
    select l.player_id as pid, m.season_id, l.match_id
    from match_lineups l
    join matches m  on m.id = l.match_id
    join seasons se on se.id = m.season_id
    join sports  s  on s.id = se.sport_id
    where l.is_starter = true and l.submitted_at is not null
      and m.status = 'finished' and m.match_type <> 'friendly'
      and s.slug = 'football'
  ) u
  group by pid, season_id
)
select
  ev.pid                                   as player_id,
  ev.season_id                             as season_id,
  coalesce(appear.appearances, 0)          as appearances,
  coalesce(ev.goals, 0)                     as goals,
  coalesce(ast.assists, 0)                  as assists,
  coalesce(ev.yellow_cards, 0)              as yellow_cards,
  coalesce(ev.red_cards, 0)                 as red_cards,
  coalesce(ev.own_goals, 0)                 as own_goals,
  coalesce(ev.saves, 0)                     as saves,
  coalesce(ev.shots_on_target, 0)           as shots_on_target,
  coalesce(ev.shots_missed, 0)              as shots_missed,
  coalesce(ev.tackles, 0)                   as tackles,
  coalesce(ev.interceptions, 0)             as interceptions,
  coalesce(ev.clearances, 0)                as clearances,
  coalesce(ev.shots_blocked, 0)             as shots_blocked,
  coalesce(ev.two_pointers_made, 0)         as two_pointers_made,
  coalesce(ev.two_pointers_attempted, 0)    as two_pointers_attempted,
  coalesce(ev.three_pointers_made, 0)       as three_pointers_made,
  coalesce(ev.three_pointers_attempted, 0)  as three_pointers_attempted,
  coalesce(ev.free_throws_made, 0)          as free_throws_made,
  coalesce(ev.free_throws_attempted, 0)     as free_throws_attempted,
  coalesce(ev.rebounds, 0)                  as rebounds,
  coalesce(ev.offensive_rebounds, 0)        as offensive_rebounds,
  coalesce(ev.defensive_rebounds, 0)        as defensive_rebounds,
  coalesce(ev.steals, 0)                    as steals,
  coalesce(ev.blocks, 0)                    as blocks,
  coalesce(ev.turnovers, 0)                 as turnovers,
  coalesce(ev.personal_fouls, 0)            as personal_fouls,
  coalesce(ev.technical_fouls, 0)           as technical_fouls,
  coalesce(ev.vb_kills, 0)                  as vb_kills,
  coalesce(ev.vb_aces, 0)                   as vb_aces,
  coalesce(ev.vb_blocks, 0)                 as vb_blocks,
  coalesce(ev.vb_digs, 0)                   as vb_digs
from ev
left join ast    on ast.pid = ev.pid and ast.season_id = ev.season_id
left join appear on appear.pid = ev.pid and appear.season_id = ev.season_id;

grant select on player_season_stats to anon, authenticated;


-- ============================================================
-- 5. VERIFY
-- ============================================================
select
  (select count(*) from player_stats where turnovers > 0 or personal_fouls > 0) as bball_with_to_or_pf,
  (select count(*) from player_season_stats)                                     as season_rows,
  (select count(*) from admin_audit_log)                                         as audit_rows;

select 'phase-bn applied' as status;
