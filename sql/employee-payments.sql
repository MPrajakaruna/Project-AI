-- Employee Payments page (src/pages/app/EmployeePayments.tsx)
-- UI filters: payments where type = expense AND employee_id IS NOT NULL;
-- sorts by date descending; “missing evidence” = status paid AND evidence IS NULL.

-- Optional schema — run once if you persist ledger payments to Postgres (not wired in app yet).
create table if not exists public.payments (
  id text primary key,
  -- Human-readable MP####; app assigns via createPaymentReferenceId / insertPaymentInDb (src/lib/reference-ids.ts, project-detail-db.ts).
  payment_reference_id text unique,
  project_id text not null references public.projects (id) on delete cascade,
  title text not null,
  description text,
  amount numeric not null,
  type text not null check (type in ('income', 'expense', 'invoice', 'refund')),
  status text not null check (status in ('pending', 'paid', 'overdue', 'cancelled')),
  date text not null,
  employee_id text references public.employees (id) on delete set null,
  evidence jsonb,
  created_at timestamptz not null default now()
);

create index if not exists payments_employee_id_idx on public.payments (employee_id);
create index if not exists payments_type_idx on public.payments (type);
create index if not exists payments_date_idx on public.payments (date);
create index if not exists payments_project_id_idx on public.payments (project_id);

alter table public.payments disable row level security;

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.payments to anon, authenticated;

-- Main list: same rows the page shows (expense + linked to an employee) for the current workspace.
with workspace as (
  select id as profile_id
  from public.profiles
  order by created_at desc
  limit 1
)
select
  p.id,
  p.payment_reference_id,
  p.date,
  p.amount,
  p.status,
  p.title,
  p.description,
  p.employee_id,
  p.evidence is not null as has_evidence,
  e.name as employee_name,
  e.employee_reference_id
from public.payments p
inner join public.employees e
  on e.id = p.employee_id
cross join workspace w
where e.profile_id = w.profile_id
  and p.type = 'expense'
  and p.employee_id is not null
order by p.date desc
limit 200;

-- “X paid payments missing evidence” banner
with workspace as (
  select id as profile_id
  from public.profiles
  order by created_at desc
  limit 1
)
select count(*)::int as missing_evidence_paid
from public.payments p
inner join public.employees e
  on e.id = p.employee_id
cross join workspace w
where e.profile_id = w.profile_id
  and p.type = 'expense'
  and p.employee_id is not null
  and p.status = 'paid'
  and p.evidence is null;

-- Employees for this page (same as fetchEmployeesByProfileId in app)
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
order by e.name;
