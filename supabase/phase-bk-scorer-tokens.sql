-- ============================================================
-- FENRIX: Phase BK — Match-scoped scorer/timekeeper tokens
--
-- RUN THIS IN THE SUPABASE SQL EDITOR (direct Postgres is unreachable from
-- this workstation — see [[project_db_access_blocked]]).
--
-- Today the 3-device split (Home Scorer / Away Scorer / Timekeeper) only
-- works if every device is ALREADY logged in as a System_Admin or
-- School_Scorer — /scorer/[id]?role=home still hits the auth-gated
-- `/scorer` layout and bounces an anonymous visitor to /login. A courtside
-- volunteer with no Fenrix account has no way in.
--
-- This adds a per-match, per-role secret link, following the exact pattern
-- already proven for the coach console (phase-u/v/w): a dedicated token
-- table with NO public grant at all, and every read/write going through a
-- SECURITY DEFINER function that re-validates the token itself. RLS on
-- matches/match_events is completely untouched — a token holder never gets
-- a Supabase auth session, so `can_score_match()` (which reads auth.uid())
-- stays exactly as it is for the existing authenticated path. The token path
-- is a parallel, narrower door, not a hole in the existing lock.
--
-- Role scoping mirrors the ScorerConsole UI exactly:
--   • home / away tokens can only log events for their own team (or a
--     captain_change for either side, which the UI already lets any role do).
--   • official token gets the same match-level powers `showControls` already
--     grants an authenticated official (start/end period, undo/void/restore/
--     reattribute, system events) — never a scoring event for either team.
--   • home / away tokens may additionally nudge ONLY their own team's
--     timeout count, mirroring `editable={showControls || canScoreHome}`.
--
-- Idempotent.
-- ============================================================

-- ── 1. Token table — admin-only RLS, no anon/authenticated grant ──────────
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

-- No GRANT to anon/authenticated — every access path below is a SECURITY
-- DEFINER function, never a direct table read.

-- ── 2. Admin/scorer-issued: list (lazily creating) and rotate ─────────────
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

-- ── 3. Token resolution — the one place that decides a token is valid ────
-- A dead link (finished/cancelled match) resolves to nothing, same as the
-- authenticated /scorer/[id] page redirecting away once the match is over.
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

-- ── 4. Event ledger writes ────────────────────────────────────────────────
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
  -- Everything a Timekeeper (role='official') may log: period markers from
  -- Start/End Period (team_id = home_team_id today, purely a non-null
  -- placeholder), plus 'timeout' — the console's timeout counter is
  -- editable by official for BOTH sides (`showControls || canScoreHome`),
  -- not just by that side's own scorer, so it is not a "scoring event" this
  -- role should be blocked from.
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

  -- Captain nomination: the existing UI lets whichever device is prompted
  -- nominate a replacement for either side, so no role restricts it here.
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

-- Void / restore / re-attribute: reachable by any role today (EventLog's
-- action sheet isn't role-gated in the UI), so no role check beyond "does
-- this token belong to this match" — matching that existing behaviour.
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

-- ── 5. Match-row writes (clock/period/status/timeouts) ────────────────────
-- One generic, merge-based patch rather than one RPC per client action
-- (start match, end period ×3 variants, next period, timeout ±) — the
-- branching game logic (volleyball set math, tie/overtime detection, etc.)
-- stays in one place in ScorerConsole.tsx instead of being re-derived in
-- SQL, which would drift the moment either copy changed. This RPC only
-- decides WHICH columns a WHICH role may touch; jsonb_populate_record casts
-- every field to the real column type (the match_status enum, int[] sets),
-- so there is no hand-rolled per-column casting to get subtly wrong.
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
                             'home_sets', 'away_sets', 'home_timeouts_left', 'away_timeouts_left'];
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
    status              = v_new.status,
    current_period       = v_new.current_period,
    started_at           = v_new.started_at,
    period_start_time     = v_new.period_start_time,
    clock_running        = v_new.clock_running,
    finished_at          = v_new.finished_at,
    home_score           = v_new.home_score,
    away_score           = v_new.away_score,
    home_sets            = v_new.home_sets,
    away_sets            = v_new.away_sets,
    home_timeouts_left    = v_new.home_timeouts_left,
    away_timeouts_left    = v_new.away_timeouts_left
  where id = v_match_id
  returning * into v_row;

  return v_row;
end;
$$;

grant execute on function public.scorer_token_update_match(uuid, jsonb) to anon, authenticated;

select 'phase-bk applied' as status;
