-- Run once if you already applied an older profiles.sql that used logo_data_url.
alter table public.profiles rename column logo_data_url to logo_url;
