/**
 * Deterministic merge for multi-turn AI command extraction.
 * Never replaces a valid stored value with null/empty from a short or ambiguous new extraction.
 */
import type { AiCommandExtraction } from "@/lib/chat-action-schema";
import { getMissingFieldsForIntent } from "@/lib/chat-action-schema";

const MONTH_MAP: Record<string, string> = {
  january: "01",
  jan: "01",
  february: "02",
  feb: "02",
  march: "03",
  mar: "03",
  april: "04",
  apr: "04",
  may: "05",
  june: "06",
  jun: "06",
  july: "07",
  jul: "07",
  august: "08",
  aug: "08",
  september: "09",
  sept: "09",
  sep: "09",
  october: "10",
  oct: "10",
  november: "11",
  nov: "11",
  december: "12",
  dec: "12",
};

function pad2(n: number): string {
  return n < 10 ? `0${n}` : String(n);
}

/** Parse English month-day-year phrases in text → ISO dates in order of appearance. */
export function extractEnglishDatesToIso(text: string): string[] {
  const out: string[] = [];
  if (!text?.trim()) return out;

  const re =
    /\b(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\.?\s+(\d{1,2})(?:st|nd|rd|th)?(?:\s+of)?\s*,?\s*(\d{4})\b/gi;

  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const mon = MONTH_MAP[m[1].toLowerCase()];
    if (!mon) continue;
    const day = Number(m[2]);
    const year = Number(m[3]);
    if (!Number.isFinite(day) || !Number.isFinite(year) || day < 1 || day > 31) continue;
    out.push(`${year}-${mon}-${pad2(day)}`);
  }
  return out;
}

function isIsoDate(s: string | null | undefined): boolean {
  return !!s?.trim() && /^\d{4}-\d{2}-\d{2}$/.test(s.trim());
}

/** Normalize natural-language date strings on extraction fields to YYYY-MM-DD when possible. */
export function normalizeNaturalLanguageDates(d: AiCommandExtraction): AiCommandExtraction {
  const normStr = (v: string | null): string | null => {
    if (v == null || !String(v).trim()) return null;
    const t = String(v).trim();
    if (isIsoDate(t)) return t;
    const parsed = extractEnglishDatesToIso(t);
    return parsed[0] ?? t;
  };

  return {
    ...d,
    start_date: normStr(d.start_date),
    deadline: normStr(d.deadline),
    milestones: d.milestones.map((x) => ({
      ...x,
      due_date: x.due_date ? normStr(x.due_date) : null,
    })),
    task_items: d.task_items.map((x) => ({
      ...x,
      due_date: x.due_date ? normStr(x.due_date) : null,
    })),
  };
}

/** Heuristic: comma/semicolon-separated segments — date parts vs large money amount for create_project. */
export function enrichCreateProjectFromUserText(
  userMessage: string,
  merged: AiCommandExtraction,
): AiCommandExtraction {
  if (merged.intent !== "create_project") return merged;

  const out = { ...merged };
  const parts = userMessage
    .split(/[,;]+/)
    .map((p) => p.trim())
    .filter(Boolean);

  const collectedDates: string[] = [];
  let costCandidate: number | null = null;

  for (const part of parts) {
    const isoInPart = part.match(/\b\d{4}-\d{2}-\d{2}\b/g);
    if (isoInPart) {
      for (const iso of isoInPart) collectedDates.push(iso);
      continue;
    }
    const natural = extractEnglishDatesToIso(part);
    if (natural.length > 0) {
      collectedDates.push(natural[0]);
      continue;
    }
    const n = Number(part.replace(/,/g, "").replace(/\s+/g, ""));
    if (Number.isFinite(n) && n >= 100 && n % 1 === 0) {
      if (n >= 1900 && n <= 2100 && part.length <= 4) continue;
      costCandidate = n;
    }
  }

  if (collectedDates.length >= 2) {
    if (!out.start_date) out.start_date = collectedDates[0];
    if (!out.deadline) out.deadline = collectedDates[1];
  } else if (collectedDates.length === 1) {
    if (!out.start_date) out.start_date = collectedDates[0];
    else if (!out.deadline && collectedDates[0] !== out.start_date) out.deadline = collectedDates[0];
  }

  if ((out.total_cost == null || out.total_cost <= 0) && costCandidate != null && costCandidate > 0) {
    out.total_cost = costCandidate;
  }

  return out;
}

