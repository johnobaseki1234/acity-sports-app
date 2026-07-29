-- ============================================================
-- FENRIX: Phase K — Media Broadcast Matrix homepage content
-- Run in: Supabase Dashboard → SQL Editor (or scripts/run-sql.mjs)
-- ============================================================
--
-- Single CMS-style table backing three homepage surfaces:
--   hero_spotlight     -> Hero Spotlight Board (tournament/ad banner)
--   announcement       -> Media Feed Grid, left column (campus/admin)
--   editorial_feature  -> Media Feed Grid, right column (recaps/features)
--
-- Public reads only active + published + unexpired rows. Admins can
-- read/write everything (drafts included) via the existing is_admin()
-- helper from phase-f-auth-rls.sql.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.site_content (
  id           uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  type         text        NOT NULL CHECK (type IN ('hero_spotlight', 'announcement', 'editorial_feature')),
  title        text        NOT NULL,
  subtitle     text,
  body         text,
  image_url    text,
  cta_label    text,
  cta_href     text,
  is_active    boolean     NOT NULL DEFAULT true,
  priority     int         NOT NULL DEFAULT 0,
  published_at timestamptz NOT NULL DEFAULT now(),
  expires_at   timestamptz,
  created_by   uuid        REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_site_content_feed
  ON public.site_content (type, is_active, priority DESC, published_at DESC);

ALTER TABLE public.site_content ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "public_read_site_content" ON public.site_content;
DROP POLICY IF EXISTS "admin_write_site_content" ON public.site_content;

-- Public: only live rows (active, published, not expired). Admins bypass via is_admin().
CREATE POLICY "public_read_site_content" ON public.site_content
  FOR SELECT USING (
    public.is_admin()
    OR (
      is_active = true
      AND published_at <= now()
      AND (expires_at IS NULL OR expires_at > now())
    )
  );

CREATE POLICY "admin_write_site_content" ON public.site_content
  FOR ALL USING (public.is_admin()) WITH CHECK (public.is_admin());

GRANT SELECT ON public.site_content TO anon;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.site_content TO authenticated;
