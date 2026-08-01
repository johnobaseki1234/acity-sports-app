-- ============================================================
-- FENRIX: Phase BM — Production hardening
--
-- RUN THIS IN THE SUPABASE SQL EDITOR (direct Postgres is unreachable from
-- this workstation — see [[project_db_access_blocked]]).
--
-- Two independent security fixes, both raised by a second-opinion audit.
--
--   1. Close the dev-mode write hole. `supabase-schema.sql` was written when
--      auth was disabled for testing, and it still ends with:
--
--          grant insert, update, delete on all tables in schema public
--            to anon, authenticated;
--          create policy "Dev write teams" on teams for all using (true);
--          ... (same for sports, seasons, season_teams, players, matches,
--               match_events, and schools via fix-schools-rls.sql)
--
--      `anon` is the key shipped in the browser bundle of every visitor. A
--      policy of `using (true)` plus a table-level write grant means any
--      person who opens DevTools can DELETE every match, rewrite any score, or
--      edit any roster — RLS is enabled but the dev policy waves everything
--      through. phase-f added the correct per-table admin policies but never
--      revoked these, and Postgres applies policies with OR: one permissive
--      `using (true)` defeats every strict policy sitting beside it.
--
--   2. Scope the scorer-token editing RPCs to the token's own side. phase-bk
--      let ANY valid token for a match void, restore or re-attribute ANY event
--      on it — so the Home Scorer link could void the away team's goals. These
--      links get forwarded over WhatsApp to student volunteers.
--
-- Idempotent. Safe to re-run.
-- ============================================================

-- ============================================================
-- 1. REVOKE the dev-mode write access
-- ============================================================

-- 1a. Drop every permissive dev policy, wherever it landed.
do $$
declare r record;
begin
  for r in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and (policyname ilike 'Dev write%' or policyname ilike 'Dev %')
  loop
    execute format('drop policy if exists %I on %I.%I', r.policyname, r.schemaname, r.tablename);
    raise notice 'dropped permissive policy % on %', r.policyname, r.tablename;
  end loop;
end $$;

-- 1b. anon must never write. Every legitimate anonymous write path in Fenrix
--     goes through a SECURITY DEFINER function (the scorer-token RPCs, the
--     coach-token RPCs), which does not need — and must not have — a table
--     grant. The one exception is demo_requests: the public
--     "Bring Fenrix to your school" form inserts directly, so its INSERT is
--     re-granted below.
revoke insert, update, delete on all tables in schema public from anon;

-- 1c. Public lead capture is the sole anonymous direct write.
do $$
begin
  if exists (select 1 from information_schema.tables
             where table_schema = 'public' and table_name = 'demo_requests') then
    execute 'grant insert on public.demo_requests to anon';
  end if;
end $$;

-- 1d. Stop NEW tables from inheriting anonymous write access. The original
--     `alter default privileges` is why this kept coming back on every table
--     added after the fact.
alter default privileges in schema public
  revoke insert, update, delete on tables from anon;

-- 1e. `authenticated` keeps its table grants — that is correct, because RLS
--     is what gates those writes and phase-f defines the real policies. This
--     migration deliberately does NOT touch them; removing them would break
--     every admin and scorer action.

-- ============================================================
-- 2. SCOPE the scorer-token edit RPCs to the token's own side
-- ============================================================
-- Shared rule: 'official' may edit anything on its match (that is the
-- commissioner role, and it already owns clock/period/status). 'home' and
-- 'away' may only touch events belonging to their OWN team.

create or replace function public.scorer_token_may_edit_event(p_token uuid, p_event_id uuid)
returns boolean
language plpgsql stable security definer
set search_path = public
as $$
declare
  v_match_id uuid;
  v_role text;
  v_event_team uuid;
  v_home uuid;
  v_away uuid;
begin
  select r.match_id, r.role into v_match_id, v_role
  from public.scorer_token_resolve(p_token) r;
  if v_match_id is null then
    return false;
  end if;

  select team_id into v_event_team
  from public.match_events
  where id = p_event_id and match_id = v_match_id;
  if v_event_team is null then
    return false;  -- not found, or not on this match
  end if;

  if v_role = 'official' then
    return true;
  end if;

  select home_team_id, away_team_id into v_home, v_away
  from public.matches where id = v_match_id;

  return (v_role = 'home' and v_event_team = v_home)
      or (v_role = 'away' and v_event_team = v_away);
end;
$$;

grant execute on function public.scorer_token_may_edit_event(uuid, uuid) to anon, authenticated;

create or replace function public.scorer_token_void_event(p_token uuid, p_event_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.scorer_token_may_edit_event(p_token, p_event_id) then
    raise exception 'This link cannot edit that event';
  end if;
  update public.match_events set voided_at = now() where id = p_event_id;
end;
$$;

create or replace function public.scorer_token_restore_event(p_token uuid, p_event_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.scorer_token_may_edit_event(p_token, p_event_id) then
    raise exception 'This link cannot edit that event';
  end if;
  update public.match_events set voided_at = null where id = p_event_id;
end;
$$;

create or replace function public.scorer_token_reattribute_event(p_token uuid, p_event_id uuid, p_player_id uuid)
returns void
language plpgsql security definer
set search_path = public
as $$
declare
  v_event_team uuid;
  v_player_team uuid;
begin
  if not public.scorer_token_may_edit_event(p_token, p_event_id) then
    raise exception 'This link cannot edit that event';
  end if;

  -- A re-attribution must stay within the team that produced the event —
  -- otherwise a goal could be moved onto an opposition player.
  select team_id into v_event_team from public.match_events where id = p_event_id;
  select team_id into v_player_team from public.players where id = p_player_id;
  if v_player_team is distinct from v_event_team then
    raise exception 'Player is not on the team that recorded this event';
  end if;

  update public.match_events set player_id = p_player_id where id = p_event_id;
end;
$$;

grant execute on function public.scorer_token_void_event(uuid, uuid)                     to anon, authenticated;
grant execute on function public.scorer_token_restore_event(uuid, uuid)                   to anon, authenticated;
grant execute on function public.scorer_token_reattribute_event(uuid, uuid, uuid)         to anon, authenticated;

-- ============================================================
-- 3. VERIFY
-- ============================================================
-- Expect: zero permissive dev policies, and no write privileges for anon
-- other than demo_requests INSERT.
select 'permissive dev policies remaining' as check, count(*)::text as value
from pg_policies where schemaname = 'public' and policyname ilike 'Dev %'
union all
select 'anon write grants remaining (want only demo_requests)',
       coalesce(string_agg(distinct table_name || ':' || privilege_type, ', '), 'none')
from information_schema.role_table_grants
where grantee = 'anon'
  and table_schema = 'public'
  and privilege_type in ('INSERT', 'UPDATE', 'DELETE');

select 'phase-bm applied' as status;
