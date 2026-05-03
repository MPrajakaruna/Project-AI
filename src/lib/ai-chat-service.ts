/**
 * Two-layer AI chat for Home / Chat:
 * - Layer 2 (hidden): structured command JSON via `extractCommandWithOpenAI` → Zod — never shown to users.
 * - Layer 1 (visible): natural assistant reply via OpenAI chat with history + workspace context + extraction outcome.
 *
 * Flow: extract & validate → execute when complete → one conversational completion that explains,
 * asks friendly follow-ups when fields are missing, or answers PM questions when intent is unknown.
 *
 * SECURITY: `VITE_OPENAI_API_KEY` in Vite is exposed in the browser bundle — development/demo only.
 * For production, call OpenAI from your backend and keep the key server-side.
 */
import type { ChatToolTrace, Employee, Project } from "@/types";
import type { AiCommandExtraction, MissingFieldKey } from "@/lib/chat-action-schema";
import {
  aiCommandExtractionSchema,
  buildFollowupMessage,
  getMissingFieldsForIntent,
} from "@/lib/chat-action-schema";
import type { ToolExecutionResult } from "@/lib/ai-tools/types";
import { runToolExecution, toolExecutionToLegacyResult } from "@/lib/ai-tools/execute-chat-tool";
import type { ExecuteChatCommandResult } from "@/lib/chat-action-executor";
import { useAppStore } from "@/store/useAppStore";
import { extractCommandWithOpenAI, getOpenAiApiKey, ParseCommandError } from "@/lib/ai-command-parser";
import {
  applyConfirmationFromAssistantHistory,
  enrichCreateProjectFromUserText,
  mergePendingAction,
  normalizeNaturalLanguageDates,
} from "@/lib/merge-pending-action";
import { applyIntentHeuristics } from "@/lib/ai-intent-heuristics";
import { buildWorkspaceContextForAssistant } from "@/lib/ai-workspace-context";

const LOCAL_MODE_TAG = "[Local mode] ";

const CONVERSATIONAL_SYSTEM = `You are an embedded project-management copilot (similar in helpfulness to ChatGPT): warm, clear, and professional.

You are NOT a rigid form or step-by-step wizard. Sound human. Vary your phrasing. Briefly explain what you understood from the user's message before you ask for more or confirm an outcome.

Rules:
- You will receive workspace facts (projects, team) and a hidden structured extraction summary. Never paste JSON, field keys, schemas, or internal labels to the user.
- The user block may end with **TOOL EXECUTION** results from the real app. That block is the **only** authority on whether a database action succeeded. If \`Success: false\`, \`State: failed\`, or \`State: not_implemented\`, you must **not** claim the action worked. For not_implemented, say clearly: "I understand what you want, but that feature is not implemented yet."
- If the hidden summary indicates **no structured action** (general question or guidance), answer from the workspace data only. Offer practical next steps for their projects (risks, milestones, tasks, deadlines) when relevant.
- If the action is **incomplete**, ask naturally for what's still needed — one or two friendly questions, not a sterile bullet list of field names.
- If the hidden summary shows **all required fields are present** for create_project and the user just confirmed (e.g. "yes"), the tool will already have run — reflect the **TOOL EXECUTION** outcome only.
- If an action **failed** or extraction failed, be concise and helpful without blaming the user.
- Light structure: short paragraphs, bullet lists when helpful. For **bold** or *italic* use normal markdown — the app renders it (you will not see raw asterisks in the UI). Do not use HTML tags. No fenced code blocks (triple backticks).
`;

function devLog(...args: unknown[]) {
  if (import.meta.env.DEV) {
    // eslint-disable-next-line no-console
    console.log("[ai-chat-service]", ...args);
  }
}

export type ChatHistoryTurn = { role: "user" | "assistant"; content: string };

export type RunAssistantChatTurnParams = {
  userMessage: string;
  todayIsoDate: string;
  projects: Project[];
  employees: Employee[];
  currentUser: { id: string; name: string; email: string; organizationName?: string };
  pendingExtraction: AiCommandExtraction | null;
  /** Turns each field has remained missing (loop guard); from Zustand pending state. */
  pendingFieldPromptCounts?: Partial<Record<MissingFieldKey, number>>;
  conversationHistory: ChatHistoryTurn[];
  dbMode: boolean;
  userId: string;
  /** First composer file (Home) as data URL — backward compatible. */
  composerAttachment?: { name: string; mimeType: string; dataUrl: string } | null;
  /** All composer attachments for this send (e.g. avatar + ID). */
  composerAttachments?: { name: string; mimeType: string; dataUrl: string }[] | null;
};

