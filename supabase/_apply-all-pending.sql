-- ============================================================
-- FENRIX — Consolidated pending-migration runbook
-- Generated 2026-08-06 for the pre-season audit's Critical items C1 + C2.
--
-- RUN THIS ENTIRE FILE, TOP TO BOTTOM, IN ONE GO, IN THE SUPABASE SQL EDITOR.
-- Direct Postgres access from this workstation is blocked (IPv6-unreachable,
-- service_role read-only) — see [[project_db_access_blocked]] — so this is
-- the only way these ship. Every block below is copied verbatim from its
-- source file in supabase/, in the order that is actually safe to apply:
-- several later files replace a function or view an earlier file created, so
-- running them out of order would silently regress a fix (most importantly:
-- phase-bu's update_match_score() must run BEFORE phase-bw's, or the
-- shootout-safe scoring trigger gets overwritten by the older one).
--
-- Order: fix-realtime -> bj -> bk -> bx -> bn -> bv -> bu -> bw
--
-- Each block is independently idempotent (safe to re-run, including this
-- whole file again if it fails partway through — every DDL is
-- IF NOT EXISTS / CREATE OR REPLACE / DROP-then-CREATE). Watch the
-- 'status' rows each block prints; if one is missing after a run, that
-- block did not complete and you should scroll up in the Editor's result
-- log to find the error before re-running.
-- ============================================================


-- ============================================================
-- 1/8 — fix-realtime-publication.sql
-- Root cause: `matches` (and `match_events`) were never added to the
-- supabase_realtime publication on prod, so every live-score subscription
-- silently receives nothing. This is why live scores never auto-update.
-- ============================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'matches'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE matches;
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND tablename = 'match_events'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE match_events;
  END IF;
END $$;

select tablename from pg_publication_tables
where pubname = 'supabase_realtime' and tablename in ('matches', 'match_events', 'match_lineups');


-- ============================================================
-- 2/8 — phase-bj-football-offside.sql
-- Adds the 'offside' event type to football's live config (feed-only).
-- ============================================================

UPDATE public.sports
SET event_types = event_types::jsonb || '[
  {"type": "offside", "color": "gray", "label": "Offside", "affects_score": false, "requires_player": true}
]'::jsonb
WHERE slug = 'football'
  AND NOT (event_types::jsonb @> '[{"type": "offside"}]'::jsonb);

SELECT
  slug,
  event_types::jsonb @> '[{"type": "offside"}]'::jsonb AS offside_configured,
  (scoring_rules::jsonb ? 'offside')                   AS offside_affects_score,
  jsonb_array_length(event_types::jsonb)               AS event_type_count
FROM public.sports
WHERE slug = 'football';


-- ============================================================
-- 3/8 — phase-bk-scorer-tokens.sql
-- Match-scoped anonymous scorer/timekeeper tokens (home/away/official),
-- so a courtside volunteer with no Fenrix account can score a match.
-- ============================================================

create table if not exists public.match_scorer_tokens (
  id         uuid primary key default gen_random_uuid(),
  match_id   uuid not null references public.matches(id) on delete cascade,
  role       text not null check (role in ('home', 'away', 'official')),
  token      uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now(),
  unique (match_id, role)
);

alter table public.match_scorer_tokens enable row level security;

drop policy if exists "admin_all_scorer_tokens" on public.match_scorer_tokens;
create policy "admin_all_scorer_tokens" on public.match_scorer_tokens
  for all to authenticated
  using (public.is_admin() or public.can_score_match(match_id))
  with check (public.is_admin() or public.can_score_match(match_id));

create or replace function public.admin_list_scorer_tokens(p_match_id uuid)
returns table(role text, token uuid)
language plpgsql security definer
as $$
begin
  if not (public.is_admin() or public.can_score_match(p_match_id)) then
    raise exception 'Not authorized';
  end if;

  insert into public.match_scorer_tokens (match_id, role)
  select p_match_id, r
  from unnest(array['home', 'away', 'official']) as r
  on conflict (match_id, role) do nothing;

  return query
    select t.role, t.token
    from public.match_scorer_tokens t
    where t.match_id = p_match_id
    order by array_position(array['home', 'away', 'official'], t.role);
end;
$$;

create or replace function public.admin_rotate_scorer_token(p_match_id uuid, p_role text)
returns uuid
language plpgsql security definer
as $$
declare
  v_token uuid := gen_random_uuid();
