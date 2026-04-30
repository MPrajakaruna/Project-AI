-- Storage policies for bucket `projectai` (folder prefix `profile/`).
-- Run in Supabase SQL Editor after the bucket exists.
-- Paths: signup logos `profile/{profileId}/logo.ext`, chat/project attachments `profile/{profileId}/projects/{projectId}/…`.
-- Ensure the bucket is set to **public** if you use getPublicUrl() (Dashboard → Storage → projectai → public bucket).

drop policy if exists "projectai public read" on storage.objects;
drop policy if exists "projectai anon insert profile" on storage.objects;
drop policy if exists "projectai anon update profile" on storage.objects;
drop policy if exists "projectai anon delete profile" on storage.objects;

-- Allow anyone to read objects (needed for <img src={logo_url} />).
create policy "projectai public read"
on storage.objects for select
to public
using (bucket_id = 'projectai');

-- Allow uploads from the anon key into profile/* (matches browser signup).
create policy "projectai anon insert profile"
on storage.objects for insert
to anon
with check (
  bucket_id = 'projectai'
  and name like 'profile/%'
);

-- Upsert/replace logos
create policy "projectai anon update profile"
on storage.objects for update
to anon
using (bucket_id = 'projectai' and name like 'profile/%')
with check (bucket_id = 'projectai' and name like 'profile/%');

-- Cleanup if DB update fails after upload (optional but avoids orphaned files).
create policy "projectai anon delete profile"
on storage.objects for delete
to anon
using (bucket_id = 'projectai' and name like 'profile/%');
