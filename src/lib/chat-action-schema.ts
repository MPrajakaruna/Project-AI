import { z } from "zod";

/**
 * Zod schema for OpenAI JSON extraction.
 * Intent extraction is validated here; missing *business* required fields are checked separately
 * (see `getMissingFieldsForIntent`) before execution.
 */
const nullableString = z
  .union([z.string(), z.null(), z.undefined()])
  .transform((v) => (v == null || String(v).trim() === "" ? null : String(v).trim()));

const numish = z
  .union([z.number(), z.string(), z.null(), z.undefined()])
  .transform((v) => {
    if (v == null || v === "") return null;
    const n = typeof v === "number" ? v : Number(String(v).replace(/,/g, "").trim());
    return Number.isFinite(n) ? n : null;
  });

/** Model often sends null for unknown fields; align with OPENAI_EXTRACTION_SYSTEM_PROMPT. */
const milestoneItemSchema = z.object({
  title: nullableString,
  due_date: nullableString,
  description: nullableString,
});

const taskItemSchema = z.object({
  title: nullableString,
  due_date: nullableString,
  priority: nullableString,
});

export const aiCommandIntentSchema = z.enum([
  "create_project",
  "add_milestone",
  "add_task",
  "add_cost",
  "add_advance_payment",
  "assign_employee",
  "unassign_employee",
  "add_team_member",
  "generate_gantt",
  "get_project_overview",
  "upload_attachment",
  "unknown",
]);

export const aiCommandExtractionSchema = z.object({
  intent: aiCommandIntentSchema,
  project_name: nullableString,
  client_name: nullableString,
  description: nullableString,
  start_date: nullableString,
  deadline: nullableString,
  total_cost: numish,
  advance_payment: numish,
  milestones: z
    .union([z.array(milestoneItemSchema), z.null(), z.undefined()])
    .transform((v) => (Array.isArray(v) ? v : []))
    .transform((arr) => arr.filter((m) => m.title != null && String(m.title).trim() !== "")),
  task_items: z
    .union([z.array(taskItemSchema), z.null(), z.undefined()])
    .transform((v) => (Array.isArray(v) ? v : []))
    .transform((arr) => arr.filter((m) => m.title != null && String(m.title).trim() !== "")),
  employees: z
    .union([
      z.array(z.union([z.string(), z.null(), z.undefined()]).transform((x) => (x == null ? "" : String(x).trim()))),
      z.null(),
      z.undefined(),
    ])
    .transform((v) => (Array.isArray(v) ? v : []))
    .transform((arr) => arr.filter(Boolean)),
  target_project: nullableString,
  confidence: z
    .union([z.number(), z.string(), z.null(), z.undefined()])
    .transform((v) => {
      if (v == null || v === "") return 0;
      const n = typeof v === "number" ? v : Number(v);
      return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : 0;
    }),
  /** add_team_member: contact & role (name stays in employees[0] or description). */
  employee_email: nullableString,
  employee_phone: nullableString,
  employee_phone_secondary: nullableString,
  employee_role: nullableString,
  employee_department: nullableString,
  employee_monthly_salary: numish,
  employee_address: nullableString,
});

export type AiCommandIntent = z.infer<typeof aiCommandIntentSchema>;
export type AiCommandExtraction = z.infer<typeof aiCommandExtractionSchema>;

export type ChatPendingAiAction = {
  /** Active thread: legacy `PJ…` project id or Supabase `chat_conversations.id` (uuid). */
  threadId: string;
  /** Merged structured extraction for this thread (same shape as model output). */
  data: AiCommandExtraction;
  /** Per-field count of turns that field was still missing (loop guard). */
  fieldPromptCounts?: Partial<Record<MissingFieldKey, number>>;
};

export type MissingFieldKey =
  | "project_name"
  | "client_name"
  | "start_date"
  | "deadline"
  | "total_cost"
  | "target_project"
  | "milestones"
  | "task_items"
  | "employees"
  | "advance_payment"
  | "employee_role"
  | "employee_email"
  | "employee_phone";

