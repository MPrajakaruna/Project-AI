-- Run this in Supabase SQL Editor (single-table profile, no RLS — use only with trusted clients or lock down via API later).

create table if not exists public.profiles (
  id uuid primary key default gen_random_uuid(),
  full_name text not null,
  email text not null unique,
  password_hash text not null,
  organisation_name text not null,
  year_established integer not null,
  contact_number text not null,
  whatsapp_number text not null,
  address text not null,
  logo_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles disable row level security;

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.profiles to anon, authenticated;
