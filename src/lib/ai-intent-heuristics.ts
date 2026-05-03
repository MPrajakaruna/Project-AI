import type { AiCommandExtraction } from "@/lib/chat-action-schema";

function normalizeProjectSearch(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .trim()
    .replace(/[\u201C\u201D\u2018\u2019`]/g, '"')
    .replace(/^["']+|["']+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function firstNonEmpty(...vals: (string | null | undefined)[]): string | null {
  for (const v of vals) {
    const t = v?.trim();
    if (t) return t;
  }
  return null;
}

/**
 * Corrects common model mistakes (e.g. "add advance" classified as assign_employee)
 * and keeps multi-turn add_advance_payment flows on track.
 */
export function applyIntentHeuristics(
  userText: string,
  pending: AiCommandExtraction | null,
  merged: AiCommandExtraction,
): AiCommandExtraction {
  const t = userText.trim();
  const lower = t.toLowerCase();

  const advanceLike =
    /\b(add\s+)?advance(\s+payment)?\b|\bprepayment\b|\bdown\s*payment\b|\bdeposit\b|\bpaid\s+in\s+advance\b/i.test(
      lower,
    );
  const explicitAssign = /\bassign\b|\ballocate\b|\bput\s+.+\s+to\s+the\s+project\b/i.test(lower);
  const moneyInMessage = (() => {
    const m = t.replace(/,/g, " ").match(/(\d[\d\s]*(?:\.\d+)?)/);
    if (!m) return null;
    const n = parseFloat(m[1].replace(/\s/g, ""));
    return Number.isFinite(n) && n > 0 ? n : null;
  })();

  let out: AiCommandExtraction = { ...merged };

  // Continue add_advance_payment after the model wrongly switched to assign_employee / unknown on the project-name reply.
  if (pending?.intent === "add_advance_payment") {
    const wrongFollowUp = out.intent === "assign_employee" || out.intent === "unknown";
    const looksLikeProjectOnly =
      !explicitAssign &&
      (out.target_project?.trim() ||
        out.project_name?.trim() ||
        (out.intent === "unknown" && t.length > 2 && !advanceLike));

    if (wrongFollowUp && looksLikeProjectOnly) {
      const target = firstNonEmpty(
        out.target_project,
        out.project_name,
        pending.target_project,
        t.length > 2 ? t : undefined,
      );
      return {
        ...pending,
        ...out,
        intent: "add_advance_payment",
        target_project: target,
        advance_payment: pending.advance_payment ?? out.advance_payment ?? moneyInMessage,
        employees: [],
      };
    }
  }

  // "add advance 50000" etc. must not become assign_employee.
  if (advanceLike && moneyInMessage != null && !explicitAssign) {
    if (out.intent === "assign_employee" || (out.intent === "unknown" && !out.employees?.length)) {
      out = {
        ...out,
        intent: "add_advance_payment",
        employees: [],
        advance_payment: out.advance_payment ?? moneyInMessage,
      };
    }
  }

  // "create task(s) … to <project>" often comes back as unknown or add_milestone — normalize to add_task.
  const taskCmd = /\b(create|add)\s+tasks?\b/i.test(lower);
  if (taskCmd && (out.intent === "unknown" || out.intent === "add_milestone")) {
    const lowerT = t.toLowerCase();
    const toIdx = lowerT.lastIndexOf(" to ");
    let taskSource = t;
    let targetGuess: string | null = out.target_project?.trim() ? out.target_project : null;
    if (toIdx !== -1) {
      taskSource = t.slice(0, toIdx).trim();
      targetGuess = targetGuess || normalizeProjectSearch(t.slice(toIdx + 4)) || null;
    }
    const collected: { title: string; due_date: string | null; priority: string | null }[] = [];
    for (const m of taskSource.matchAll(/["'""'']([^"'""'']*)["'""'']/g)) {
      const inner = m[1]?.replace(/\s+/g, " ").trim();
      if (inner) collected.push({ title: inner, due_date: null, priority: null });
    }
    if (collected.length === 0 && toIdx !== -1) {
      const slice = t.slice(0, toIdx).replace(/\s+/g, " ").trim();
      const um = /\b(?:create|add)\s+tasks?\s+(.+)$/i.exec(slice);
      if (um) {
        const rawTitle = um[1].replace(/^["'`\s]+|["'`\s]+$/g, "").trim();
        if (rawTitle) collected.push({ title: rawTitle, due_date: null, priority: null });
      }
    }
    const mergedTitles = [...collected, ...(out.task_items ?? []).filter((x) => x.title?.trim())];
    const uniq: typeof collected = [];
    const seen = new Set<string>();
    for (const x of mergedTitles) {
      const title = x.title.trim();
      const k = title.toLowerCase();
      if (seen.has(k)) continue;
      seen.add(k);
      uniq.push({ title, due_date: x.due_date ?? null, priority: x.priority ?? null });
    }
    if (uniq.length > 0 || (out.task_items?.length ?? 0) > 0) {
      const task_items = uniq.length > 0 ? uniq : (out.task_items ?? []);
      out = {
        ...out,
        intent: "add_task",
        task_items,
        target_project: out.target_project?.trim() ? out.target_project : targetGuess || out.target_project,
        milestones: [],
      };
    }
  }

  // Pending flow: user replies with only the project name (model often leaves target_project empty).
  const pendingNeedsTarget =
    pending &&
    (pending.intent === "add_task" ||
      pending.intent === "add_milestone" ||
      pending.intent === "add_cost" ||
      pending.intent === "add_advance_payment" ||
      pending.intent === "assign_employee" ||
      pending.intent === "unassign_employee" ||
      pending.intent === "generate_gantt" ||
      pending.intent === "get_project_overview" ||
      pending.intent === "upload_attachment");
  if (pendingNeedsTarget) {
    const hasTarget = !!(out.target_project?.trim() || out.project_name?.trim());
    const looksLikeNameOnly =
      t.length > 0 &&
      t.length < 200 &&
      !t.includes("\n") &&
      !/\b(create|add)\s+(a\s+)?(new\s+)?(project|tasks?|milestone)\b/i.test(lower) &&
      !/\b(assign|unassign|remove|take\s+off|detach)\b/i.test(lower);
    const notJustNumber = !/^\s*[\d\s,.]+\s*$/i.test(t);
    if (!hasTarget && looksLikeNameOnly && notJustNumber) {
      const guess = normalizeProjectSearch(t) || t.trim();
      if (guess) {
        out = { ...out, target_project: guess };
      }
    }
  }

  return out;
}