const CREATE_REQUIRED: MissingFieldKey[] = [
  "project_name",
  "client_name",
  "start_date",
  "deadline",
  "total_cost",
];

export const FOLLOWUP_QUESTIONS: Record<MissingFieldKey, string> = {
  project_name: "What is the project name?",
  client_name: "Who is the client for this project?",
  start_date: "What is the project start date?",
  deadline: "What is the project deadline?",
  total_cost: "What is the total project cost?",
  target_project: "Which project should this apply to? (Give the project name.)",
  milestones: "What milestone title (and optional due date) should I add?",
  task_items: "What task title(s) should I add, and to which project?",
  employees: "What is the new team member’s full name?",
  advance_payment: "What advance payment amount should I record?",
  employee_role: "What is their job title or role (e.g. Frontend Developer)?",
  employee_email: "What email should we use for this employee?",
  employee_phone: "What is their primary mobile / phone number?",
};

/**
 * Returns missing *required* inputs for the given intent so the chat can ask follow-ups
 * before `executeChatCommand` runs.
 */
export function getMissingFieldsForIntent(intent: AiCommandIntent, d: AiCommandExtraction): MissingFieldKey[] {
  const missing: MissingFieldKey[] = [];

  if (intent === "create_project") {
    for (const k of CREATE_REQUIRED) {
      if (k === "project_name" && !d.project_name) missing.push("project_name");
      if (k === "client_name" && !d.client_name) missing.push("client_name");
      if (k === "start_date" && !d.start_date) missing.push("start_date");
      if (k === "deadline" && !d.deadline) missing.push("deadline");
      if (k === "total_cost" && (d.total_cost == null || d.total_cost <= 0)) missing.push("total_cost");
    }
    return missing;
  }

  if (intent === "add_milestone") {
    if (!d.target_project?.trim()) missing.push("target_project");
    const hasMilestone = d.milestones.some((m) => m.title?.trim());
    if (!hasMilestone) missing.push("milestones");
    return missing;
  }

  if (intent === "add_task") {
    if (!d.target_project?.trim()) missing.push("target_project");
    const hasTask = d.task_items.some((m) => m.title?.trim());
    if (!hasTask) missing.push("task_items");
    return missing;
  }

  if (intent === "add_cost") {
    if (!d.target_project?.trim()) missing.push("target_project");
    if (d.total_cost == null || d.total_cost <= 0) missing.push("total_cost");
    return missing;
  }

  if (intent === "add_advance_payment") {
    if (!d.target_project?.trim()) missing.push("target_project");
    if (d.advance_payment == null || d.advance_payment <= 0) missing.push("advance_payment");
    return missing;
  }

  if (intent === "assign_employee") {
    if (!d.target_project?.trim()) missing.push("target_project");
    if (d.employees.length === 0) missing.push("employees");
    return missing;
  }

  if (intent === "unassign_employee") {
    if (!d.target_project?.trim()) missing.push("target_project");
    if (d.employees.length === 0) missing.push("employees");
    return missing;
  }

  if (intent === "add_team_member") {
    const namePresent = d.employees.some((e) => e.trim()) || Boolean(d.description?.trim());
    if (!namePresent) missing.push("employees");
    if (!d.employee_role?.trim()) missing.push("employee_role");
    if (!d.employee_email?.trim()) missing.push("employee_email");
    if (!d.employee_phone?.trim()) missing.push("employee_phone");
    return missing;
  }

  if (intent === "generate_gantt" || intent === "get_project_overview" || intent === "upload_attachment") {
    if (!d.target_project?.trim()) missing.push("target_project");
    return missing;
  }

  return missing;
}

export function buildFollowupMessage(missing: MissingFieldKey[]): string {
  if (missing.length === 0) return "";
  const lines = missing.map((k) => FOLLOWUP_QUESTIONS[k]);
  return `I need a bit more information:\n\n${lines.map((l) => `• ${l}`).join("\n")}`;
}
