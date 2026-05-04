/**
 * Tool router: maps extraction intent → canonical tool, runs real app/DB logic,
 * returns a strict {@link ToolExecutionResult} for grounded assistant replies.
 */
import type { AiCommandExtraction, AiCommandIntent } from "@/lib/chat-action-schema";
import type { Employee, Milestone, Project, Task } from "@/types";
import type { ProjectAttachment } from "@/types";
import type { AiToolName, ToolExecutionResult } from "@/lib/ai-tools/types";
import { intentToToolName } from "@/lib/ai-tools/intent-to-tool";
import { executeChatCommand, findProjectByTarget, type ExecuteChatCommandResult } from "@/lib/chat-action-executor";
import { useAppStore } from "@/store/useAppStore";
import { insertEmployeeInDb, updateProjectInDb } from "@/lib/project-detail-db";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";
import { z } from "zod";
import {
  uploadEmployeeAvatarFromDataUrl,
  uploadEmployeeIdFromDataUrl,
} from "@/lib/storage/uploadEmployeeFile";

const STORAGE_BUCKET = "projectai";

export type ToolRunContext = {
  intent: AiCommandIntent;
  data: AiCommandExtraction;
  userId: string;
  dbMode: boolean;
  projects: Project[];
  employees: Employee[];
  tasks: Task[];
  milestones: Milestone[];
  /** First composer file (legacy). */
  attachment?: { name: string; mimeType: string; dataUrl: string } | null;
  /** All composer files for this turn (e.g. portrait + ID). */
  attachments?: { name: string; mimeType: string; dataUrl: string }[] | null;
};

function devToolLog(...args: unknown[]) {
  if (import.meta.env.DEV) {
    // eslint-disable-next-line no-console
    console.log("[ai-tool-exec]", ...args);
  }
}

function mapLegacyToTool(tool: AiToolName, r: ExecuteChatCommandResult): ToolExecutionResult {
  const data = r.ok
    ? {
        createdProjectId: r.createdProjectId,
        raw: { legacyOk: true },
      }
    : null;
  return {
    success: r.ok,
    data,
    error: r.ok ? null : r.message,
    tool,
    state: r.ok ? "success" : "failed",
    message: r.message,
  };
}

function dataUrlToBytes(dataUrl: string): { mime: string; bytes: Uint8Array } | null {
  const m = /^data:([^;]+);base64,(.*)$/s.exec(dataUrl);
  if (!m) return null;
  const mime = m[1] || "application/octet-stream";
  try {
    const bin = atob(m[2]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return { mime, bytes };
  } catch {
    return null;
  }
}

function safeFileBase(name: string): string {
  return name.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 80) || "file";
}

async function runGenerateGantt(ctx: ToolRunContext, tool: AiToolName): Promise<ToolExecutionResult> {
  const proj = findProjectByTarget(ctx.data.target_project, ctx.projects);
  if (!proj) {
    return {
      success: false,
      data: null,
      error: "Project not found",
      tool,
      state: "failed",
      message: `No project matched “${ctx.data.target_project ?? ""}”.`,
    };
  }
  const tasks = ctx.tasks.filter((t) => t.projectId === proj.id);
  const gantt = tasks.map((t) => ({
    id: t.id,
    title: t.title,
    startDate: t.startDate ?? null,
    dueDate: t.dueDate,
    status: t.status,
    priority: t.priority,
  }));
  devToolLog("generate_gantt rows", gantt.length);
  return {
    success: true,
    data: { projectId: proj.id, gantt: { projectName: proj.name, tasks: gantt } },
    error: null,
    tool,
    state: "success",
    message: `Loaded ${gantt.length} task(s) with dates for “${proj.name}”. Use the Gantt page to view the chart — here is the timeline data only.`,
  };
}