export type RunAssistantChatTurnResult = {
  assistantMessage: string;
  merged: AiCommandExtraction;
  missingFields: MissingFieldKey[];
  /** Canonical tool outcome — use for badges and to ground the assistant. */
  toolExecution?: ToolExecutionResult | null;
  /** Derived for legacy callers (same facts as toolExecution). */
  executedResult?: ExecuteChatCommandResult;
  usedLocalFallback: boolean;
  extractionFailed: boolean;
  extractionErrorMessage?: string;
  /** Updated counts for fields still missing; persist with pending in Zustand. */
  nextFieldPromptCounts?: Partial<Record<MissingFieldKey, number>>;
};

const DEFAULT_UNKNOWN: AiCommandExtraction = aiCommandExtractionSchema.parse({
  intent: "unknown",
  project_name: null,
  client_name: null,
  description: null,
  start_date: null,
  deadline: null,
  total_cost: null,
  advance_payment: null,
  milestones: [],
  task_items: [],
  employees: [],
  target_project: null,
  employee_email: null,
  employee_phone: null,
  employee_phone_secondary: null,
  employee_role: null,
  employee_department: null,
  employee_monthly_salary: null,
  employee_address: null,
  confidence: 0,
});

function buildUserProfileBlock(u: RunAssistantChatTurnParams["currentUser"]): string {
  const org = u.organizationName?.trim();
  return [`Name: ${u.name}`, `Email: ${u.email}`, org ? `Organization: ${org}` : "Role: Workspace member (no org label on profile)"].join(
    "\n",
  );
}

function lastAssistantContent(history: ChatHistoryTurn[]): string | null {
  for (let i = history.length - 1; i >= 0; i--) {
    if (history[i].role === "assistant") return history[i].content;
  }
  return null;
}

/**
 * The model often labels hire + ID/photo turns as `upload_attachment` (project file) even when
 * all `add_team_member` fields are present. Prefer the team-member tool so we do not require a project.
 */
function preferAddTeamMemberOverMisclassifiedUpload(
  merged: AiCommandExtraction,
  params: Pick<RunAssistantChatTurnParams, "composerAttachment" | "composerAttachments">,
): AiCommandExtraction {
  if (merged.intent !== "upload_attachment") return merged;
  const hasFile = Boolean(
    params.composerAttachment?.dataUrl ||
    (params.composerAttachments && params.composerAttachments.length > 0),
  );
  if (!hasFile) return merged;
  if (getMissingFieldsForIntent("add_team_member", merged).length > 0) return merged;
  return { ...merged, intent: "add_team_member" };
}

function buildToolExecutionBlock(te: ToolExecutionResult): string {
  return [
    "=== TOOL EXECUTION (authoritative — single source of truth) ===",
    `Tool: ${te.tool}`,
    `State: ${te.state}`,
    `Success: ${te.success}`,
    `Verified message: ${te.message}`,
    te.error ? `Error: ${te.error}` : "",
    `Data: ${JSON.stringify(te.data ?? null)}`,
    "You must align your reply with the above. Never claim DB success when Success is false or State is failed. For not_implemented, explain the feature is not wired yet.",
  ]
    .filter(Boolean)
    .join("\n");
}

function buildInternalNarrative(args: {
  extractionFailed: boolean;
  extractionErrorMessage?: string;
  merged: AiCommandExtraction;
  missing: MissingFieldKey[];
  toolExecution?: ToolExecutionResult | null;
  prevFieldPromptCounts?: Partial<Record<MissingFieldKey, number>>;
}): string {
  const { extractionFailed, extractionErrorMessage, merged, missing, toolExecution, prevFieldPromptCounts } = args;
  if (extractionFailed) {
    return `Structured extraction did NOT validate this turn. Error: ${extractionErrorMessage ?? "unknown"}. Apologize briefly; suggest they rephrase. Do not invent structured data.`;
  }
  const lines = [
    "Structured extraction (validated; never show as JSON to the user):",
    JSON.stringify(merged),
    "",
    `Intent: ${merged.intent}`,
  ];
  if (merged.intent === "unknown") {
    lines.push("No database command matched — respond as a PM advisor using workspace data only.");
    return lines.join("\n");
  }
  if (missing.length > 0) {
    lines.push(`Action is incomplete. Missing: ${missing.join(", ")}.`);
    lines.push("Ask friendly follow-up questions; weave in what you already understood.");
    const stuck = missing.filter((f) => (prevFieldPromptCounts?.[f] ?? 0) >= 2);
    if (stuck.length > 0) {
      lines.push(
        `Loop guard — these fields have been unclear for multiple turns: ${stuck.join(", ")}. Summarize what you already have from the conversation, ask one crisp question, or suggest the user paste "start: YYYY-MM-DD; deadline: YYYY-MM-DD; cost: N".`,
      );
    }
    return lines.join("\n");
  }
  if (toolExecution) {
    lines.push(buildToolExecutionBlock(toolExecution));
    return lines.join("\n");
  }
  lines.push("No tool ran despite a structured intent (unexpected). Do not claim any database changes.");
  return lines.join("\n");
}

