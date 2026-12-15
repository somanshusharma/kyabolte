-- Audio stories for polls. Supabase Storage only (not part of the PGlite tests).
-- Public bucket; only admins upload, replace or delete.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('poll-audio', 'poll-audio', true, 10485760,
        array['audio/mpeg', 'audio/mp4', 'audio/x-m4a', 'audio/aac', 'audio/ogg', 'audio/webm', 'audio/wav'])
on conflict (id) do update
  set public = excluded.public, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Poll audio is public" on storage.objects;
create policy "Poll audio is public" on storage.objects for select using (bucket_id = 'poll-audio');
drop policy if exists "Admins upload poll audio" on storage.objects;
create policy "Admins upload poll audio" on storage.objects for insert to authenticated
  with check (bucket_id = 'poll-audio' and public.is_admin());
drop policy if exists "Admins replace poll audio" on storage.objects;
create policy "Admins replace poll audio" on storage.objects for update to authenticated
  using (bucket_id = 'poll-audio' and public.is_admin()) with check (bucket_id = 'poll-audio' and public.is_admin());
drop policy if exists "Admins delete poll audio" on storage.objects;
create policy "Admins delete poll audio" on storage.objects for delete to authenticated
  using (bucket_id = 'poll-audio' and public.is_admin());

