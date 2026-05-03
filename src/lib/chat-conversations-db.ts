import type { ChatAction, ChatMessage, ChatToolTrace } from "@/types";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

/** PostgREST: missing tables or schema cache before migrations were applied. */
function annotateMissingChatTables(raw: string): string {
  if (/chat_conversations|chat_messages|schema cache|PGRST205|Could not find the table/i.test(raw)) {
    return `${raw} Create the tables: Supabase → SQL Editor → run sql/chat-conversations.sql from this repo, then try again.`;
  }
  return raw;
}

export type DbChatConversationSummary = {
  id: string;
  title: string;
  updatedAt: string;
  lastPreview: string;
  lastMessageAt: string;
  messageCount: number;
};

function mapMessageRow(row: Record<string, unknown>): ChatMessage {
  return {
    id: String(row.id),
    projectId: String(row.conversation_id),
    role: row.role as ChatMessage["role"],
    content: String(row.content ?? ""),
    actions: (row.actions as ChatAction[] | null) ?? undefined,
    toolTrace: (row.tool_trace as ChatToolTrace | null | undefined) ?? undefined,
    createdAt: row.created_at != null ? String(row.created_at) : new Date().toISOString(),
  };
}

export async function listChatConversations(profileId: string): Promise<DbChatConversationSummary[]> {
  if (!isSupabaseConfigured) return [];

  const { data: convos, error: ce } = await supabase
    .from("chat_conversations")
    .select("id, title, updated_at, created_at")
    .eq("profile_id", profileId)
    .order("updated_at", { ascending: false });

  if (ce) {
    console.error(ce);
    return [];
  }

  const rows = convos ?? [];
  const out: DbChatConversationSummary[] = [];

  for (const c of rows) {
    const r = c as Record<string, unknown>;
    const id = String(r.id);
    const { data: lastRows } = await supabase
      .from("chat_messages")
      .select("content, created_at")
      .eq("conversation_id", id)
      .order("created_at", { ascending: false })
      .limit(1);

    const last = lastRows?.[0] as Record<string, unknown> | undefined;
    const { count } = await supabase
      .from("chat_messages")
      .select("id", { count: "exact", head: true })
      .eq("conversation_id", id);

    const lastAt = last?.created_at != null ? String(last.created_at) : String(r.updated_at ?? r.created_at);
    const preview =
      last?.content != null
        ? String(last.content).replace(/\s+/g, " ").trim().slice(0, 200)
        : (String(r.title ?? "").trim() || "No messages yet");

    out.push({
      id,
      title: String(r.title ?? "New chat"),
      updatedAt: String(r.updated_at ?? r.created_at),
      lastPreview: preview,
      lastMessageAt: lastAt,
      messageCount: count ?? 0,
    });
  }

  return out;
}

export async function createChatConversation(profileId: string, title: string): Promise<{ ok: true; id: string } | { ok: false; message: string }> {
  if (!isSupabaseConfigured) return { ok: false, message: "Supabase is not configured." };

  const { data, error } = await supabase
    .from("chat_conversations")
    .insert({ profile_id: profileId, title: title.trim() || "New chat" })
    .select("id")
    .single();

  if (error) return { ok: false, message: annotateMissingChatTables(error.message) };
  return { ok: true, id: String((data as { id: string }).id) };
}

export async function updateChatConversationTitle(
  conversationId: string,
  title: string,
): Promise<{ ok: boolean; message?: string }> {
  if (!isSupabaseConfigured) return { ok: false, message: "Supabase is not configured." };

  const { error } = await supabase
    .from("chat_conversations")
    .update({ title: title.trim(), updated_at: new Date().toISOString() })
    .eq("id", conversationId);

  if (error) return { ok: false, message: annotateMissingChatTables(error.message) };
  return { ok: true };
}

export async function touchChatConversation(conversationId: string): Promise<void> {
  if (!isSupabaseConfigured) return;
  await supabase.from("chat_conversations").update({ updated_at: new Date().toISOString() }).eq("id", conversationId);
}

export async function deleteChatConversation(conversationId: string): Promise<{ ok: boolean; message?: string }> {
  if (!isSupabaseConfigured) return { ok: false, message: "Supabase is not configured." };

  const { error } = await supabase.from("chat_conversations").delete().eq("id", conversationId);
  if (error) return { ok: false, message: annotateMissingChatTables(error.message) };
  return { ok: true };
}

export async function listChatMessages(conversationId: string): Promise<ChatMessage[]> {
  if (!isSupabaseConfigured) return [];

  const { data, error } = await supabase
    .from("chat_messages")
    .select("id, conversation_id, role, content, actions, tool_trace, created_at")
    .eq("conversation_id", conversationId)
    .order("created_at", { ascending: true });

  if (error) {
    console.error(error);
    return [];
  }

  return (data ?? []).map((row) => mapMessageRow(row as Record<string, unknown>));
}

export async function insertChatMessage(args: {
  conversationId: string;
  role: ChatMessage["role"];
  content: string;
  actions?: ChatAction[];
  toolTrace?: ChatToolTrace | null;
  id?: string;
}): Promise<{ ok: true; id: string } | { ok: false; message: string }> {
  if (!isSupabaseConfigured) return { ok: false, message: "Supabase is not configured." };

  const row: Record<string, unknown> = {
    conversation_id: args.conversationId,
    role: args.role,
    content: args.content,
    actions: args.actions ?? null,
    created_at: new Date().toISOString(),
  };
  if (args.toolTrace != null) {
    row.tool_trace = args.toolTrace;
  }
  if (args.id) row.id = args.id;

  const { data, error } = await supabase.from("chat_messages").insert(row).select("id").single();
  if (error) return { ok: false, message: annotateMissingChatTables(error.message) };
  await touchChatConversation(args.conversationId);
  return { ok: true, id: String((data as { id: string }).id) };
}

export async function updateChatMessageActions(
  conversationId: string,
  messageId: string,
  actions: ChatAction[] | undefined,
): Promise<{ ok: boolean; message?: string }> {
  if (!isSupabaseConfigured) return { ok: false, message: "Supabase is not configured." };

  const { error } = await supabase
    .from("chat_messages")
    .update({ actions: actions ?? null })
    .eq("id", messageId)
    .eq("conversation_id", conversationId);

  if (error) return { ok: false, message: annotateMissingChatTables(error.message) };
  await touchChatConversation(conversationId);
  return { ok: true };
}
