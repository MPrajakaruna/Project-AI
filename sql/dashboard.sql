select full_name
from public.profiles
where id = (select id from public.profiles order by created_at desc limit 1);

with scoped_projects as (
  select
    p.*,
    case
      when p.status in ('completed', 'hold') then p.status::text
      when coalesce(nullif(trim(p.delivery_date), ''), nullif(trim(p.end_date), '')) is not null
        and (coalesce(nullif(trim(p.delivery_date), ''), p.end_date))::date < current_date
        and p.status not in ('completed', 'hold')
        then 'overdue'
      when p.status = 'overdue' then 'overdue'
      else coalesce(nullif(trim(p.status), ''), 'active')
    end as display_status
  from public.projects p
  where p.profile_id = (select id from public.profiles order by created_at desc limit 1)
)
select
  count(*) filter (where display_status = 'active')::int as active_projects,
  (
    select count(*)::int
    from public.tasks t
    join public.projects p2 on p2.id = t.project_id
    where p2.profile_id = (select id from public.profiles order by created_at desc limit 1)
      and t.status <> 'done'
  ) as open_tasks,
  (
    select count(*)::int
    from public.tasks t
    join public.projects p2 on p2.id = t.project_id
    where p2.profile_id = (select id from public.profiles order by created_at desc limit 1)
      and t.status = 'blocked'
  ) as blocked_tasks,
  case
    when count(*) = 0 then 0
    else round(avg(p.progress))::int
  end as avg_progress_pct,
  (
    select count(*)::int
    from public.milestones m
    join public.projects p3 on p3.id = m.project_id
    where p3.profile_id = (select id from public.profiles order by created_at desc limit 1)
      and m.status = 'upcoming'
  ) as upcoming_milestones
from scoped_projects p;

select
  p.id,
  p.name,
  p.progress,
  case
    when p.status in ('completed', 'hold') then p.status::text
    when coalesce(nullif(trim(p.delivery_date), ''), nullif(trim(p.end_date), '')) is not null
      and (coalesce(nullif(trim(p.delivery_date), ''), p.end_date))::date < current_date
      and p.status not in ('completed', 'hold')
      then 'overdue'
    when p.status = 'overdue' then 'overdue'
    else coalesce(nullif(trim(p.status), ''), 'active')
  end as display_status
from public.projects p
where p.profile_id = (select id from public.profiles order by created_at desc limit 1)
order by p.updated_at desc
limit 4;

select
  t.id,
  t.title,
  t.status,
  t.due_date,
  p.name as project_name
from public.tasks t
join public.projects p on p.id = t.project_id
where p.profile_id = (select id from public.profiles order by created_at desc limit 1)
  and t.status <> 'done'
order by nullif(trim(t.due_date), '')::date nulls last, t.updated_at desc
limit 6;
