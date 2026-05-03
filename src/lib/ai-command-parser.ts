/**
 * Layer 2 — OpenAI command extraction (intent + structured fields). Output is JSON validated with Zod;
 * it is never shown in the chat UI. User-facing copy is produced by `ai-chat-service.ts` (Layer 1) using a
 * separate conversational completion.
 *
 * SECURITY: `VITE_OPENAI_API_KEY` is bundled into the client — anyone can extract it from the built
 * assets. Use only for local demos; for production, call OpenAI from your backend and keep the key server-side.
 */
import type { AiCommandExtraction } from "@/lib/chat-action-schema";
import { aiCommandExtractionSchema } from "@/lib/chat-action-schema";

export { mergePendingAction, mergePendingAction as mergeExtractions } from "@/lib/merge-pending-action";

export const OPENAI_EXTRACTION_SYSTEM_PROMPT = `You are an AI command extraction engine for a project management app. Extract only structured JSON. Do not answer conversationally. Do not invent missing values. Use null for unknown values. Convert relative dates only when clear; otherwise use null. Return only valid JSON.

When the user message includes a "Previous structured extraction for this thread" block, the user is often answering those missing fields only. In that case:
- Keep the same "intent" as in that block unless they clearly start a different command.
- Never switch intent to add_cost, add_advance_payment, or assign_employee just because they sent a number or a date — merge values into the pending intent (e.g. create_project: fill deadline, total_cost, dates). Same for add_team_member / generate_gantt / overview / upload threads.
- If the pending intent needs **target_project** and the user sends a **short reply** that is only a name, put that text in **target_project** (not project_name).

JSON shape (all keys required):
{
  "intent": "create_project" | "add_milestone" | "add_task" | "add_cost" | "add_advance_payment" | "assign_employee" | "unassign_employee" | "add_team_member" | "generate_gantt" | "get_project_overview" | "upload_attachment" | "unknown",
  "project_name": string | null,
  "client_name": string | null,
  "description": string | null,
  "start_date": string | null,
  "deadline": string | null,
  "total_cost": number | null,
  "advance_payment": number | null,
  "milestones": [ { "title": string | null, "due_date": string | null, "description": string | null } ],
  "task_items": [ { "title": string | null, "due_date": string | null, "priority": string | null } ],
  "employees": string[],
  "target_project": string | null,
  "employee_email": string | null,
  "employee_phone": string | null,
  "employee_phone_secondary": string | null,
  "employee_role": string | null,
  "employee_department": string | null,
  "employee_monthly_salary": number | null,
  "employee_address": string | null,
  "confidence": number
}

Intent rules (read carefully):
- create_project: user wants a new project / engagement. Put the **human/company name** the project is for in project_name when they say "project X for …" and X is a name. **client_name** is the paying client / company name — NOT the type of work. Phrases like "for web development", "about a website", "for a mobile app" describe the work: put them in **description** and leave **client_name** null unless they clearly name a client company or person as client.
- create_project (one line): if the user lists **two calendar dates and a budget number** separated by commas or "and" (e.g. "May 16 2027, June 16 2027, 250000"), map **first date → start_date**, **second → deadline**, **the budget number → total_cost** (use ISO YYYY-MM-DD for dates).
- When the previous extraction block is pending create_project and the user sends only a confirmation ("yes", "ok", "create it", "go ahead"), return **intent create_project** and **repeat all non-null fields from that block unchanged** (do not null them out).
- add_milestone: add milestone(s) to an existing project (use target_project + milestones[]; do NOT use add_task).
- add_task: user wants **tasks** / to-dos / work items (e.g. "create task Web UI to Ranuka Jayesh", "add tasks A and B to Project X"). Use **target_project** for the existing project name and **task_items** with one object per task title. NOT the same as milestones.
- add_cost: set or change total contract / quoted price (total_cost) for an existing project.
- add_advance_payment: user records money already received as an advance, down payment, deposit, or prepayment for a project. Phrases like "add advance", "advance payment", "pay 50000 advance", "deposit 50000", "prepayment" are ALWAYS add_advance_payment, NEVER assign_employee — even if digits appear near a person-like word.
- assign_employee: ONLY when the user clearly assigns named people to a project (e.g. "assign Kasun to Project X", "put Nimal on the CRM project"). If the message is mainly about money/advance/deposit, it is NOT assign_employee.
- unassign_employee: user removes / unassigns / takes someone **off** a project (e.g. "remove Ashen from Ogo Web", "unassign Kasun from CRM"). Use **target_project** + **employees** with the person name(s). NOT the same as deleting an employee from the company.
- add_team_member: user wants to **hire / add a new person to the team** (not assign an existing employee). Put the person's **full name** in **employees** as a single-element array (e.g. ["Ashen Perera"]) or a short phrase in **description** if needed. Also fill when known: **employee_role** (job title), **employee_email**, **employee_phone** (primary mobile), optional **employee_phone_secondary**, **employee_department**, **employee_monthly_salary** (number), **employee_address**. All of employee_role, employee_email, and employee_phone are required before the hire can be saved.
- generate_gantt: user asks for a Gantt chart, timeline, or schedule **for an existing project** — set **target_project** only.
- get_project_overview: user asks for a summary, status, or overview of **one existing project** — set **target_project** only.
- upload_attachment: user wants to attach/upload a file to a project — set **target_project**; file may be described in text only (still set intent if clear).
- unknown: general questions, summaries, or anything that is not one of the structured commands above.

Use ISO dates YYYY-MM-DD when you can resolve a calendar date from the user text; otherwise null.`;

