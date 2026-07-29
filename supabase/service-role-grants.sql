-- service_role bypasses RLS but NOT standard Postgres GRANTs (see
-- project_db_direct_access memory / phase-f-auth-rls.sql for the same
-- gotcha with user_roles). The notification API routes (src/app/api/
-- notifications/*) use the service-role client to read across all users'
-- data, which requires explicit SELECT grants on these tables.

grant select on public.matches to service_role;
grant select on public.teams to service_role;
grant select on public.seasons to service_role;
grant select on public.sports to service_role;
grant select on public.match_events to service_role;
grant select on public.players to service_role;
grant select on public.user_follows to service_role;
