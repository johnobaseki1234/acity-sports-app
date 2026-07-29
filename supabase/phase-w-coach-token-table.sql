-- Phase W: Move the coach token off the teams table entirely
--
-- phase-v tried to lock down teams.coach_access_token with a column-level
-- REVOKE + partial re-GRANT, but PostgreSQL does NOT silently drop
-- inaccessible columns from `select *` under column-level grants — it
-- errors with "permission denied for table teams" for the whole query.
-- That would have broken every existing `.select("*")` call on teams across
-- the app (TeamForm, public team pages, match displays, etc.).
--
-- Correct fix: give the secret its own table with NO public policy at all,
-- rather than trying to carve a hole out of teams' already-public grant.

-- 1. New table, RLS locked to admins only (SECURITY DEFINER functions below
--    bypass this for the actual coach-console traffic).
create table if not exists public.team_coach_tokens (
  team_id uuid primary key references public.teams(id) on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now()
);

alter table public.team_coach_tokens enable row level security;

DROP POLICY IF EXISTS "admin_all_coach_tokens" ON public.team_coach_tokens;
CREATE POLICY "admin_all_coach_tokens" ON public.team_coach_tokens
  FOR ALL TO authenticated
  USING (public.is_admin()) WITH CHECK (public.is_admin());

-- No GRANT to anon/authenticated at all — every access path goes through a
-- SECURITY DEFINER function, never direct table reads.

-- 2. Backfill from the old column (each team that already got an
--    auto-generated token in phase-u keeps the same value), then drop it.
insert into public.team_coach_tokens (team_id, token)
select id, coach_access_token from public.teams
where coach_access_token is not null
on conflict (team_id) do nothing;

alter table public.teams drop column if exists coach_access_token;

-- 3. Undo phase-v's column-level grant surgery on teams — restore the
--    original blanket public-read grant now that there's no secret column
--    on this table to protect.
REVOKE SELECT ON public.teams FROM anon, authenticated;
GRANT SELECT ON public.teams TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.teams TO authenticated;

-- 4. Re-point the coach RPCs at the new table.
create or replace function public.coach_team_id(p_token uuid)
returns uuid
language sql stable security definer
as $$
  select team_id from public.team_coach_tokens where token = p_token;
$$;

create or replace function public.coach_get_team(p_token uuid)
returns table(id uuid, name text, short_name text, logo_url text, primary_color text)
language sql stable security definer
as $$
  select t.id, t.name, t.short_name, t.logo_url, t.primary_color
  from public.teams t
  join public.team_coach_tokens tok on tok.team_id = t.id
  where tok.token = p_token;
$$;

create or replace function public.admin_get_coach_token(p_team_id uuid)
returns uuid
language plpgsql stable security definer
as $$
declare
  v_token uuid;
begin
  if not public.is_admin() then
    raise exception 'Not authorized';
  end if;
  select token into v_token from public.team_coach_tokens where team_id = p_team_id;
  if v_token is null then
    insert into public.team_coach_tokens (team_id) values (p_team_id)
    returning token into v_token;
  end if;
  return v_token;
end;
$$;

create or replace function public.admin_rotate_coach_token(p_team_id uuid)
returns uuid
language plpgsql security definer
as $$
declare
  v_token uuid := gen_random_uuid();
begin
  if not public.is_admin() then
    raise exception 'Not authorized';
  end if;
  insert into public.team_coach_tokens (team_id, token) values (p_team_id, v_token)
  on conflict (team_id) do update set token = v_token;
  return v_token;
end;
$$;

grant execute on function public.coach_team_id(uuid) to anon, authenticated;
grant execute on function public.coach_get_team(uuid) to anon, authenticated;
grant execute on function public.admin_get_coach_token(uuid) to authenticated;
grant execute on function public.admin_rotate_coach_token(uuid) to authenticated;
