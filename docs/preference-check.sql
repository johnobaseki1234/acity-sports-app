-- Read-only verification in the Fenrix Supabase SQL Editor.
-- Returns only table metadata, grants and policy expressions. No account rows.
select c.relrowsecurity as rls_enabled,
       has_table_privilege('authenticated', c.oid, 'SELECT') as member_read,
       has_table_privilege('authenticated', c.oid, 'INSERT') as member_insert,
       has_table_privilege('authenticated', c.oid, 'UPDATE') as member_update,
       has_table_privilege('anon', c.oid, 'SELECT') as guest_read_grant,
       has_table_privilege('anon', c.oid, 'INSERT') as guest_insert_grant,
       has_table_privilege('anon', c.oid, 'UPDATE') as guest_update_grant,
       p.cmd, p.roles, p.permissive, p.qual, p.with_check
from pg_class c
left join pg_policies p on p.schemaname = 'public' and p.tablename = c.relname
where c.oid = 'public.user_preferences'::regclass;
