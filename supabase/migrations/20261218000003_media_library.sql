-- KyaBolte: media library. Supabase Storage only (not part of the PGlite tests).
--   * poll-media: short video clips (MP4/WebM, up to 50 MB) and extra images
--     for slides. Public to view; only admins upload, replace or delete.
--   * Listing files: public buckets are viewed by their public URL, which does
--     not need a select policy. The old "anyone can select" policies also let
--     anyone list every file name, so listing is now for admins only.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('poll-media', 'poll-media', true, 52428800,
        array['video/mp4', 'video/webm', 'image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Admins upload poll media" on storage.objects;
create policy "Admins upload poll media" on storage.objects for insert to authenticated
  with check (bucket_id = 'poll-media' and public.is_admin());
drop policy if exists "Admins replace poll media" on storage.objects;
create policy "Admins replace poll media" on storage.objects for update to authenticated
  using (bucket_id = 'poll-media' and public.is_admin()) with check (bucket_id = 'poll-media' and public.is_admin());
drop policy if exists "Admins delete poll media" on storage.objects;
create policy "Admins delete poll media" on storage.objects for delete to authenticated
  using (bucket_id = 'poll-media' and public.is_admin());

drop policy if exists "Poll images are public" on storage.objects;
drop policy if exists "Poll audio is public" on storage.objects;
drop policy if exists "Admins list media" on storage.objects;
create policy "Admins list media" on storage.objects for select to authenticated
  using (bucket_id in ('poll-images', 'poll-audio', 'poll-media') and public.is_admin());
