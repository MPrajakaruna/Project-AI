-- ChatGPT-style threads: many conversations per workspace user (profile).
-- Run in Supabase SQL Editor after public.profiles exists. Matches src/lib/chat-conversations-db.ts
--
-- If you see "column conversation_id does not exist", an older or partial `chat_messages` table
-- likely already existed. The drops below remove only these two chat tables (then recreate them).

drop table if exists public.chat_messages cascade;
drop table if exists public.chat_conversations cascade;

create table public.chat_conversations (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles (id) on delete cascade,
  title text not null default 'New chat',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists chat_conversations_profile_id_idx on public.chat_conversations (profile_id);
create index if not exists chat_conversations_updated_at_idx on public.chat_conversations (updated_at desc);

create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.chat_conversations (id) on delete cascade,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null default '',
  actions jsonb,
  created_at timestamptz not null default now()
);

create index if not exists chat_messages_conversation_created_idx on public.chat_messages (conversation_id, created_at);

comment on table public.chat_conversations is 'Home / AI chat threads (one row per sidebar conversation).';
comment on table public.chat_messages is 'Messages for a chat_conversations row; actions mirrors ChatAction[].';

alter table public.chat_conversations disable row level security;
alter table public.chat_messages disable row level security;

grant usage on schema public to anon, authenticated;
grant select, insert, update, delete on table public.chat_conversations to anon, authenticated;
grant select, insert, update, delete on table public.chat_messages to anon, authenticated;
