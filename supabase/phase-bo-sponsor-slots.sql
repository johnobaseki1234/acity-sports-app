-- ============================================================
-- FENRIX: Phase BO — Sponsor Placement Unit (Audit Fix 24)
-- Run in: Supabase Dashboard -> SQL Editor
-- ============================================================
--
-- Replaces the static "Powered by Fenrix Partners" footer line with a
-- real, admin-managed sponsor slot. `slot_name` lets a future placement
-- (e.g. "match_page") reuse the same table without a new migration.
-- Public reads only the active row per slot; admins manage everything
-- via the existing is_admin() helper from phase-f-auth-rls.sql.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.sponsor_slots (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  slot_name    text        NOT NULL,
  sponsor_name text        NOT NULL,
  logo_url     text,
  link_url     text,
  is_active    boolean     NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_sponsor_slots_active
  ON public.sponsor_slots (slot_name, is_active);

ALTER TABLE public.sponsor_slots ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_sponsor_slots" ON public.sponsor_slots;
DROP POLICY IF EXISTS "admin_write_sponsor_slots" ON public.sponsor_slots;

CREATE POLICY "public_read_sponsor_slots" ON public.sponsor_slots
  FOR SELECT USING (public.is_admin() OR is_active = true);

CREATE POLICY "admin_write_sponsor_slots" ON public.sponsor_slots
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

GRANT SELECT ON public.sponsor_slots TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.sponsor_slots TO authenticated;
