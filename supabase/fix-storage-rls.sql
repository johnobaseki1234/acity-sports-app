-- ============================================================
-- FENRIX — Fix Storage RLS for team-logos / player-photos
-- Run: node scripts/run-sql.mjs supabase/fix-storage-rls.sql
-- ============================================================
--
-- Root cause: storage.objects had leftover template policies with the
-- placeholder bucket id never replaced —
--   "Allow Public Uploads"  INSERT WITH CHECK (bucket_id = 'YOUR_BUCKET_NAME')
--   "Allow Public Reads"    SELECT USING     (bucket_id = 'YOUR_BUCKET_NAME')
-- Since no real bucket is ever named 'YOUR_BUCKET_NAME', every insert to
-- team-logos/player-photos was rejected with "new row violates row-level
-- security policy". Replace them with policies scoped to the real buckets,
-- gated to admins for writes.
-- ============================================================

DROP POLICY IF EXISTS "Allow Public Uploads" ON storage.objects;
DROP POLICY IF EXISTS "Allow Public Reads"   ON storage.objects;
DROP POLICY IF EXISTS "admin_upload_logos_photos" ON storage.objects;
DROP POLICY IF EXISTS "admin_update_logos_photos" ON storage.objects;
DROP POLICY IF EXISTS "admin_delete_logos_photos" ON storage.objects;
DROP POLICY IF EXISTS "public_read_logos_photos"  ON storage.objects;

-- Admins (System_Admin via public.is_admin()) can upload/replace/remove
-- team logos and player photos.
CREATE POLICY "admin_upload_logos_photos" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id IN ('team-logos', 'player-photos') AND public.is_admin());

CREATE POLICY "admin_update_logos_photos" ON storage.objects
  FOR UPDATE TO authenticated
  USING      (bucket_id IN ('team-logos', 'player-photos') AND public.is_admin())
  WITH CHECK (bucket_id IN ('team-logos', 'player-photos') AND public.is_admin());

CREATE POLICY "admin_delete_logos_photos" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id IN ('team-logos', 'player-photos') AND public.is_admin());

-- Both buckets are already marked public (getPublicUrl bypasses RLS for
-- reads), but keep an explicit read policy so list/download via the API
-- client also works for everyone.
CREATE POLICY "public_read_logos_photos" ON storage.objects
  FOR SELECT USING (bucket_id IN ('team-logos', 'player-photos'));
