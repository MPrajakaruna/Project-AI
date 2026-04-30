-- Optional: add tool execution metadata for AI chat messages (run after chat-conversations.sql).
-- Allows UI badges and audit of which tool ran for each assistant reply.

alter table if exists public.chat_messages
  add column if not exists tool_trace jsonb;

comment on column public.chat_messages.tool_trace is 'AI tool name + success/failure envelope for grounded replies.';