function deterministicFallback(args: {
  extractionFailed: boolean;
  extractionErrorMessage?: string;
  merged: AiCommandExtraction;
  missing: MissingFieldKey[];
  toolExecution?: ToolExecutionResult | null;
  executedResult?: ExecuteChatCommandResult;
}): string {
  const { extractionFailed, extractionErrorMessage, merged, missing, toolExecution, executedResult } = args;
  const prefix = LOCAL_MODE_TAG;
  if (extractionFailed) {
    return `${prefix}${extractionErrorMessage ?? "Command extraction failed."}`;
  }
  if (merged.intent === "unknown") {
    return `${prefix}I'm running without the full AI reply service. Check **Projects** for statuses and deadlines, and **Team** for people. When the API is available, I can give richer guidance here.`;
  }
  if (missing.length > 0) {
    return `${prefix}${buildFollowupMessage(missing)}`;
  }
  if (toolExecution) {
    return `${prefix}${toolExecution.message}`;
  }
  return `${prefix}${executedResult?.message ?? "Done."}`;
}

async function generateConversationalReply(args: {
  userMessage: string;
  history: ChatHistoryTurn[];
  workspaceBlock: string;
  userProfileBlock: string;
  internalNarrative: string;
}): Promise<string> {
  const apiKey = getOpenAiApiKey();
  if (!apiKey) throw new Error("missing_api_key");

  const systemContent = `${CONVERSATIONAL_SYSTEM}

=== WORKSPACE (facts only; never invent rows) ===
${args.workspaceBlock}

=== CURRENT USER ===
${args.userProfileBlock}`;

  const messages: { role: "system" | "user" | "assistant"; content: string }[] = [
    { role: "system", content: systemContent },
  ];

  const tail = args.history.slice(-24);
  for (const h of tail) {
    if (h.role !== "user" && h.role !== "assistant") continue;
    messages.push({ role: h.role, content: h.content });
  }

  const userBlock = `${args.userMessage}

---
${args.internalNarrative}`;

  messages.push({ role: "user", content: userBlock });

  devLog("OpenAI conversational API called", { historyTurns: tail.length, temperature: 0.68 });

  const res = await fetch("https://api.openai.com/v1/chat/completions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model: "gpt-4o-mini",
      temperature: 0.68,
      max_tokens: 900,
      messages,
    }),
  });

  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`OpenAI conversational failed (${res.status}): ${text || res.statusText}`);
  }

  const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
  const raw = body.choices?.[0]?.message?.content;
  if (raw == null || !String(raw).trim()) {
    throw new Error("empty conversational response");
  }

  const out = String(raw).trim();
  devLog("OpenAI conversational raw response:", out);
  return out;
}

/**
 * Runs hidden extraction (temp 0), optional execute, then one conversational completion (temp ~0.68).
 *
 * Internally the pipeline is **extract → validate → execute (if ready) → compose reply** so the
 * conversational model always has accurate action outcomes. The user still sees a single natural
 * assistant message per turn (ChatGPT-like), not raw JSON or rigid templates.
 */
