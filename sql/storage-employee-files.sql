-- Storage policies for bucket `employee-files` (folders: avatars/, ids/).
-- 1) In Supabase Dashboard → Storage → New bucket → name: employee-files
--    Enable "Public bucket" if you use getPublicUrl() for <img src> / links.
-- 2) Run this script in the SQL editor.

drop policy if exists "employee_files public read" on storage.objects;
drop policy if exists "employee_files anon insert" on storage.objects;
drop policy if exists "employee_files anon update" on storage.objects;
drop policy if exists "employee_files anon delete" on storage.objects;

create policy "employee_files public read"
on storage.objects for select
to public
using (bucket_id = 'employee-files');

create policy "employee_files anon insert"
on storage.objects for insert
to anon
with check (
  bucket_id = 'employee-files'
  and (name like 'avatars/%' or name like 'ids/%')
);

create policy "employee_files anon update"
on storage.objects for update
to anon
using (bucket_id = 'employee-files' and (name like 'avatars/%' or name like 'ids/%'))
with check (bucket_id = 'employee-files' and (name like 'avatars/%' or name like 'ids/%'));

create policy "employee_files anon delete"
on storage.objects for delete
to anon
using (bucket_id = 'employee-files' and (name like 'avatars/%' or name like 'ids/%'));
