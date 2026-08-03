-- ============================================================
-- FENRIX: Phase BR — Self-Serve Coach/Athlete Registration (Audit Fix 23)
-- Run in: Supabase Dashboard -> SQL Editor
-- ============================================================
--
-- Separate from `user_roles` (System_Admin / School_Scorer / Student_User),
-- which every RLS policy and adminGuard.ts keys off. `profiles` is a
-- lighter-weight registration record for the two roles this app never
-- issued accounts for before: Coach and Athlete. It does not grant any
-- permission by itself — approving a profile is a manual admin decision,
-- not an automatic RLS grant, so nothing existing changes behavior.
--
-- id == auth.users.id (1:1), so a rejected signup can be cleanly deleted
-- from both tables by admin.auth.admin.deleteUser().
-- ============================================================

CREATE TABLE IF NOT EXISTS public.profiles (
  id         uuid        PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email      text        NOT NULL,
  full_name  text        NOT NULL,
  role       text        NOT NULL CHECK (role IN ('coach', 'athlete')),
  status     text        NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'rejected')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_profiles_status ON public.profiles (status);

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "self_read_own_profile" ON public.profiles;
DROP POLICY IF EXISTS "self_insert_own_profile" ON public.profiles;
DROP POLICY IF EXISTS "admin_read_all_profiles" ON public.profiles;
DROP POLICY IF EXISTS "admin_write_profiles" ON public.profiles;

-- A signed-up user can read their own pending/active/rejected status...
CREATE POLICY "self_read_own_profile" ON public.profiles
  FOR SELECT USING (auth.uid() = id);

-- ...and can create exactly one row for themselves at signup, always pending
-- (can't self-approve by inserting status = 'active').
CREATE POLICY "self_insert_own_profile" ON public.profiles
  FOR INSERT WITH CHECK (auth.uid() = id AND status = 'pending');

-- Admins see and manage every registration.
CREATE POLICY "admin_read_all_profiles" ON public.profiles
  FOR SELECT USING (public.is_admin());

CREATE POLICY "admin_write_profiles" ON public.profiles
  FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "admin_delete_profiles" ON public.profiles
  FOR DELETE USING (public.is_admin());

GRANT SELECT, INSERT ON public.profiles TO authenticated;
GRANT SELECT, UPDATE, DELETE ON public.profiles TO authenticated;