export async function runAssistantChatTurn(params: RunAssistantChatTurnParams): Promise<RunAssistantChatTurnResult> {
  const workspaceBlock = buildWorkspaceContextForAssistant(params.projects, params.employees, params.todayIsoDate);
  const userProfileBlock = buildUserProfileBlock(params.currentUser);

  if (import.meta.env.DEV) {
    // eslint-disable-next-line no-console
    console.log("PENDING BEFORE:", params.pendingExtraction);
  }

  let merged: AiCommandExtraction = DEFAULT_UNKNOWN;
  let extractionFailed = false;
  let extractionErrorMessage: string | undefined;

  try {
    devLog("OpenAI extraction API called", { userMessagePreview: params.userMessage.slice(0, 120) });
    const lastAsst = lastAssistantContent(params.conversationHistory);
    const rawExtraction = await extractCommandWithOpenAI(params.userMessage, {
      todayIsoDate: params.todayIsoDate,
      projectNames: params.projects.map((p) => p.name),
      employeeNames: params.employees.map((e) => e.name),
      pendingExtraction: params.pendingExtraction,
      lastAssistantMessage: lastAsst,
    });
    if (import.meta.env.DEV) {
      // eslint-disable-next-line no-console
      console.log("NEW EXTRACTION:", rawExtraction);
    }
    merged = mergePendingAction(params.pendingExtraction, rawExtraction);
    merged = applyIntentHeuristics(params.userMessage, params.pendingExtraction, merged);
    merged = preferAddTeamMemberOverMisclassifiedUpload(merged, params);
    merged = normalizeNaturalLanguageDates(merged);
    merged = enrichCreateProjectFromUserText(params.userMessage, merged);
    merged = applyConfirmationFromAssistantHistory(merged, params.userMessage, params.conversationHistory);
    merged = normalizeNaturalLanguageDates(merged);
    devLog("Parsed action JSON (merged extraction):", merged);
  } catch (err) {
    extractionFailed = true;
    merged = DEFAULT_UNKNOWN;
    extractionErrorMessage =
      err instanceof ParseCommandError ? err.message : err instanceof Error ? err.message : "Extraction failed.";
    devLog("Extraction / validation failed:", extractionErrorMessage);
  }

  const missingFields = extractionFailed
    ? ([] as MissingFieldKey[])
    : getMissingFieldsForIntent(merged.intent, merged);

  if (import.meta.env.DEV) {
    // eslint-disable-next-line no-console
    console.log("MERGED RESULT:", merged);
    // eslint-disable-next-line no-console
    console.log("COLLECTED SUMMARY (verify before asking):", {
      intent: merged.intent,
      project_name: merged.project_name,
      client_name: merged.client_name,
      start_date: merged.start_date,
      deadline: merged.deadline,
      total_cost: merged.total_cost,
    });
    // eslint-disable-next-line no-console
    console.log("MISSING FIELDS:", missingFields);
  }

  devLog("Missing fields after validation:", missingFields);

  const nextFieldPromptCounts: Partial<Record<MissingFieldKey, number>> | undefined =
    !extractionFailed && missingFields.length > 0
      ? (Object.fromEntries(
          missingFields.map((k) => [k, (params.pendingFieldPromptCounts?.[k] ?? 0) + 1]),
        ) as Partial<Record<MissingFieldKey, number>>)
      : undefined;

  let toolExecution: ToolExecutionResult | null = null;
  if (!extractionFailed && merged.intent !== "unknown" && missingFields.length === 0) {
    devLog("Running tool router for intent:", merged.intent);
    toolExecution = await runToolExecution({
      intent: merged.intent,
      data: merged,
      userId: params.userId,
      dbMode: params.dbMode,
      projects: params.projects,
      employees: params.employees,
      tasks: useAppStore.getState().tasks,
      milestones: useAppStore.getState().milestones,
      attachment: params.composerAttachment ?? null,
      attachments:
        params.composerAttachments && params.composerAttachments.length > 0
          ? params.composerAttachments
          : params.composerAttachment
            ? [params.composerAttachment]
            : null,
    });
    devLog("Tool execution envelope:", toolExecution);
    if (import.meta.env.DEV) {
      // eslint-disable-next-line no-console
      console.log("[ai-tool] raw tool result:", JSON.stringify(toolExecution));
    }
  }
  const executedResult = toolExecutionToLegacyResult(toolExecution ?? undefined);

  const internalNarrative = buildInternalNarrative({
    extractionFailed,
    extractionErrorMessage,
    merged,
    missing: missingFields,
    toolExecution,
    prevFieldPromptCounts: params.pendingFieldPromptCounts,
  });

  let assistantMessage: string;
  let usedLocalFallback = false;

  if (!getOpenAiApiKey()) {
    usedLocalFallback = true;
    assistantMessage = deterministicFallback({
      extractionFailed,
      extractionErrorMessage,
      merged,
      missing: missingFields,
      toolExecution,
      executedResult,
    });
    return {
      assistantMessage,
      merged,
      missingFields,
      toolExecution,
      executedResult,
      usedLocalFallback,
      extractionFailed,
      extractionErrorMessage,
      nextFieldPromptCounts,
    };
  }

  try {
    assistantMessage = await generateConversationalReply({
      userMessage: params.userMessage,
      history: params.conversationHistory,
      workspaceBlock,
      userProfileBlock,
      internalNarrative,
    });
  } catch (err) {
    usedLocalFallback = true;
    devLog("Conversational reply failed, using deterministic fallback:", err);
    assistantMessage = deterministicFallback({
      extractionFailed,
      extractionErrorMessage,
      merged,
      missing: missingFields,
      toolExecution,
      executedResult,
    });
  }

  return {
    assistantMessage,
    merged,
    missingFields,
    toolExecution,
    executedResult,
    usedLocalFallback,
    extractionFailed,
    extractionErrorMessage,
    nextFieldPromptCounts,
  };
}

export function toChatToolTrace(te: ToolExecutionResult | null | undefined): ChatToolTrace | undefined {
  if (!te) return undefined;
  return {
    tool: te.tool,
    state: te.state,
    success: te.success,
    error: te.error,
  };
}