async function runGetProjectOverview(ctx: ToolRunContext, tool: AiToolName): Promise<ToolExecutionResult> {
  const proj = findProjectByTarget(ctx.data.target_project, ctx.projects);
  if (!proj) {
    return {
      success: false,
      data: null,
      error: "Project not found",
      tool,
      state: "failed",
      message: `No project matched “${ctx.data.target_project ?? ""}”.`,
    };
  }
  const tasks = ctx.tasks.filter((t) => t.projectId === proj.id);
  const miles = ctx.milestones.filter((m) => m.projectId === proj.id);
  const overview = {
    projectName: proj.name,
    status: proj.status,
    startDate: proj.startDate,
    endDate: proj.endDate,
    projectPrice: proj.projectPrice ?? null,
    advancePaymentAmount: proj.advancePaymentAmount ?? null,
    taskCount: tasks.length,
    milestoneCount: miles.length,
    openTasks: tasks.filter((t) => t.status !== "done").length,
    milestones: miles.slice(0, 8).map((m) => ({ title: m.title, dueDate: m.dueDate, status: m.status })),
  };
  devToolLog("get_project_overview", overview);
  return {
    success: true,
    data: { projectId: proj.id, overview },
    error: null,
    tool,
    state: "success",
    message: `Fetched live overview for “${proj.name}”: ${overview.taskCount} tasks (${overview.openTasks} open), ${overview.milestoneCount} milestones.`,
  };
}