begin
  if not (public.is_admin() or public.can_score_match(p_match_id)) then
    raise exception 'Not authorized';
  end if;
  if p_role not in ('home', 'away', 'official') then
    raise exception 'Invalid role';
  end if;

  insert into public.match_scorer_tokens (match_id, role, token)
  values (p_match_id, p_role, v_token)
  on conflict (match_id, role) do update set token = v_token;

  return v_token;
end;
$$;

grant execute on function public.admin_list_scorer_tokens(uuid)      to authenticated;
grant execute on function public.admin_rotate_scorer_token(uuid, text) to authenticated;

create or replace function public.scorer_token_resolve(p_token uuid)
returns table(match_id uuid, role text)
language sql stable security definer
as $$
  select t.match_id, t.role
  from public.match_scorer_tokens t
  join public.matches m on m.id = t.match_id
  where t.token = p_token
    and m.status in ('scheduled', 'live', 'halftime');
$$;

grant execute on function public.scorer_token_resolve(uuid) to anon, authenticated;

create or replace function public.scorer_token_insert_event(
  p_token uuid,
  p_event_type text,
  p_team_id uuid,
  p_player_id uuid,
  p_assist_player_id uuid,
  p_period int,
  p_match_minute int,
  p_details jsonb
)
returns public.match_events
language plpgsql security definer
as $$
declare
  v_match_id uuid;
  v_role text;
  v_home uuid;
  v_away uuid;
  v_status text;
  v_row public.match_events;
  v_official_types text[] := array['half_start', 'half_end', 'quarter_start', 'quarter_end',
                                    'set_start', 'set_end', 'match_end', 'timeout'];
begin
  select r.match_id, r.role into v_match_id, v_role from public.scorer_token_resolve(p_token) r;
  if v_match_id is null then
    raise exception 'Invalid or expired scorer link';
  end if;

  select home_team_id, away_team_id, status into v_home, v_away, v_status
  from public.matches where id = v_match_id;

  if v_status not in ('live', 'halftime') then
    raise exception 'Match is not live';
  end if;

  if p_team_id is not null and p_team_id <> v_home and p_team_id <> v_away then
    raise exception 'Unknown team for this match';
  end if;

  if p_event_type <> 'captain_change' then
    if v_role = 'home' and p_team_id is distinct from v_home then
      raise exception 'This link can only record events for the home team';
    elsif v_role = 'away' and p_team_id is distinct from v_away then
      raise exception 'This link can only record events for the away team';
    elsif v_role = 'official' and not (p_event_type = any(v_official_types)) then
      raise exception 'This link cannot record scoring events';
    end if;
  end if;

  insert into public.match_events
    (match_id, event_type, team_id, player_id, assist_player_id, period, match_minute, details)
  values
    (v_match_id, p_event_type, p_team_id, p_player_id, p_assist_player_id, p_period, p_match_minute, p_details)
  returning * into v_row;

  return v_row;
end;
$$;

create or replace function public.scorer_token_void_event(p_token uuid, p_event_id uuid)
returns void
language plpgsql security definer
as $$
declare
  v_match_id uuid;
begin
  select r.match_id into v_match_id from public.scorer_token_resolve(p_token) r;
  if v_match_id is null then
    raise exception 'Invalid or expired scorer link';
  end if;

  update public.match_events set voided_at = now()
  where id = p_event_id and match_id = v_match_id;

  if not found then
    raise exception 'Event not found on this match';
  end if;
end;
$$;

create or replace function public.scorer_token_restore_event(p_token uuid, p_event_id uuid)
returns void
language plpgsql security definer
as $$
declare
  v_match_id uuid;
begin
  select r.match_id into v_match_id from public.scorer_token_resolve(p_token) r;
  if v_match_id is null then
    raise exception 'Invalid or expired scorer link';
  end if;

  update public.match_events set voided_at = null
  where id = p_event_id and match_id = v_match_id;

  if not found then
    raise exception 'Event not found on this match';
  end if;
end;
$$;

create or replace function public.scorer_token_reattribute_event(p_token uuid, p_event_id uuid, p_player_id uuid)
returns void
language plpgsql security definer
as $$
declare
  v_match_id uuid;
begin
  select r.match_id into v_match_id from public.scorer_token_resolve(p_token) r;
  if v_match_id is null then
    raise exception 'Invalid or expired scorer link';
  end if;

  update public.match_events set player_id = p_player_id
  where id = p_event_id and match_id = v_match_id;

  if not found then
    raise exception 'Event not found on this match';
  end if;
