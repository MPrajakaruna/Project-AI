-- Monthly pending salary payments (amount from public.employees.salary)
-- Requires: public.employees, public.projects, public.payments (see employees.sql, projects.sql, employee-payments.sql).
--
-- PostgreSQL has no built-in “every month” row trigger — use either:
--   A) pg_cron (Supabase: Database → Extensions → pg_cron; available on supported plans), or
--   B) Supabase Edge Function + Scheduled invocation, or
--   C) Run this function manually / from your backend on the 1st.
--
-- Behavior:
--   • One pending expense per employee per calendar month (deduped via description tag Month: YYYY-MM, matching the app).
--   • amount = employees.salary (skips if null or <= 0).
--   • project_id = first assigned_project_ids[] entry, else first project for that employee’s profile_id.
--   • Skips employees with no resolvable project (payments.project_id is NOT NULL).

-- Sequence for auto-generated MP#### refs from this job only (avoids clashing with app logic if you keep it separate).
create sequence if not exists public.payments_scheduled_mp_seq;

-- Optional: align sequence with existing MP numbers (run once after deploy).
-- select setval(
--   'public.payments_scheduled_mp_seq',
--   coalesce(
--     (
--       select max(regexp_replace(lower(payment_reference_id), '^mp', '')::int)
--       from public.payments
--       where payment_reference_id ~* '^mp[0-9]+$'
--     ),
--     0
--   )
-- );

create or replace function public.run_monthly_pending_salary_payments(p_month date default null)
returns table(inserted_count int, skipped_count int)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_month_start date := coalesce(p_month, (date_trunc('month', timezone('utc', now())))::date);
  v_month_tag text := to_char(v_month, 'YYYY-MM');
  v_month_label text := 'Month: ' || v_month_tag;
  v_date_text text := to_char(v_month, 'YYYY-MM') || '-01';
  e record;
  v_project_id text;
  v_mp text;
  n_ins int := 0;
  n_skip int := 0;
begin
  for e in
    select *
    from public.employees
    where profile_id is not null
      and salary is not null
      and salary > 0
  loop
    v_project_id := coalesce(
      nullif(trim(e.assigned_project_ids[1]), ''),
      (
        select p.id
        from public.projects p
        where p.profile_id = e.profile_id
        order by p.created_at asc nulls last
        limit 1
      )
    );

    if v_project_id is null then
      n_skip := n_skip + 1;
      continue;
    end if;

    if exists (
      select 1
      from public.payments pay
      where pay.employee_id = e.id
        and pay.type = 'expense'
        and pay.description is not null
        and pay.description like '%' || v_month_label || '%'
    ) then
      n_skip := n_skip + 1;
      continue;
    end if;

    v_mp := 'MP' || lpad((nextval('public.payments_scheduled_mp_seq'))::text, 4, '0');

    insert into public.payments (
      id,
      payment_reference_id,
      project_id,
      title,
      description,
      amount,
      type,
      status,
      date,
      employee_id,
      evidence,
      created_at
    )
    values (
      gen_random_uuid()::text,
      v_mp,
      v_project_id,
      'Salary — ' || e.name,
      'Scheduled monthly salary. ' || v_month_label,
      e.salary,
      'expense',
      'pending',
      v_date_text,
      e.id,
      null,
      timezone('utc', now())
    );

    n_ins := n_ins + 1;
  end loop;

  inserted_count := n_ins;
  skipped_count := n_skip;
  return next;
end;
$$;

comment on function public.run_monthly_pending_salary_payments(date) is
  'Inserts one pending expense payroll row per employee for p_month (default: current UTC month). Idempotent per employee/month via description Month: YYYY-MM.';

-- SECURITY DEFINER: do not leave callable by anon/authenticated.
revoke all on function public.run_monthly_pending_salary_payments(date) from public;
grant execute on function public.run_monthly_pending_salary_payments(date) to postgres;
grant execute on function public.run_monthly_pending_salary_payments(date) to service_role;

-- Manual test (current month in UTC):
-- select * from public.run_monthly_pending_salary_payments();
--
-- Specific month (e.g. March 2026):
-- select * from public.run_monthly_pending_salary_payments('2026-03-01'::date);

-- ─── pg_cron (enable extension first): run at 00:15 UTC on the 1st of each month ───
-- select cron.schedule(
--   'monthly-pending-salary',
--   '15 0 1 * *',
--   $$ select public.run_monthly_pending_salary_payments(); $$
-- );
--
-- List jobs:  select * from cron.job;
-- Unschedule: select cron.unschedule('monthly-pending-salary');
