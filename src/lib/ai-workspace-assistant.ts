/**
 * Conversational answers using OpenAI — uses only workspace CONTEXT text (no direct DB writes).
 * For production, proxy through your backend; API key in Vite is exposed to clients.
 */
import { getOpenAiApiKey } from "@/lib/ai-command-parser";

const WORKSPACE_ASSISTANT_SYSTEM = `You are ProjectAI, an assistant inside a project management workspace.

Rules:
- Answer ONLY using the WORKSPACE DATA block provided by the user. If something is not listed there, say you do not have that information in the workspace.
- Never invent project names, clients, amounts, dates, or employees.
- Be concise and practical: use short paragraphs or bullet lists.
- If the user asks for "details" about a project, summarize matching project(s) from the data (name, client, status, progress, pricing, dates, description snippet).
- If the user asks for overall progress or a dashboard-style summary, summarize all listed projects (status, progress %).
- If no project in the list clearly matches the user's wording, try the closest name (ignore extra spaces or curly quotes) before saying nothing matched.
- Do not output JSON. Plain text only (markdown bullets allowed).`;

export class WorkspaceAssistantError extends Error {
  constructor(
    public code: "missing_api_key" | "http_error" | "empty_response",
    message: string,
  ) {
    super(message);
    this.name = "WorkspaceAssistantError";
  }
}

export async function answerWorkspaceAssistant(userMessage: string, workspaceContext: string): Promise<string> {
  const apiKey = getOpenAiApiKey();
  if (!apiKey) {
    throw new WorkspaceAssistantError("missing_api_key", "VITE_OPENAI_API_KEY is not set.");
  }

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      temperature: 0.35,
      max_tokens: 900,
      messages: [
        { role: "system", content: WORKSPACE_ASSISTANT_SYSTEM },
        {
          role: "user",
          content: `WORKSPACE DATA:\n${workspaceContext}\n\n---\nUSER MESSAGE:\n${userMessage}`,
        },
      ],
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new WorkspaceAssistantError("http_error", `OpenAI request failed (${res.status}): ${text || res.statusText}`);
  }

  const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const raw = body.choices?.[0]?.message?.content;
  if (raw == null || !String(raw).trim()) {
    throw new WorkspaceAssistantError("empty_response", "OpenAI returned an empty reply.");
  }

  return String(raw).trim();
}