end;
$$;

grant execute on function public.scorer_token_insert_event(uuid, text, uuid, uuid, uuid, int, int, jsonb) to anon, authenticated;
grant execute on function public.scorer_token_void_event(uuid, uuid)                                      to anon, authenticated;
grant execute on function public.scorer_token_restore_event(uuid, uuid)                                    to anon, authenticated;
grant execute on function public.scorer_token_reattribute_event(uuid, uuid, uuid)                          to anon, authenticated;

select 'phase-bk applied' as status;


-- ============================================================
-- 4/8 — phase-bx-period-length.sql
-- Configurable football half length. Must run AFTER phase-bk since it
-- replaces scorer_token_update_match() with a version that also whitelists
-- period_length_minutes.
-- ============================================================

alter table matches
  add column if not exists period_length_minutes int;

create or replace function public.scorer_token_update_match(p_token uuid, p_patch jsonb)
returns public.matches
language plpgsql security definer
as $$
declare
  v_match_id uuid;
  v_role text;
  v_key text;
  v_allowed text[] := array['status', 'current_period', 'started_at', 'period_start_time',
                             'clock_running', 'finished_at', 'home_score', 'away_score',
                             'home_sets', 'away_sets', 'home_timeouts_left', 'away_timeouts_left',
                             'period_length_minutes'];
  v_merged jsonb;
  v_new public.matches;
  v_row public.matches;
begin
  select r.match_id, r.role into v_match_id, v_role from public.scorer_token_resolve(p_token) r;
  if v_match_id is null then
    raise exception 'Invalid or expired scorer link';
  end if;

  for v_key in select jsonb_object_keys(p_patch) loop
    if not (v_key = any(v_allowed)) then
      raise exception 'Field % cannot be set through a scorer link', v_key;
    end if;
    if v_role <> 'official'
       and not (
         (v_role = 'home' and v_key = 'home_timeouts_left') or
         (v_role = 'away' and v_key = 'away_timeouts_left')
       ) then
      raise exception 'This link cannot change %', v_key;
    end if;
  end loop;

  select to_jsonb(m) || p_patch into v_merged from public.matches m where m.id = v_match_id;
  select * into v_new from jsonb_populate_record(null::public.matches, v_merged);

  update public.matches set
    status                = v_new.status,
    current_period        = v_new.current_period,
    started_at            = v_new.started_at,
    period_start_time     = v_new.period_start_time,
    clock_running         = v_new.clock_running,
    finished_at           = v_new.finished_at,
    home_score            = v_new.home_score,
    away_score            = v_new.away_score,
    home_sets             = v_new.home_sets,
    away_sets             = v_new.away_sets,
    home_timeouts_left    = v_new.home_timeouts_left,
    away_timeouts_left    = v_new.away_timeouts_left,
    period_length_minutes = v_new.period_length_minutes
  where id = v_match_id
  returning * into v_row;

  return v_row;
end;
$$;

grant execute on function public.scorer_token_update_match(uuid, jsonb) to anon, authenticated;

select 'phase-bx applied' as status;


-- ============================================================
-- 5/8 — phase-bn-stats-audit-scoring.sql
-- admin_audit_log table, tightened can_score_match()/can_amend_match(),
-- basketball fundamentals on player_stats, and player_season_stats view.
-- ============================================================

create table if not exists public.admin_audit_log (
  id           uuid        primary key default gen_random_uuid(),
  actor_id     uuid        references auth.users(id) on delete set null,
  action       text        not null,
  entity_type  text        not null,
  entity_id    uuid,
  entity_label text,
  details      jsonb,
  created_at   timestamptz not null default now()
);

create index if not exists idx_admin_audit_created on public.admin_audit_log (created_at desc);
create index if not exists idx_admin_audit_actor   on public.admin_audit_log (actor_id, created_at desc);

alter table public.admin_audit_log enable row level security;

drop policy if exists "admin_read_audit" on public.admin_audit_log;
create policy "admin_read_audit" on public.admin_audit_log
  for select using (public.is_admin());

grant select on public.admin_audit_log to authenticated;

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

create or replace function public.can_amend_match(p_match_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.is_admin();
$$;

grant execute on function public.can_score_match(uuid) to anon, authenticated;
grant execute on function public.can_amend_match(uuid) to anon, authenticated;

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
    and me.event_type <> 'penalty_scored'
  group by me.assist_player_id, m.season_id
),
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

