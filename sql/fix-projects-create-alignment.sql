-- Align existing Supabase databases with insertProjectRecord / Projects.tsx.
-- Run once in SQL Editor if project creation fails or new rows don't appear in fetchProjectsByProfileId.
--
-- Fixes common drift:
--   • Missing profile_id (older installs before migrate-projects-add-profile-id.sql)
--   • profile_id NULL rows blocking NOT NULL + FK parity with owner_id

alter table public.projects
  add column if not exists profile_id uuid references public.profiles (id) on delete cascade;

comment on column public.projects.profile_id is 'profiles.id workspace scope — same as owner_id for wizard-created rows; required for list queries.';

update public.projects
set profile_id = owner_id
where profile_id is null
  and owner_id is not null;

create index if not exists projects_profile_id_idx on public.projects (profile_id);

-- Optional: enforce NOT NULL after verifying no orphans remain
-- (omit if you still have legacy rows without matching profiles)
do $$
begin
  if not exists (select 1 from public.projects where profile_id is null) then
    alter table public.projects alter column profile_id set not null;
  end if;
exception
  when others then
    raise notice 'Could not set projects.profile_id NOT NULL: %', sqlerrm;
end;
$$;
