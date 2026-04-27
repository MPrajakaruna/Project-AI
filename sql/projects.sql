-- public.projects — matches create-project wizard (Projects.tsx) and insertProjectRecord (src/lib/projects-db.ts).
-- Requires public.profiles from profiles.sql. Run in Supabase SQL Editor after profiles exists.

create table if not exists public.projects (
  id text primary key,
  name text not null,
  description text not null default '',
  status text not null check (status in ('active', 'overdue', 'completed', 'hold')),
  progress double precision not null default 0,
  start_date text not null,
  end_date text not null,
  customer_name text,
  customer_mobile text,
  delivery_date text,
  project_price numeric,
  advance_payment_amount numeric,
  -- JSON: { name, mimeType, size, dataUrl } — advance slip / evidence
  advance_payment_evidence jsonb,
  -- JSON: optional proposal attachment
  proposal_document jsonb,
  -- JSON: DigitalReceipt (issuer, snapshot, balance due, optional issuerLogoUrl, …)
  digital_receipt jsonb,
  hold_reason text,
  hold_at text,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  member_ids uuid[] not null default '{}',
  created_at timestamptz not null,
  updated_at timestamptz not null
);

comment on table public.projects is 'Projects created from the app wizard; id is human-readable ref e.g. PJ0007.';
comment on column public.projects.advance_payment_evidence is 'Payment slip from wizard step Payment.';
comment on column public.projects.proposal_document is 'Optional proposal upload from wizard.';
comment on column public.projects.digital_receipt is 'Optional receipt payload when user opts in on final step.';

create index if not exists projects_owner_id_idx on public.projects (owner_id);
create index if not exists projects_profile_id_idx on public.projects (profile_id);
create index if not exists projects_status_idx on public.projects (status);

alter table public.projects disable row level security;

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.projects to anon, authenticated;