async function runAddTeamMember(ctx: ToolRunContext, tool: AiToolName): Promise<ToolExecutionResult> {
  const fullName =
    ctx.data.employees.find((e) => e.trim())?.trim() ||
    ctx.data.description?.trim() ||
    "";
  const bodyIn = {
    name: fullName,
    email: ctx.data.employee_email ?? "",
    phone: ctx.data.employee_phone ?? "",
    phoneAlt: ctx.data.employee_phone_secondary ?? undefined,
    role: ctx.data.employee_role ?? "",
    department: ctx.data.employee_department?.trim() || "General",
    address: ctx.data.employee_address ?? undefined,
    salary:
      ctx.data.employee_monthly_salary != null && Number.isFinite(ctx.data.employee_monthly_salary)
        ? ctx.data.employee_monthly_salary
        : undefined,
  };

  const parsed = z
    .object({
      name: z.string().min(1, "Full name is required"),
      email: z.string().email("Valid email is required"),
      phone: z.string().min(5, "Primary phone / mobile is required"),
      phoneAlt: z.string().optional(),
      role: z.string().min(1, "Role / job title is required"),
      department: z.string().min(1).default("General"),
      address: z.string().optional(),
      salary: z.number().finite().nonnegative().optional(),
    })
    .safeParse(bodyIn);

  if (!parsed.success) {
    const msg = parsed.error.issues.map((e) => e.message).join("; ");
    return {
      success: false,
      data: null,
      error: msg,
      tool,
      state: "failed",
      message: `I could not create the employee yet: ${msg}`,
    };
  }
  const b = parsed.data;

  const seen = new Set<string>();
  const list: { name: string; mimeType: string; dataUrl: string }[] = [];
  for (const a of [...(ctx.attachments ?? []), ...(ctx.attachment ? [ctx.attachment] : [])]) {
    const k = `${a.name}|${a.mimeType}|${a.dataUrl.length}`;
    if (seen.has(k)) continue;
    seen.add(k);
    list.push(a);
  }
  const byMime = (pred: (m: string) => boolean) =>
    list.filter((a) => pred((a.mimeType || "").toLowerCase()));
  const images = byMime((m) => m.startsWith("image/"));
  const pdfs = byMime((m) => m.includes("pdf"));
  const avatarSrc = images[0] ?? null;
  const idSrc = pdfs[0] ?? images[1] ?? null;

  const store = useAppStore.getState();
  const localId = store.addEmployee(
    {
      name: b.name,
      email: b.email,
      phone: b.phone,
      phoneAlt: b.phoneAlt?.trim() || undefined,
      address: b.address?.trim() || undefined,
      role: b.role,
      department: b.department,
      status: "free",
      salary: b.salary,
      joinedAt: new Date().toISOString().split("T")[0],
      assignedProjectIds: [],
    },
    { existingEmployeesForNextRef: [...store.employees, ...ctx.employees] },
  );

  let created = useAppStore.getState().employees.find((e) => e.id === localId);
  if (!created) {
    return {
      success: false,
      data: null,
      error: "Store did not contain new employee",
      tool,
      state: "failed",
      message: "Employee was not created in the local store.",
    };
  }

  let avatarUrl: string | undefined;
  let idDocument: ProjectAttachment | null = null;

  const canUseStorage = ctx.dbMode && isSupabaseConfigured && ctx.userId;

  if (canUseStorage && avatarSrc) {
    const up = await uploadEmployeeAvatarFromDataUrl(
      ctx.userId,
      created.id,
      avatarSrc.name,
      avatarSrc.mimeType,
      avatarSrc.dataUrl,
    );
    if (!up.ok) {
      store.deleteEmployee(created.id);
      return {
        success: false,
        data: null,
        error: up.message,
        tool,
        state: "failed",
        message: up.message,
      };
    }
    avatarUrl = up.publicUrl;
  } else if (avatarSrc && avatarSrc.dataUrl.length < 120_000) {
    avatarUrl = avatarSrc.dataUrl;
  }

  if (canUseStorage && idSrc) {
    const up = await uploadEmployeeIdFromDataUrl(
      ctx.userId,
      created.id,
      idSrc.name,
      idSrc.mimeType,
      idSrc.dataUrl,
    );
    if (!up.ok) {
      store.deleteEmployee(created.id);
      return {
        success: false,
        data: null,
        error: up.message,
        tool,
        state: "failed",
        message: up.message,
      };
    }
    idDocument = {
      name: idSrc.name,
      mimeType: idSrc.mimeType,
      size: 0,
      dataUrl: up.publicUrl,
    };
  } else if (idSrc && idSrc.dataUrl.length < 350_000) {
    idDocument = {
      name: idSrc.name,
      mimeType: idSrc.mimeType,
      size: idSrc.dataUrl.length,
      dataUrl: idSrc.dataUrl,
    };
  }

  if (avatarUrl || idDocument) {
    store.updateEmployee(created.id, { ...(avatarUrl ? { avatarUrl } : {}), ...(idDocument ? { idDocument } : {}) });
    created = useAppStore.getState().employees.find((e) => e.id === created!.id)!;
  }

  if (ctx.dbMode) {
    const ins = await insertEmployeeInDb(created, ctx.userId);
    devToolLog("insertEmployeeInDb", ins);
    if (!ins.ok) {
      store.deleteEmployee(created.id);
      return {
        success: false,
        data: { raw: { localEmployeeId: localId } },
        error: ins.message ?? "Database insert failed",
        tool,
        state: "failed",
        message: `Database insert failed: ${ins.message ?? "unknown error"}.`,
      };
    }
    if (ins.appliedId && ins.appliedId !== created.id) {
      store.remapEmployeeId(created.id, ins.appliedId);
    }
    const finalEmp = useAppStore.getState().employees.find((e) => e.id === (ins.appliedId ?? created.id));
    return {
      success: true,
      data: { raw: { employeeId: finalEmp?.id, employeeReferenceId: finalEmp?.employeeReferenceId } },
      error: null,
      tool,
      state: "success",
      message: `Added **${b.name}** as ${b.role} (${b.email}). They are **Free** until assigned to a project.`,
    };
  }

  return {
    success: true,
    data: { raw: { employeeId: created.id } },
    error: null,
    tool,
    state: "success",
    message: `Added **${b.name}** locally as ${b.role}. Sign in with Supabase to sync hires to the cloud.`,
  };
}

