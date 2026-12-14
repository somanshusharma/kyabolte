-- Poll images live in a public Supabase Storage bucket. Anyone can view them;
-- only admins can upload, replace or delete.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('poll-images', 'poll-images', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Poll images are public" on storage.objects;
create policy "Poll images are public" on storage.objects for select
  using (bucket_id = 'poll-images');

drop policy if exists "Admins upload poll images" on storage.objects;
create policy "Admins upload poll images" on storage.objects for insert to authenticated
  with check (bucket_id = 'poll-images' and public.is_admin());

drop policy if exists "Admins replace poll images" on storage.objects;
create policy "Admins replace poll images" on storage.objects for update to authenticated
  using (bucket_id = 'poll-images' and public.is_admin())
  with check (bucket_id = 'poll-images' and public.is_admin());

drop policy if exists "Admins delete poll images" on storage.objects;
create policy "Admins delete poll images" on storage.objects for delete to authenticated
  using (bucket_id = 'poll-images' and public.is_admin());
