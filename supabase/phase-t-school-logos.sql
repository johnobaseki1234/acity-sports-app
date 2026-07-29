-- Phase T: School logo uploads
--
-- New public storage bucket for school crests, following the exact same
-- pattern as team-logos / player-photos (see fix-storage-rls.sql): admins
-- can upload/replace/remove, everyone can read.

insert into storage.buckets (id, name, public)
values ('school-logos', 'school-logos', true)
on conflict (id) do nothing;

DROP POLICY IF EXISTS "admin_upload_school_logos" ON storage.objects;
DROP POLICY IF EXISTS "admin_update_school_logos" ON storage.objects;
DROP POLICY IF EXISTS "admin_delete_school_logos" ON storage.objects;
DROP POLICY IF EXISTS "public_read_school_logos"  ON storage.objects;

CREATE POLICY "admin_upload_school_logos" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'school-logos' AND public.is_admin());

CREATE POLICY "admin_update_school_logos" ON storage.objects
  FOR UPDATE TO authenticated
  USING      (bucket_id = 'school-logos' AND public.is_admin())
  WITH CHECK (bucket_id = 'school-logos' AND public.is_admin());

CREATE POLICY "admin_delete_school_logos" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'school-logos' AND public.is_admin());

CREATE POLICY "public_read_school_logos" ON storage.objects
  FOR SELECT USING (bucket_id = 'school-logos');
