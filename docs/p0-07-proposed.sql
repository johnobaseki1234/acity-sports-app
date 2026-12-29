-- REVIEW ONLY. All statements are commented out. This is not a migration.
-- Require owner approval, live catalog comparison, a rollback plan and isolated tests.
-- Do not apply to the current visitor-ID client. Guest sync would stop working.
-- First bind new follows to a verified Auth identity and route subscription
-- management through a trusted server with ownership checks. Keep existing
-- unverified records separate until ownership and retention are resolved.
/*
BEGIN;

-- Only after checking all other policies, role inheritance and column grants.
ALTER TABLE public.user_follows ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS user_follows_select ON public.user_follows;
DROP POLICY IF EXISTS user_follows_insert ON public.user_follows;
DROP POLICY IF EXISTS user_follows_delete ON public.user_follows;
REVOKE ALL PRIVILEGES ON TABLE public.user_follows FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.user_follows TO authenticated;
CREATE POLICY own_follow_read ON public.user_follows FOR SELECT TO authenticated
  USING (user_id = (SELECT auth.uid()));
CREATE POLICY own_follow_add ON public.user_follows FOR INSERT TO authenticated
  WITH CHECK (user_id = (SELECT auth.uid()));
CREATE POLICY own_follow_remove ON public.user_follows FOR DELETE TO authenticated
  USING (user_id = (SELECT auth.uid()));

ALTER TABLE public.push_subscriptions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS push_subscriptions_select ON public.push_subscriptions;
DROP POLICY IF EXISTS push_subscriptions_insert ON public.push_subscriptions;
DROP POLICY IF EXISTS push_subscriptions_update ON public.push_subscriptions;
DROP POLICY IF EXISTS push_subscriptions_delete ON public.push_subscriptions;
REVOKE ALL PRIVILEGES ON TABLE public.push_subscriptions FROM PUBLIC, anon, authenticated;
-- Verify server-only grants for delivery, registration and cleanup separately.

-- Only after confirming the three admin write policies for each bucket,
-- the is_admin predicate and the absence of other permissive write paths.
DROP POLICY IF EXISTS "Dev upload sports media" ON storage.objects;
DROP POLICY IF EXISTS "Dev update sports media" ON storage.objects;
DROP POLICY IF EXISTS "Dev delete sports media" ON storage.objects;

-- Keep account role assignments out of ordinary client writes if the owner
-- confirms role management is server-only. Preserve role reads and audit inserts
-- by the designated server. Never rely on profile fields for privileged access.
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON TABLE public.user_roles,
  public.admin_audit_log FROM PUBLIC, anon, authenticated;

-- Rehearsal only. No commit instruction is included.
ROLLBACK;
*/
