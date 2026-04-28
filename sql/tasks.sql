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
  p.name as project_name,
  coalesce(prof.full_name, emp.name) as assignee_display_name,
  case
    when t.status = 'done' then false
    when nullif(trim(t.due_date), '') is null then false
    else t.due_date::date < current_date
  end as is_overdue
from public.tasks t
join public.projects p on p.id = t.project_id
left join public.profiles prof
  on t.assignee_id is not null
 and t.assignee_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
 and prof.id = t.assignee_id::uuid
left join public.employees emp on emp.id = t.assignee_id
where p.profile_id = (select id from public.profiles order by created_at desc limit 1)
order by t.due_date desc nulls last, t.title asc;

select id, name
from public.projects
where profile_id = (select id from public.profiles order by created_at desc limit 1)
order by name asc;

select count(*)::int as total_tasks
from public.tasks t
join public.projects p on p.id = t.project_id
where p.profile_id = (select id from public.profiles order by created_at desc limit 1);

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
  p.name as project_name,
  tl.name as task_list_name,
  coalesce(prof.full_name, emp.name) as assignee_display_name
from public.tasks t
join public.projects p on p.id = t.project_id
join public.task_lists tl on tl.id = t.task_list_id
left join public.profiles prof
  on t.assignee_id is not null
 and t.assignee_id ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
 and prof.id = t.assignee_id::uuid
left join public.employees emp on emp.id = t.assignee_id
where p.profile_id = (select id from public.profiles order by created_at desc limit 1)
order by tl.sort_order, t.due_date nulls last;
