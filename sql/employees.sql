-- public.employees — Register Employee dialog (Employees.tsx) + Employee type (src/types/index.ts).
-- Dialog layout (single form): (1) name/email/phones (2) role/dept + Free banner (3) salary + address (4) ID/License attachment + actions.
-- Requires public.profiles from profiles.sql if you use profile_id.

create table if not exists public.employees (
  id text primary key,
  employee_reference_id text unique,
  name text not null,
  email text not null,
  phone text not null,
  phone_alt text,
  address text,
  role text not null,
  department text not null,
  status text not null check (status in ('active', 'free', 'hold')),
  salary numeric,
  joined_at text not null,
  assigned_project_ids text[] not null default '{}',
  id_document jsonb,
  avatar_url text,
  profile_id uuid references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.employees is 'Team members from Register Employee / Edit dialog.';
comment on column public.employees.employee_reference_id is 'Human-readable ref e.g. EMP0001.';
comment on column public.employees.status is 'New registrations use free; active when assigned to a project.';
comment on column public.employees.id_document is 'Optional ID/license upload: { name, mimeType, size, dataUrl }.';
comment on column public.employees.assigned_project_ids is 'Project ids (e.g. PJ0007) from Assign Projects dialog.';

create index if not exists employees_email_idx on public.employees (email);
create index if not exists employees_department_idx on public.employees (department);
create index if not exists employees_status_idx on public.employees (status);
create index if not exists employees_profile_id_idx on public.employees (profile_id);

alter table public.employees disable row level security;

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.employees to anon, authenticated;
