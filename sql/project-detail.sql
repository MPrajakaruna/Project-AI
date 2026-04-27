-- Schema + read queries for src/pages/app/ProjectDetail.tsx
-- Depends on: public.profiles (profiles.sql), public.projects (projects.sql), public.employees (employees.sql).
-- No RPCs — plain tables and SELECTs for Supabase/Postgres.

-- ---------------------------------------------------------------------------
-- Task lists (tab "Lists", required when creating a task)
-- ---------------------------------------------------------------------------
create table if not exists public.task_lists (
  id text primary key,
  project_id text not null references public.projects (id) on delete cascade,
  name text not null,
  sort_order integer not null default 0
);

create index if not exists task_lists_project_id_idx on public.task_lists (project_id);

comment on table public.task_lists is 'Named columns on the project board; matches TaskList in src/types/index.ts.';

alter table public.task_lists disable row level security;

grant select, insert, update, delete on table public.task_lists to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Tasks (KPIs, Tasks tab, Lists tab, Gantt tab)
-- ---------------------------------------------------------------------------
create table if not exists public.tasks (
  id text primary key,
  project_id text not null references public.projects (id) on delete cascade,
  task_list_id text not null references public.task_lists (id) on delete cascade,
  title text not null,
  description text,
  status text not null check (status in ('todo', 'in-progress', 'done', 'blocked')),
  priority text not null check (priority in ('low', 'medium', 'high', 'urgent')),
  -- Employee id (EMP…) or profile UUID when assigned to a workspace user
  assignee_id text,
  start_date text,
  due_date text not null default '',
  dependencies text[] not null default '{}',
  estimate_hours double precision,
  created_at timestamptz not null,
  updated_at timestamptz not null
);

create index if not exists tasks_project_id_idx on public.tasks (project_id);
create index if not exists tasks_task_list_id_idx on public.tasks (task_list_id);
create index if not exists tasks_assignee_id_idx on public.tasks (assignee_id);

comment on table public.tasks is 'Project tasks; matches Task in src/types/index.ts.';
comment on column public.tasks.dependencies is 'Array of other task ids this task depends on.';

alter table public.tasks disable row level security;

grant select, insert, update, delete on table public.tasks to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Milestones (Overview upcoming block + Milestones tab)
-- ---------------------------------------------------------------------------
create table if not exists public.milestones (
  id text primary key,
  project_id text not null references public.projects (id) on delete cascade,
  title text not null,
  due_date text not null,
  status text not null check (status in ('upcoming', 'completed', 'overdue'))
);

create index if not exists milestones_project_id_idx on public.milestones (project_id);

comment on table public.milestones is 'Project milestones; matches Milestone in src/types/index.ts.';

alter table public.milestones disable row level security;

grant select, insert, update, delete on table public.milestones to anon, authenticated;

-- ---------------------------------------------------------------------------
-- Example: load everything needed for Project Detail ($1 = project id text, e.g. PJ0007)
-- ---------------------------------------------------------------------------
-- Project row (header, overview, hold, customer block, progress uses tasks client-side or compute in app):
/*
select
  p.*,
  prof.full_name as owner_full_name,
  prof.email as owner_email
from public.projects p
join public.profiles prof on prof.id = p.owner_id
where p.id = $1;
*/

-- Task lists for the project:
/*
select *
from public.task_lists
where project_id = $1
order by sort_order asc, name asc;
*/

-- Tasks for the project (join list name if needed):
/*
select t.*, tl.name as task_list_name
from public.tasks t
join public.task_lists tl on tl.id = t.task_list_id
where t.project_id = $1
order by tl.sort_order, t.due_date nulls last, t.title;
*/

-- Milestones:
/*
select *
from public.milestones
where project_id = $1
order by due_date asc;
*/

-- Employees assigned to this project (assigned_project_ids contains project ref):
/*
select *
from public.employees
where $1 = any (assigned_project_ids)
order by name asc;
*/

-- Optional KPI aggregates in SQL (mirrors total/completed/due soon/overdue on the page):
/*
select
  count(*)::int as total_tasks,
  count(*) filter (where status = 'done')::int as completed_tasks,
  count(*) filter (
    where status <> 'done'
      and due_date <> ''
      and due_date::date <= (current_date + interval '7 days')::date
  )::int as due_soon,
  count(*) filter (
    where status <> 'done'
      and due_date <> ''
      and due_date::date < current_date
  )::int as overdue
from public.tasks
where project_id = $1;
*/
