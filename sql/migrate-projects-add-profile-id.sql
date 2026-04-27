-- Add profile_id → public.profiles(id) for existing databases that only had owner_id.
-- Run in Supabase SQL Editor after public.projects exists.

alter table public.projects
  add column if not exists profile_id uuid references public.profiles (id) on delete cascade;

comment on column public.projects.profile_id is 'profiles.id for the user who created this project (creator).';

-- Fill from owner_id when that column exists (same creator id the app uses).
update public.projects
set profile_id = owner_id
where profile_id is null;

create index if not exists projects_profile_id_idx on public.projects (profile_id);

-- Optional: enforce NOT NULL after verifying every row has profile_id
-- alter table public.projects alter column profile_id set not null;
