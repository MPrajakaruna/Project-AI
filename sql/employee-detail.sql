-- Employee detail page (src/pages/app/EmployeeDetail.tsx)
-- App loads (db mode): one employee (by id or EMP ref), all projects for the profile, all employee-expense payments for the profile (then filters client-side to this employee).
-- Work tab: assigned projects = projects whose id is in public.employees.assigned_project_ids; task stats = tasks.assignee_id = employee.id (still local store in app unless you extend it).
-- Payments tab: salary rows = public.payments where type = expense and employee_id = this employee.
--
-- Replace YOUR_EMPLOYEE_ID and YOUR_EMP_REF below. Requires public.profiles, public.employees, public.projects, public.payments, public.tasks (see employees.sql, projects.sql, employee-payments.sql, tasks.sql).

-- One employee by primary key (same idea as fetchEmployeeByIdOrRef by id)
select e.*
from public.employees e
where e.profile_id = (select id from public.profiles order by created_at desc limit 1)
  and e.id = 'YOUR_EMPLOYEE_ID';

-- One employee by human-readable reference
select e.*
from public.employees e
where e.profile_id = (select id from public.profiles order by created_at desc limit 1)
  and e.employee_reference_id = 'YOUR_EMP_REF';

-- All projects for the signed-in workspace (fetchProjectsByProfileId)
select p.*
from public.projects p
where p.profile_id = (select id from public.profiles order by created_at desc limit 1)
order by p.name asc;

-- Projects assigned to this employee (id appears in employees.assigned_project_ids)
select p.*
from public.employees e
join public.projects p
  on p.id = any (e.assigned_project_ids)
 and p.profile_id = e.profile_id
where e.profile_id = (select id from public.profiles order by created_at desc limit 1)
  and e.id = 'YOUR_EMPLOYEE_ID'
order by p.name asc;

-- Salary / payroll expenses for this employee only (merged “payment history” source, one employee)
select
  pay.id,
  pay.payment_reference_id,
  pay.project_id,
  pay.title,
  pay.description,
  pay.amount,
  pay.type,
  pay.status,
  pay.date,
  pay.employee_id,
  pay.evidence is not null as has_evidence,
  pay.created_at
from public.payments pay
inner join public.employees e
  on e.id = pay.employee_id
 and e.profile_id = (select id from public.profiles order by created_at desc limit 1)
where pay.type = 'expense'
  and pay.employee_id = 'YOUR_EMPLOYEE_ID'
order by pay.date desc;

-- Paid payroll rows missing evidence (matches “missing slip” warnings when status = paid and evidence is null)
select count(*)::int as paid_missing_evidence
from public.payments pay
inner join public.employees e
  on e.id = pay.employee_id
 and e.profile_id = (select id from public.profiles order by created_at desc limit 1)
where pay.employee_id = 'YOUR_EMPLOYEE_ID'
  and pay.type = 'expense'
  and pay.status = 'paid'
  and pay.evidence is null;

-- Task counts by status for this assignee (workspace-scoped via projects.profile_id)
select
  count(*) filter (where t.status = 'done')::int as done,
  count(*) filter (where t.status = 'in-progress')::int as in_progress,
  count(*) filter (where t.status = 'blocked')::int as blocked,
  count(*) filter (where t.status = 'todo')::int as todo
from public.tasks t
join public.projects p on p.id = t.project_id
where p.profile_id = (select id from public.profiles order by created_at desc limit 1)
  and t.assignee_id = 'YOUR_EMPLOYEE_ID';

-- Open tasks for this assignee (optional list for a future DB-backed work tab)
select
  t.id,
  t.title,
  t.status,
  t.due_date,
  t.project_id,
  p.name as project_name
from public.tasks t
join public.projects p on p.id = t.project_id
where p.profile_id = (select id from public.profiles order by created_at desc limit 1)
  and t.assignee_id = 'YOUR_EMPLOYEE_ID'
  and t.status <> 'done'
order by t.due_date desc nulls last, t.title asc;
