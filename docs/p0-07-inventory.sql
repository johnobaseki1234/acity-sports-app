-- Optional owner review only. A single metadata SELECT, never run by the reviewer.
-- No row data, account details, policy text, function bodies or custom names returned.
-- Counts flag work for private review. A zero count does not certify safety.
with targets as (
  select c.oid, c.relrowsecurity, n.nspname, c.relname,
    case
      when n.nspname = 'storage' then 'storage.objects'
      when c.relname in ('profiles','user_roles','user_follows','user_preferences',
        'push_subscriptions','match_scorer_tokens','team_coach_tokens',
        'admin_audit_log','matches','match_events','demo_requests')
        then c.relname::text
      else 'other public tables'
    end as scope
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r','p') and (n.nspname = 'public'
    or (n.nspname = 'storage' and c.relname = 'objects'))
), checks as (
  select t.*,
    has_table_privilege('anon', t.oid, 'INSERT, UPDATE, DELETE') as guest_dml,
    has_table_privilege('authenticated', t.oid, 'INSERT, UPDATE, DELETE') as member_dml,
    exists (select 1 from pg_policies p where p.schemaname = t.nspname
      and p.tablename = t.relname and p.policyname ilike 'Dev %') as dev_rule,
    exists (select 1 from pg_policies p where p.schemaname = t.nspname
      and p.tablename = t.relname and p.permissive = 'PERMISSIVE'
      and p.cmd <> 'SELECT' and (p.qual = 'true' or p.with_check = 'true'
        or (p.qual is null and p.with_check is null))) as broad_write
  from targets t
)
select scope, count(*) as tables,
  count(*) filter (where not relrowsecurity) as rls_off,
  count(*) filter (where guest_dml) as anon_write_grant,
  count(*) filter (where member_dml) as signed_in_write_grant,
  count(*) filter (where dev_rule) as dev_policy_present,
  count(*) filter (where broad_write) as unconditional_write_clause,
  (select count(*) from pg_proc f join pg_namespace n on n.oid = f.pronamespace
    where n.nspname = 'public' and f.prosecdef
      and has_function_privilege('anon', f.oid, 'EXECUTE')
      and not exists (select 1 from unnest(f.proconfig) cfg
        where cfg like 'search_path=%')) as global_anon_definers_without_fixed_path
from checks group by scope order by scope;