async function runUploadAttachment(ctx: ToolRunContext, tool: AiToolName): Promise<ToolExecutionResult> {
  if (!ctx.attachment?.dataUrl) {
    return {
      success: false,
      data: null,
      error: null,
      tool,
      state: "not_implemented",
      message:
        "I understand what you want, but that feature is not implemented yet for text-only messages. Add a file from the chat composer to attach it to a project.",
    };
  }
  const proj = findProjectByTarget(ctx.data.target_project, ctx.projects);
  if (!ctx.data.target_project?.trim() || !proj) {
    return {
      success: false,
      data: null,
      error: "Target project required",
      tool,
      state: "failed",
      message: "Which project should receive the attachment? Name the project.",
    };
  }
  const parsed = dataUrlToBytes(ctx.attachment.dataUrl);
  if (!parsed) {
    return {
      success: false,
      data: null,
      error: "Invalid file data",
      tool,
      state: "failed",
      message: "The attachment could not be read. Try a smaller file or re-upload.",
    };
  }
  const base = safeFileBase(ctx.attachment.name);
  const extGuess = base.includes(".") ? base.split(".").pop() || "bin" : "bin";
  // Must stay under `profile/` — storage RLS in sql/storage-projectai-profile.sql only allows `profile/%`.
  const path = `profile/${ctx.userId}/projects/${proj.id}/${Date.now()}-${base}`;

  const att: ProjectAttachment = {
    name: ctx.attachment.name,
    mimeType: ctx.attachment.mimeType || parsed.mime,
    size: parsed.bytes.length,
    dataUrl: ctx.attachment.dataUrl,
  };

  useAppStore.getState().updateProject(proj.id, { proposalDocument: att });

  if (ctx.dbMode && isSupabaseConfigured) {
    const { error } = await supabase.storage.from(STORAGE_BUCKET).upload(path, parsed.bytes, {
      contentType: att.mimeType,
      upsert: true,
    });
    devToolLog("storage.upload", path, error);
    if (error) {
      return {
        success: false,
        data: { projectId: proj.id, raw: { storageError: error.message } },
        error: error.message,
        tool,
        state: "failed",
        message: `I tried uploading the file, but storage failed: ${error.message}`,
      };
    }
    const u = await updateProjectInDb(proj.id, { proposalDocument: att });
    if (!u.ok) {
      return {
        success: false,
        data: { storagePath: path, projectId: proj.id },
        error: u.message,
        tool,
        state: "failed",
        message: `File uploaded to storage, but updating the project record failed: ${u.message ?? "unknown"}.`,
      };
    }
    return {
      success: true,
      data: { projectId: proj.id, storagePath: path },
      error: null,
      tool,
      state: "success",
      message: `Uploaded “${ctx.attachment.name}” to project “${proj.name}” (Supabase storage + project record).`,
    };
  }

  return {
    success: true,
    data: { projectId: proj.id },
    error: null,
    tool,
    state: "success",
    message: `Saved “${ctx.attachment.name}” on project “${proj.name}” locally (sign in with Supabase to sync storage).`,
  };
}

/**
 * Runs the tool for the validated intent. Returns `null` when intent is `unknown` (no tool run).
 */
export async function runToolExecution(ctx: ToolRunContext): Promise<ToolExecutionResult | null> {
  if (ctx.intent === "unknown") return null;

  const tool = intentToToolName(ctx.intent);
  if (import.meta.env.DEV) {
    // eslint-disable-next-line no-console
    console.log("[ai-tool] selected tool:", tool, "| intent:", ctx.intent);
  }

  switch (ctx.intent) {
    case "generate_gantt":
      return runGenerateGantt(ctx, tool);
    case "get_project_overview":
      return runGetProjectOverview(ctx, tool);
    case "add_team_member":
      return runAddTeamMember(ctx, tool);
    case "upload_attachment":
      return runUploadAttachment(ctx, tool);
    default: {
      const legacy = await executeChatCommand({
        intent: ctx.intent,
        data: ctx.data,
        userId: ctx.userId,
        dbMode: ctx.dbMode,
        projects: ctx.projects,
        employees: ctx.employees,
      });
      devToolLog("legacy executeChatCommand result:", legacy);
      if (import.meta.env.DEV) {
        // eslint-disable-next-line no-console
        console.log("[ai-tool] DB/store outcome:", legacy.ok ? "success" : "failed", legacy.message);
      }
      return mapLegacyToTool(tool, legacy);
    }
  }
}

export function toolExecutionToLegacyResult(
  te: ToolExecutionResult | null | undefined,
): ExecuteChatCommandResult | undefined {
  if (!te) return undefined;
  const createdProjectId = te.data?.createdProjectId;
  if (te.success) {
    return { ok: true, message: te.message, createdProjectId };
  }
  return { ok: false, message: te.error ?? te.message };
}
