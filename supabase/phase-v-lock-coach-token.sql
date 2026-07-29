-- Phase V: Lock down coach_access_token from public/authenticated table reads
--
-- teams has a blanket "public_read_teams" RLS policy (USING true) plus a
-- table-wide GRANT SELECT to anon/authenticated (phase-f). RLS is row-level,
-- not column-level, so coach_access_token (phase-u) was readable by anyone
-- via `select coach_access_token from teams` — defeating the entire point of
-- a secret link. Column-level GRANT can't be layered on top of a table-wide
-- grant, so replace the table-wide grant with an explicit column list that
-- excludes the token, and expose the token only through an admin-gated RPC.

REVOKE SELECT ON public.teams FROM anon, authenticated;
GRANT SELECT (id, name, short_name, slug, logo_url, primary_color, secondary_color, created_at)
  ON public.teams TO anon, authenticated;

-- coach_access_token itself is still writable by admins (needed for the
-- rotate-token action), just not selectable via the open table grant.
GRANT UPDATE (coach_access_token) ON public.teams TO authenticated;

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
  select coach_access_token into v_token from public.teams where id = p_team_id;
  return v_token;
end;
$$;

grant execute on function public.admin_get_coach_token(uuid) to authenticated;
