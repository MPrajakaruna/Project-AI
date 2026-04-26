with workspace as (
  select id as profile_id
  from public.profiles
  order by created_at desc
  limit 1
)

select
  e.id,
  e.employee_reference_id,
  e.name,
  e.email,
  e.phone,
  e.phone_alt,
  e.address,
  e.role,
  e.department,
  e.status,
  e.salary,
  e.joined_at,
  e.assigned_project_ids,
  e.id_document,
  e.avatar_url,
  e.profile_id,
  e.created_at,
  e.updated_at,
  coalesce(cardinality(e.assigned_project_ids), 0) as assigned_project_count
from public.employees e
cross join workspace w
where e.profile_id = w.profile_id
order by e.name asc;

with workspace as (
  select id as profile_id
  from public.profiles
  order by created_at desc
  limit 1
)

select
  count(*)::int as total,
  count(*) filter (where e.status = 'active')::int as active,
  count(*) filter (where e.status = 'free')::int as free,
  count(*) filter (where e.status = 'hold')::int as hold
from public.employees e
cross join workspace w
where e.profile_id = w.profile_id;

with workspace as (
  select id as profile_id
  from public.profiles
  order by created_at desc
  limit 1
)

select distinct e.department
from public.employees e
cross join workspace w
where e.profile_id = w.profile_id
order by e.department;

with workspace as (
  select id as profile_id
  from public.profiles
  order by created_at desc
  limit 1
)

select e.*
from public.employees e
cross join workspace w
where e.profile_id = w.profile_id
  and e.id = 'YOUR_EMPLOYEE_ID';

with workspace as (
  select id as profile_id
  from public.profiles
  order by created_at desc
  limit 1
)

select e.*
from public.employees e
cross join workspace w
where e.profile_id = w.profile_id
  and e.employee_reference_id = 'YOUR_EMP_REF';