select 'phase-bn applied' as status;


-- ============================================================
-- 6/8 — phase-bv-gk-substitution-attribution.sql
-- Replaces player_stats with substitution-aware GK clean-sheet/GA
-- attribution. Must run AFTER phase-bn (which created the base view).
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
    and me.event_type <> 'penalty_scored'
  group by me.assist_player_id
),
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


-- ============================================================
-- 7/8 — phase-bu-volleyball-score-cascade.sql
-- Ledger-derived volleyball scores. Must run BEFORE phase-bw, which
-- replaces update_match_score() again with a version that carries this
-- volleyball branch forward AND adds the shootout-safe football branch.
-- ============================================================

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

  select
    coalesce(sum(case when me.team_id = home_id then (sport_rules->>(me.event_type))::int else 0 end), 0),
    coalesce(sum(case when me.team_id = away_id then (sport_rules->>(me.event_type))::int else 0 end), 0)
  into new_home, new_away
  from match_events me
  where me.match_id = m_id
    and me.voided_at is null
    and (sport_rules->>(me.event_type)) is not null;

  update matches set home_score = new_home, away_score = new_away
  where id = m_id;

  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_update_match_score on match_events;
create trigger trg_update_match_score
  after insert or delete or update on match_events
  for each row execute function update_match_score();


-- ============================================================
-- 8/8 — phase-bw-penalty-shootout.sql
-- Shootout-safe scoring: shootout kicks stop counting as goals/GA, adds
-- home/away_shootout_score columns, wires bracket advancement off a
-- shootout. FINAL replace of update_match_score() and player_stats.
-- ============================================================

alter table public.matches add column if not exists home_shootout_score int;
alter table public.matches add column if not exists away_shootout_score int;

comment on column public.matches.home_shootout_score is
  'Derived by update_match_score() from non-voided penalty_scored events in period >= 5 (football shootout convention). NULL when no shootout was taken. Never written by the client.';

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

  select
    coalesce(sum(case when me.team_id = home_id then (sport_rules->>(me.event_type))::int else 0 end), 0),
    coalesce(sum(case when me.team_id = away_id then (sport_rules->>(me.event_type))::int else 0 end), 0)
  into new_home, new_away
  from match_events me
  where me.match_id = m_id
    and me.voided_at is null
    and (sport_rules->>(me.event_type)) is not null
    and not (sport_slug = 'football' and coalesce(me.period, 1) >= shootout_period);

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
      and me.event_type in ('penalty_scored', 'penalty_miss', 'penalty_missed');
  end if;

  update matches
    set home_score = new_home,
        away_score = new_away,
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

create or replace view player_stats as
with kick as (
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
    and k.event_type <> 'penalty_scored'
  group by k.assist_player_id
),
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
      so_a := case when leg2.home_team_id = node.team_a_id then leg2.home_shootout_score
                   when leg2.away_team_id = node.team_a_id then leg2.away_shootout_score
                   else null end;
      so_b := case when leg2.home_team_id = node.team_b_id then leg2.home_shootout_score
                   when leg2.away_team_id = node.team_b_id then leg2.away_shootout_score
                   else null end;
      if so_a is null or so_b is null or so_a = so_b then
        return new;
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

drop trigger if exists trg_advance_bracket_winner on public.matches;
create trigger trg_advance_bracket_winner
  after update of status, home_shootout_score, away_shootout_score on public.matches
  for each row execute function public.advance_bracket_winner();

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


-- ============================================================
-- FINAL SANITY CHECK — run after everything above completes.
-- ============================================================
select
  (select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'matches')       as realtime_has_matches,
  (select count(*) from pg_publication_tables where pubname = 'supabase_realtime' and tablename = 'match_events')  as realtime_has_match_events,
  (select count(*) from information_schema.tables where table_name = 'match_scorer_tokens')                       as scorer_tokens_table_exists,
  (select count(*) from information_schema.tables where table_name = 'admin_audit_log')                           as audit_log_table_exists,
  (select count(*) from information_schema.columns where table_name = 'matches' and column_name = 'period_length_minutes') as period_length_column_exists,
  (select count(*) from information_schema.columns where table_name = 'matches' and column_name = 'home_shootout_score')  as shootout_columns_exist,
  (select count(*) from information_schema.views where table_name = 'player_season_stats')                        as player_season_stats_exists;
