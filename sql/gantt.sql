select id, name
from public.projects
where profile_id = (select id from public.profiles order by created_at desc limit 1)
order by name asc;

with scoped as (
  select
    t.id,
    t.project_id,
    t.task_list_id,
    t.title,
    t.description,
    t.status,
    t.priority,
    t.assignee_id,
    t.start_date,
    t.due_date,
    t.dependencies,
    t.estimate_hours,
    t.created_at,
    t.updated_at,
    coalesce(prof.full_name, emp.name) as assignee_display_name
  from public.tasks t
  join public.projects p on p.id = t.project_id
  left join public.profiles prof
    on t.assignee_id is not null
   and t.assignee_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
   and prof.id = t.assignee_id::uuid
  left join public.employees emp on emp.id = t.assignee_id
  where p.profile_id = (select id from public.profiles order by created_at desc limit 1)
    and t.project_id = (
      select id from public.projects
      where profile_id = (select id from public.profiles order by created_at desc limit 1)
      order by name
      limit 1
    )
    and nullif(trim(t.start_date), '') is not null
    and nullif(trim(t.due_date), '') is not null
)
select *
from scoped s
order by s.start_date asc, s.due_date asc, s.title asc;

select
  count(*)::int as total_tasks,
  count(*) filter (where t.status = 'in-progress')::int as in_progress,
  count(*) filter (where t.status = 'done')::int as done,
  count(*) filter (where t.status = 'blocked')::int as blocked
from public.tasks t
join public.projects p on p.id = t.project_id
where p.profile_id = (select id from public.profiles order by created_at desc limit 1)
  and t.project_id = (
    select id from public.projects
    where profile_id = (select id from public.profiles order by created_at desc limit 1)
    order by name
    limit 1
  )
  and nullif(trim(t.start_date), '') is not null
  and nullif(trim(t.due_date), '') is not null;

select distinct d.id, d.title, d.status
from public.tasks t
join public.projects p on p.id = t.project_id
cross join lateral unnest(t.dependencies) as dep_id
join public.tasks d on d.id = dep_id
where p.profile_id = (select id from public.profiles order by created_at desc limit 1)
  and t.project_id = (
    select id from public.projects
    where profile_id = (select id from public.profiles order by created_at desc limit 1)
    order by name
    limit 1
  )
  and cardinality(t.dependencies) > 0;

select
  t.id,
  t.project_id,
  t.task_list_id,
  t.title,
  t.description,
  t.status,
  t.priority,
  t.assignee_id,
  t.start_date,
  t.due_date,
  t.dependencies,
  t.estimate_hours,
  t.created_at,
  t.updated_at,
  coalesce(prof.full_name, emp.name) as assignee_display_name
from public.tasks t
join public.projects p on p.id = t.project_id
left join public.profiles prof
  on t.assignee_id is not null
 and t.assignee_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
 and prof.id = t.assignee_id::uuid
left join public.employees emp on emp.id = t.assignee_id
where p.profile_id = (select id from public.profiles order by created_at desc limit 1)
  and nullif(trim(t.start_date), '') is not null
  and nullif(trim(t.due_date), '') is not null
order by t.project_id, t.start_date asc nulls last, t.title asc;