const CONFIRM_PHRASES = new Set([
  "yes",
  "yeah",
  "yep",
  "yup",
  "confirm",
  "confirmed",
  "conformed",
  "proceed",
  "continue",
  "okay",
  "ok",
  "k",
  "create it",
  "do it",
  "go ahead",
  "please do",
  "sounds good",
  "please create",
  "create now",
]);

export function isBareConfirmationMessage(raw: string): boolean {
  const t = raw
    .trim()
    .toLowerCase()
    .replace(/[!?.]+$/g, "");
  if (!t) return false;
  if (CONFIRM_PHRASES.has(t)) return true;
  if (/^(yes|yeah|yep|ok|okay)\b[\s,]*(please|go ahead|do it|create it|proceed)\b/.test(t)) return true;
  if (/^(please\s+)?(go ahead|create it|do it)\b/.test(t)) return true;
  return false;
}

function normalizeProjectSearch(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .trim()
    .replace(/[\u201C\u201D\u2018\u2019`]/g, '"')
    .replace(/^["']+|["']+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Merge a new model extraction into an existing pending extraction.
 * Preserves valid prior values; only applies meaningful new values.
 */
export function mergePendingAction(existing: AiCommandExtraction | null, updates: AiCommandExtraction): AiCommandExtraction {
  if (!existing) return updates;

  const pickStr = (prev: string | null, next: string | null): string | null => {
    const nt = next?.trim();
    if (nt) return nt;
    const pt = prev?.trim();
    return pt ? pt : null;
  };

  const pickNum = (prev: number | null, next: number | null): number | null => {
    if (next != null && Number.isFinite(next) && next > 0) return next;
    if (prev != null && Number.isFinite(prev) && prev > 0) return prev;
    return prev ?? (next != null && Number.isFinite(next) ? next : null);
  };

  const nextMs = updates.milestones?.filter((m) => m.title?.trim()) ?? [];
  const prevMs = existing.milestones?.filter((m) => m.title?.trim()) ?? [];
  const milestones = nextMs.length > 0 ? nextMs : prevMs;

  const nextTi = updates.task_items?.filter((m) => m.title?.trim()) ?? [];
  const prevTi = existing.task_items?.filter((m) => m.title?.trim()) ?? [];
  const task_items = nextTi.length > 0 ? nextTi : prevTi;

  const empSet = new Set(
    [...(existing.employees ?? []), ...(updates.employees ?? [])].map((e) => e.trim()).filter(Boolean),
  );

  const mergedFields = {
    project_name: pickStr(existing.project_name, updates.project_name),
    client_name: pickStr(existing.client_name, updates.client_name),
    description: pickStr(existing.description, updates.description),
    start_date: pickStr(existing.start_date, updates.start_date),
    deadline: pickStr(existing.deadline, updates.deadline),
    total_cost: pickNum(existing.total_cost, updates.total_cost),
    advance_payment: pickNum(existing.advance_payment, updates.advance_payment),
    milestones,
    task_items,
    employee_email: pickStr(existing.employee_email, updates.employee_email),
    employee_phone: pickStr(existing.employee_phone, updates.employee_phone),
    employee_phone_secondary: pickStr(existing.employee_phone_secondary, updates.employee_phone_secondary),
    employee_role: pickStr(existing.employee_role, updates.employee_role),
    employee_department: pickStr(existing.employee_department, updates.employee_department),
    employee_address: pickStr(existing.employee_address, updates.employee_address),
    employee_monthly_salary: (() => {
      const n = updates.employee_monthly_salary;
      if (n != null && Number.isFinite(n) && n >= 0) return n;
      const p = existing.employee_monthly_salary;
      if (p != null && Number.isFinite(p) && p >= 0) return p;
      return null;
    })(),
    employees: Array.from(empSet),
    target_project: (() => {
      const allowProjectNameAsTarget =
        (existing &&
          [
            "add_task",
            "add_milestone",
            "add_cost",
            "add_advance_payment",
            "assign_employee",
            "unassign_employee",
            "generate_gantt",
            "get_project_overview",
            "upload_attachment",
          ].includes(existing.intent)) ||
        [
          "add_task",
          "add_milestone",
          "add_cost",
          "add_advance_payment",
          "assign_employee",
          "unassign_employee",
          "generate_gantt",
          "get_project_overview",
          "upload_attachment",
        ].includes(updates.intent);
      if (allowProjectNameAsTarget) {
        for (const x of [
          updates.target_project,
          existing.target_project,
          updates.project_name,
          existing.project_name,
        ]) {
          const s = x?.trim();
          if (s) return s;
        }
        return null;
      }
      return pickStr(existing.target_project, updates.target_project);
    })(),
    confidence: Number.isFinite(updates.confidence) ? updates.confidence : existing.confidence,
  };

  let intent: AiCommandExtraction["intent"] =
    updates.intent !== "unknown" ? updates.intent : existing.intent !== "unknown" ? existing.intent : "unknown";

  if (existing.intent === "create_project") {
    intent = "create_project";
  } else if (existing.intent === "add_task") {
    intent = "add_task";
  } else if (existing.intent === "assign_employee") {
    intent = "assign_employee";
  } else if (existing.intent === "unassign_employee") {
    intent = "unassign_employee";
  } else if (existing.intent === "add_team_member") {
    intent = "add_team_member";
  } else if (
    existing.intent === "generate_gantt" ||
    existing.intent === "get_project_overview" ||
    (existing.intent === "upload_attachment" && updates.intent !== "add_team_member")
  ) {
    intent = existing.intent;
  } else if (existing.intent === "upload_attachment" && updates.intent === "add_team_member") {
    intent = "add_team_member";
  } else if (existing.intent !== "unknown") {
    const probe: AiCommandExtraction = { intent: existing.intent, ...mergedFields };
    if (getMissingFieldsForIntent(existing.intent, probe).length > 0) {
      intent = existing.intent;
    }
  }

  return {
    intent,
    ...mergedFields,
  };
}

/**
 * When the user sends a bare confirmation, copy dates proposed in the last assistant message
 * into still-missing create_project fields (ISO or natural language in assistant text).
 */
export function applyConfirmationFromAssistantHistory(
  merged: AiCommandExtraction,
  userMessage: string,
  conversationHistory: { role: string; content: string }[],
): AiCommandExtraction {
  if (!isBareConfirmationMessage(userMessage)) return merged;
  if (merged.intent !== "create_project") return merged;

  const lastAssistant = [...conversationHistory].reverse().find((h) => h.role === "assistant")?.content;
  if (!lastAssistant?.trim()) return merged;

  const missing = getMissingFieldsForIntent(merged.intent, merged);
  if (missing.length === 0) return merged;

  const isoInAssistant = lastAssistant.match(/\b\d{4}-\d{2}-\d{2}\b/g) ?? [];
  const naturalInAssistant = extractEnglishDatesToIso(lastAssistant);
  const dates = [...isoInAssistant, ...naturalInAssistant.filter((d) => !isoInAssistant.includes(d))];

  const out = { ...merged };
  const needStart = missing.includes("start_date") && !out.start_date?.trim();
  const needDeadline = missing.includes("deadline") && !out.deadline?.trim();

  if (needStart && needDeadline && dates.length >= 2) {
    out.start_date = dates[0];
    out.deadline = dates[1];
  } else if (needStart && dates.length >= 1) {
    out.start_date = dates[0];
  } else if (needDeadline) {
    if (dates.length >= 2) out.deadline = dates[1];
    else if (dates.length === 1) {
      const d0 = dates[0];
      const sd = out.start_date?.trim();
      if (!sd || d0 !== sd) out.deadline = d0;
    }
  }

  return out;
}