export function hasOpenAiApiKey(): boolean {
  return Boolean(import.meta.env.VITE_OPENAI_API_KEY?.trim());
}

export function getOpenAiApiKey(): string {
  return import.meta.env.VITE_OPENAI_API_KEY?.trim() ?? "";
}

export type ParseCommandContext = {
  todayIsoDate: string;
  projectNames: string[];
  employeeNames: string[];
  pendingExtraction: AiCommandExtraction | null;
  /** Last assistant message in this thread — helps resolve bare "yes" / confirmations against proposed dates. */
  lastAssistantMessage?: string | null;
};

export type ParseCommandErrorCode =
  | "missing_api_key"
  | "http_error"
  | "invalid_json"
  | "schema_error"
  | "empty_response";

export class ParseCommandError extends Error {
  constructor(
    public code: ParseCommandErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "ParseCommandError";
  }
}

function stripJsonFence(raw: string): string {
  const t = raw.trim();
  const fence = /^```(?:json)?\s*([\s\S]*?)\s*```$/im.exec(t);
  if (fence) return fence[1].trim();
  return t;
}

function buildUserContent(userMessage: string, ctx: ParseCommandContext): string {
  const lastAsst = ctx.lastAssistantMessage?.trim();
  const lines = [
    `Today's date (ISO): ${ctx.todayIsoDate}`,
    `Known project names: ${ctx.projectNames.length ? ctx.projectNames.join("; ") : "(none listed)"}`,
    `Known employee names: ${ctx.employeeNames.length ? ctx.employeeNames.join("; ") : "(none listed)"}`,
    "",
    lastAsst ? `Last assistant message in this thread (use to resolve confirmations like "yes"):\n${lastAsst}\n` : "",
    ctx.pendingExtraction
      ? `Previous structured extraction for this thread (merge new info; keep prior values unless the user overrides):\n${JSON.stringify(ctx.pendingExtraction)}\n`
      : "",
    "User message:",
    userMessage,
  ];
  return lines.filter((x) => x !== "").join("\n");
}

/** Intent extraction happens here (OpenAI); validate with Zod in app code before acting. */
export async function extractCommandWithOpenAI(
  userMessage: string,
  ctx: ParseCommandContext,
): Promise<AiCommandExtraction> {
  const apiKey = getOpenAiApiKey();
  if (!apiKey) {
    throw new ParseCommandError("missing_api_key", "VITE_OPENAI_API_KEY is not set.");
  }

  if (import.meta.env.DEV) {
    // eslint-disable-next-line no-console
    console.log("[OpenAI extraction] calling OpenAI chat.completions (temperature=0)…");
  }

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: OPENAI_EXTRACTION_SYSTEM_PROMPT },
        { role: "user", content: buildUserContent(userMessage, ctx) },
      ],
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new ParseCommandError("http_error", `OpenAI request failed (${res.status}): ${text || res.statusText}`);
  }

  const body = (await res.json()) as {
    choices?: { message?: { content?: string } }[];
  };
  const raw = body.choices?.[0]?.message?.content;
  if (raw == null || String(raw).trim() === "") {
    throw new ParseCommandError("empty_response", "OpenAI returned an empty message.");
  }

  if (import.meta.env.DEV) {
    // eslint-disable-next-line no-console
    console.log("[OpenAI extraction] API response received (temperature=0)");
    // eslint-disable-next-line no-console
    console.log("[OpenAI extraction] raw content:", raw);
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(stripJsonFence(String(raw)));
  } catch {
    if (import.meta.env.DEV) {
      // eslint-disable-next-line no-console
      console.log("[OpenAI extraction] JSON parse failed");
    }
    throw new ParseCommandError("invalid_json", "OpenAI returned non-JSON output.");
  }

  if (import.meta.env.DEV) {
    // eslint-disable-next-line no-console
    console.log("[OpenAI extraction] parsed JSON (pre-Zod):", parsed);
  }

  const zod = aiCommandExtractionSchema.safeParse(parsed);
  if (!zod.success) {
    if (import.meta.env.DEV) {
      // eslint-disable-next-line no-console
      console.log("[OpenAI extraction] Zod validation failed:", zod.error.flatten());
    }
    const detail = zod.error.issues.map((e) => `${e.path.join(".") || "root"}: ${e.message}`).join("; ");
    throw new ParseCommandError(
      "schema_error",
      `The model returned JSON we could not parse (${detail}). Try rephrasing, or ask one thing at a time.`,
    );
  }

  if (import.meta.env.DEV) {
    // eslint-disable-next-line no-console
    console.log("[OpenAI extraction] Zod validation: OK");
  }

  return zod.data;
}
