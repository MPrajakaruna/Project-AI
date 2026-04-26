-- Fetch employees for the current (your) workspace in Supabase
--
-- In this app, `user.id` in the client = `public.profiles.id`. All team members you add
-- are rows in `public.employees` with `profile_id` = that same id.
--
-- Replace YOUR_PROFILE_ID with: Auth user id from Supabase Auth, or your row id in public.profiles.

-- 1) All employees in your workspace (this is what the app uses for the Team list)
select *
from public.employees
where profile_id = 'YOUR_PROFILE_ID'::uuid
order by name asc;

-- 2) Same, using the most recently created profile (handy in SQL Editor for a single-tenant test)
select e.*
from public.employees e
where e.profile_id = (select id from public.profiles order by created_at desc limit 1)
order by e.name asc;

-- 3) "My" employee row — only if you created an employee with the same email as your profile
--    (There is no separate "current_employee_id" column; this is a common way to link "me" to a row.)
select e.*
from public.employees e
inner join public.profiles p
  on p.id = e.profile_id
 and lower(trim(p.email)) = lower(trim(e.email))
where e.profile_id = 'YOUR_PROFILE_ID'::uuid
limit 1;
