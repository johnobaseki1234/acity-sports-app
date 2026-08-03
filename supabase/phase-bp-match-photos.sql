-- ============================================================
-- FENRIX: Phase BP — Per-Match Photo Gallery (Audit Fix 20)
-- Run in: Supabase Dashboard -> SQL Editor
-- ============================================================
--
-- Admins/scorers upload post-match photos (Cloudinary URLs); fans browse
-- them on the match detail page. Public reads everything for a match —
-- there's no draft/published distinction here, a photo is either posted
-- or it isn't. Writes are admin-only via is_admin() (phase-f-auth-rls.sql).
-- ============================================================

CREATE TABLE IF NOT EXISTS public.match_photos (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id    uuid        NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  photo_url   text        NOT NULL,
  caption     text,
  uploaded_by uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_match_photos_match
  ON public.match_photos (match_id, created_at DESC);

ALTER TABLE public.match_photos ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_match_photos" ON public.match_photos;
DROP POLICY IF EXISTS "admin_write_match_photos" ON public.match_photos;

CREATE POLICY "public_read_match_photos" ON public.match_photos
  FOR SELECT USING (true);

CREATE POLICY "admin_write_match_photos" ON public.match_photos
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

GRANT SELECT ON public.match_photos TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.match_photos TO authenticated;
