/**
 * Executes validated chat commands against Zustand and optionally Supabase.
 * Actions are executed only here — OpenAI never writes to the database.
 */
import type { Employee, Project, Task } from "@/types";
import type { AiCommandExtraction, AiCommandIntent } from "@/lib/chat-action-schema";
import { useAppStore } from "@/store/useAppStore";
import { insertProjectRecord } from "@/lib/projects-db";
import { mergeProjectPoolsForNextRef } from "@/lib/peek-next-project-id";
import { syncProjectChildrenToSupabase, updateEmployeeInDb, updateProjectInDb, insertProjectIncomePaymentInDb } from "@/lib/project-detail-db";

export const CHAT_DRAFT_PROJECT_NAME = "New conversation";

const PLACEHOLDER_CUSTOMER_MOBILE = "+10000000000";

export type ExecuteChatCommandResult =
  | { ok: true; message: string; createdProjectId?: string }
  | { ok: false; message: string };

function normalizeProjectSearch(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .trim()
    .replace(/[\u201C\u201D\u2018\u2019`]/g, '"')
    .replace(/^["']+|["']+$/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeTaskPriority(raw: string | null | undefined): Task["priority"] {
  const s = (raw ?? "").trim().toLowerCase();
  if (s === "low" || s === "medium" || s === "high" || s === "urgent") return s;
  if (s === "med" || s === "normal") return "medium";
  return "medium";
}

export function findProjectByTarget(target: string | null, projects: Project[]): Project | null {
  const norm = normalizeProjectSearch(target);
  if (!norm) return null;
  const t = norm.toLowerCase();
  const exact = projects.find((p) => normalizeProjectSearch(p.name).toLowerCase() === t);
  if (exact) return exact;
  const sub = projects.find((p) => {
    const pn = normalizeProjectSearch(p.name).toLowerCase();
    return pn.includes(t) || t.includes(pn) || pn.split(/\s+/).some((w) => w.length > 2 && t.includes(w));
  });
  if (sub) return sub;

  if (t.length < 2) return null;
  const byText = projects.find((p) => {
    const parts = [p.name, p.customerName, p.description]
      .filter(Boolean)
      .map((s) => String(s).toLowerCase());
    return parts.some((hay) => hay.includes(t) || (t.length > 3 && t.split(/\s+/).some((w) => w.length > 2 && hay.includes(w))));
  });
  return byText ?? null;
}

function resolveEmployeeNames(
  names: string[],
  employees: Employee[],
): { resolved: Employee[]; unknown: string[] } {
  const unknown: string[] = [];
  const resolved: Employee[] = [];
  const pool = [...employees];
  for (const raw of names) {
    const q = raw.trim().toLowerCase();
    if (!q) continue;
    let hit = pool.find((e) => e.name.trim().toLowerCase() === q);
    if (!hit) {
      hit = pool.find((e) => {
        const en = e.name.trim().toLowerCase();
        return en.includes(q) || q.includes(en);
      });
    }
    if (!hit) {
      const parts = q.split(/\s+/).filter((p) => p.length > 1);
      hit = pool.find((e) => {
        const en = e.name.trim().toLowerCase();
        return parts.some((p) => en.includes(p));
      });
    }
    if (hit) resolved.push(hit);
    else unknown.push(raw.trim());
  }
  return { resolved, unknown };
}

async function persistAssign(employee: Employee, projectId: string, dbMode: boolean) {
  const nextIds = Array.from(new Set([...employee.assignedProjectIds, projectId]));
  const updated: Employee = { ...employee, assignedProjectIds: nextIds, status: "active" };
  if (dbMode) {
    const r = await updateEmployeeInDb(employee.id, { assignedProjectIds: nextIds });
    if (!r.ok) {
      return { ok: false as const, message: r.message ?? "Failed to sync employee assignment." };
    }
  }
  useAppStore.getState().mergeEmployeeRow(updated);
  return { ok: true as const };
}

export async function executeChatCommand(args: {
  intent: AiCommandIntent;
  data: AiCommandExtraction;
  userId: string;
  dbMode: boolean;
  projects: Project[];
  employees: Employee[];
}): Promise<ExecuteChatCommandResult> {
  const { intent, data, userId, dbMode, projects, employees } = args;

  if (intent === "create_project") {
    const pn = data.project_name?.trim();
    const cn = data.client_name?.trim() || "Not specified";
    const sd = data.start_date?.trim();
    const dl = data.deadline?.trim();
    const tc = data.total_cost;
    if (!pn || !sd || !dl || tc == null || tc <= 0) {
      return { ok: false, message: "Internal error: create_project reached executor with incomplete data." };
    }

    const pool = mergeProjectPoolsForNextRef(useAppStore.getState().projects, projects);
    const newId = useAppStore.getState().addProject(
      {
        name: pn,
        description: (data.description ?? "").trim() || "Created from chat",
        status: "active",
        startDate: sd,
        endDate: dl,
        customerName: cn,
        customerMobile: PLACEHOLDER_CUSTOMER_MOBILE,
        deliveryDate: dl,
        projectPrice: tc,
        advancePaymentAmount: data.advance_payment != null && data.advance_payment > 0 ? data.advance_payment : undefined,
        ownerId: userId,
        memberIds: [userId],
      },
      { existingProjectsForNextRef: pool },
    );

    for (const m of data.milestones) {
      const title = m.title?.trim();
      if (!title) continue;
      const due = (m.due_date ?? "").trim() || "";
      useAppStore.getState().addMilestone({
        projectId: newId,
        title,
        dueDate: due,
        status: "upcoming",
      });
    }

    if (data.employees.length > 0) {
      const { resolved, unknown } = resolveEmployeeNames(data.employees, employees);
      if (unknown.length) {
        return {
          ok: true,
          message: `Project “${pn}” was created. Could not match employees: ${unknown.join(", ")} — assign them from Team.`,
          createdProjectId: newId,
        };
      }
      for (const emp of resolved) {
        if (dbMode) {
          const r = await persistAssign(emp, newId, true);
          if (!r.ok) return { ok: false, message: r.message, createdProjectId: newId };
        } else {
          useAppStore.getState().assignEmployeeToProject(emp.id, newId);
        }
      }
    }

    const project = useAppStore.getState().projects.find((p) => p.id === newId);
    if (!project) return { ok: false, message: "Project was not found in store after creation." };

    if (dbMode) {
      const ins = await insertProjectRecord(project);
      if (!ins.ok && !("skipped" in ins && ins.skipped)) {
        return {
          ok: false,
          message: `Project created locally but Supabase sync failed: ${"message" in ins ? ins.message : "unknown error"}`,
          createdProjectId: newId,
        };
      }
      const sync = await syncProjectChildrenToSupabase(newId);
      if (!sync.ok) {
        return {
          ok: false,
          message: `Project saved but related data sync failed: ${sync.message}`,
          createdProjectId: newId,
        };
      }
    }

    return {
      ok: true,
      message: `Created project “${pn}”${cn !== "Not specified" ? ` for client “${cn}”` : ""} (${tc.toLocaleString()} total). Open it in Projects for full details.`,
      createdProjectId: newId,
    };
  }

  if (
    intent === "add_milestone" ||
    intent === "add_task" ||
    intent === "add_cost" ||
    intent === "add_advance_payment" ||
    intent === "assign_employee" ||
    intent === "unassign_employee"
  ) {
    const proj = findProjectByTarget(data.target_project, projects);
    if (!proj) {
      return {
        ok: false,
        message: `No project matched “${data.target_project ?? ""}”. Use a name from your project list.`,
      };
    }

    if (intent === "add_milestone") {
      for (const m of data.milestones) {
        const title = m.title?.trim();
        if (!title) continue;
        const due = (m.due_date ?? "").trim() || "";
        useAppStore.getState().addMilestone({
          projectId: proj.id,
          title,
          dueDate: due,
          status: "upcoming",
        });
      }
      if (dbMode) {
        const sync = await syncProjectChildrenToSupabase(proj.id);
        if (!sync.ok) return { ok: false, message: sync.message ?? "Milestone sync failed." };
      }
      return { ok: true, message: `Added milestone(s) to “${proj.name}”.` };
    }

    if (intent === "add_task") {
      const items = data.task_items.filter((x) => x.title?.trim());
      if (items.length === 0) {
        return { ok: false, message: "No task titles to add." };
      }
      const state = useAppStore.getState();
      const backlogList = state.taskLists.find((tl) => tl.projectId === proj.id && tl.name === "Backlog");
      const taskListId = backlogList?.id ?? "";
      for (const it of items) {
        const title = it.title!.trim();
        const dueDate = (it.due_date ?? "").trim() || "";
        state.addTask({
          projectId: proj.id,
          taskListId,
          title,
          status: "todo",
          priority: normalizeTaskPriority(it.priority),
          dueDate,
          dependencies: [],
        });
      }
      if (dbMode) {
        const sync = await syncProjectChildrenToSupabase(proj.id);
        if (!sync.ok) return { ok: false, message: sync.message ?? "Task sync failed." };
      }
      const titles = items.map((i) => `“${i.title!.trim()}”`).join(", ");
      return {
        ok: true,
        message:
          items.length === 1
            ? `Added task ${titles} to “${proj.name}”.`
            : `Added tasks ${titles} to “${proj.name}”.`,
      };
    }

    if (intent === "add_cost") {
      const v = data.total_cost;
      if (v == null || v <= 0) return { ok: false, message: "Invalid total cost." };
      useAppStore.getState().updateProject(proj.id, { projectPrice: v });
      if (dbMode) {
        const u = await updateProjectInDb(proj.id, { projectPrice: v });
        if (!u.ok) return { ok: false, message: u.message ?? "Failed to update project in database." };
      }
      return { ok: true, message: `Set total cost for “${proj.name}” to ${v.toLocaleString()}.` };
    }

    if (intent === "add_advance_payment") {
      const v = data.advance_payment;
      if (v == null || v <= 0) return { ok: false, message: "Invalid advance payment." };
      useAppStore.getState().updateProject(proj.id, { advancePaymentAmount: v });
      const today = new Date().toISOString().split("T")[0];
      const payId = useAppStore.getState().addPayment({
        projectId: proj.id,
        title: `Advance — ${proj.name}`,
        description: "Recorded from AI assistant",
        amount: v,
        type: "income",
        status: "paid",
        date: today,
      });
      if (dbMode) {
        const row = useAppStore.getState().payments.find((p) => p.id === payId);
        if (row) {
          const ins = await insertProjectIncomePaymentInDb(row, userId);
          if (!ins.ok) {
            return {
              ok: false,
              message: `Advance updated locally but payment row sync failed: ${ins.message ?? "unknown"}`,
            };
          }
          if (ins.appliedId) {
            useAppStore.getState().remapPaymentId(payId, ins.appliedId);
          }
          if (ins.appliedPaymentReferenceId) {
            const finalId = ins.appliedId ?? payId;
            useAppStore.getState().updatePayment(finalId, { paymentReferenceId: ins.appliedPaymentReferenceId });
          }
        }
        const u = await updateProjectInDb(proj.id, { advancePaymentAmount: v });
        if (!u.ok) return { ok: false, message: u.message ?? "Failed to update project in database." };
      }
      return { ok: true, message: `Recorded advance payment ${v.toLocaleString()} for “${proj.name}” (ledger + project).` };
    }

    if (intent === "assign_employee") {
      const { resolved, unknown } = resolveEmployeeNames(data.employees, employees);
      if (unknown.length) {
        return {
          ok: false,
          message: `Unknown employee(s): ${unknown.join(", ")}. Check spelling or add them under Team.`,
        };
      }
      for (const emp of resolved) {
        if (dbMode) {
          const r = await persistAssign(emp, proj.id, true);
          if (!r.ok) return { ok: false, message: r.message };
        } else {
          useAppStore.getState().assignEmployeeToProject(emp.id, proj.id);
        }
      }
      const names = resolved.map((e) => e.name).join(", ");
      return { ok: true, message: `Assigned ${names} to “${proj.name}”.` };
    }

    if (intent === "unassign_employee") {
      const { resolved, unknown } = resolveEmployeeNames(data.employees, employees);
      if (unknown.length) {
        return {
          ok: false,
          message: `Unknown employee(s): ${unknown.join(", ")}. Check spelling or Team list.`,
        };
      }
      const store = useAppStore.getState();
      for (const emp of resolved) {
        if (!emp.assignedProjectIds.includes(proj.id)) {
          return {
            ok: false,
            message: `${emp.name} is not assigned to “${proj.name}”.`,
          };
        }
      }
      for (const emp of resolved) {
        store.removeEmployeeFromProject(emp.id, proj.id);
        if (dbMode) {
          const fresh = useAppStore.getState().employees.find((e) => e.id === emp.id);
          if (fresh) {
            const u = await updateEmployeeInDb(fresh.id, {
              assignedProjectIds: fresh.assignedProjectIds,
              status: fresh.status,
            });
            if (!u.ok) return { ok: false, message: u.message ?? "Failed to update employee in database." };
          }
        }
      }
      const names = resolved.map((e) => e.name).join(", ");
      return { ok: true, message: `Removed ${names} from “${proj.name}”.` };
    }
  }

  return { ok: false, message: "Nothing to execute for this intent." };
}
