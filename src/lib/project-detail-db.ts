import type {
  DigitalReceipt,
  Employee,
  Milestone,
  Payment,
  Project,
  ProjectAttachment,
  Task,
  TaskList,
} from "@/types";
import { useAppStore } from "@/store/useAppStore";
import {
  incrementEmployeeReferenceId,
  incrementPaymentReferenceId,
  peekNextEmployeeReferenceId,
  createPaymentReferenceId,
  createPaymentReferenceIdFromPools,
} from "@/lib/reference-ids";
import { isSupabaseConfigured, supabase } from "@/lib/supabase";

export type ProjectDetailBundle = {
  project: Project;
  taskLists: TaskList[];
  tasks: Task[];
  milestones: Milestone[];
  employees: Employee[];
  /** Owner display name from `profiles` when available */
  ownerName: string | null;
};

function nowIso() {
  return new Date().toISOString();
}

export function newTaskId(): string {
  return `t${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

function mapProjectRow(row: Record<string, unknown>): Project {
  const memberIds = row.member_ids as string[] | undefined;
  return {
    id: String(row.id),
    name: String(row.name ?? ""),
    description: String(row.description ?? ""),
    status: row.status as Project["status"],
    progress: typeof row.progress === "number" ? row.progress : Number(row.progress) || 0,
    startDate: String(row.start_date ?? ""),
    endDate: String(row.end_date ?? ""),
    customerName: row.customer_name != null ? String(row.customer_name) : undefined,
    customerMobile: row.customer_mobile != null ? String(row.customer_mobile) : undefined,
    deliveryDate: row.delivery_date != null ? String(row.delivery_date) : undefined,
    projectPrice:
      row.project_price != null && row.project_price !== ""
        ? Number(row.project_price)
        : undefined,
    advancePaymentAmount:
      row.advance_payment_amount != null && row.advance_payment_amount !== ""
        ? Number(row.advance_payment_amount)
        : undefined,
    advancePaymentEvidence: (row.advance_payment_evidence ?? null) as ProjectAttachment | null,
    proposalDocument: (row.proposal_document ?? null) as ProjectAttachment | null,
    digitalReceipt: row.digital_receipt != null ? (row.digital_receipt as DigitalReceipt) : undefined,
    holdReason: row.hold_reason != null ? String(row.hold_reason) : undefined,
    holdAt: row.hold_at != null ? String(row.hold_at) : undefined,
    ownerId: String(row.owner_id ?? ""),
    memberIds: Array.isArray(memberIds) ? memberIds.map(String) : [],
    createdAt: row.created_at != null ? String(row.created_at) : nowIso(),
    updatedAt: row.updated_at != null ? String(row.updated_at) : nowIso(),
  };
}

function mapTaskListRow(row: Record<string, unknown>): TaskList {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    name: String(row.name ?? ""),
    order: typeof row.sort_order === "number" ? row.sort_order : Number(row.sort_order) || 0,
  };
}

function mapTaskRow(row: Record<string, unknown>): Task {
  const deps = row.dependencies;
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    taskListId: String(row.task_list_id),
    title: String(row.title ?? ""),
    description: row.description != null ? String(row.description) : undefined,
    status: row.status as Task["status"],
    priority: row.priority as Task["priority"],
    assigneeId: row.assignee_id != null ? String(row.assignee_id) : undefined,
    startDate: row.start_date != null ? String(row.start_date) : undefined,
    dueDate: String(row.due_date ?? ""),
    dependencies: Array.isArray(deps) ? deps.map(String) : [],
    estimateHours:
      row.estimate_hours != null && row.estimate_hours !== ""
        ? Number(row.estimate_hours)
        : undefined,
    createdAt: row.created_at != null ? String(row.created_at) : nowIso(),
    updatedAt: row.updated_at != null ? String(row.updated_at) : nowIso(),
  };
}

function mapMilestoneRow(row: Record<string, unknown>): Milestone {
  return {
    id: String(row.id),
    projectId: String(row.project_id),
    title: String(row.title ?? ""),
    dueDate: String(row.due_date ?? ""),
    status: row.status as Milestone["status"],
  };
}

function normalizeEmployeeStatus(v: unknown): Employee["status"] {
  if (v === "hold") return "hold";
  if (v === "active") return "active";
  if (v === "free") return "free";
  return "free";
}

function mapEmployeeRow(row: Record<string, unknown>): Employee {
  const assigned = row.assigned_project_ids;
  return {
    id: String(row.id),
    employeeReferenceId:
      row.employee_reference_id != null ? String(row.employee_reference_id) : undefined,
    name: String(row.name ?? ""),
    email: String(row.email ?? ""),
    phone: String(row.phone ?? ""),
    phoneAlt: row.phone_alt != null ? String(row.phone_alt) : undefined,
    address: row.address != null ? String(row.address) : undefined,
    role: String(row.role ?? ""),
    department: String(row.department ?? ""),
    status: normalizeEmployeeStatus(row.status),
    salary:
      row.salary != null && row.salary !== "" ? Number(row.salary) : undefined,
    joinedAt: String(row.joined_at ?? ""),
    assignedProjectIds: Array.isArray(assigned) ? assigned.map(String) : [],
    idDocument: (row.id_document ?? null) as Employee["idDocument"] | null,
    avatarUrl: row.avatar_url != null ? String(row.avatar_url) : undefined,
  };
}

function taskToRow(t: Task): Record<string, unknown> {
  return {
    id: t.id,
    project_id: t.projectId,
    task_list_id: t.taskListId,
    title: t.title,
    description: t.description ?? null,
    status: t.status,
    priority: t.priority,
    assignee_id: t.assigneeId ?? null,
    start_date: t.startDate ?? null,
    due_date: t.dueDate ?? "",
    dependencies: t.dependencies ?? [],
    estimate_hours: t.estimateHours ?? null,
    created_at: t.createdAt,
    updated_at: t.updatedAt,
  };
}

function taskListToRow(tl: TaskList): Record<string, unknown> {
  return {
    id: tl.id,
    project_id: tl.projectId,
    name: tl.name,
    sort_order: tl.order,
  };
}

function milestoneToRow(m: Milestone): Record<string, unknown> {
  return {
    id: m.id,
    project_id: m.projectId,
    title: m.title,
    due_date: m.dueDate,
    status: m.status,
  };
}

/** Load one project and related rows for the detail page */
export async function fetchProjectDetail(projectId: string): Promise<ProjectDetailBundle | null> {
  if (!isSupabaseConfigured) return null;

  const { data: proj, error: pe } = await supabase.from("projects").select("*").eq("id", projectId).maybeSingle();
  if (pe) {
    console.error(pe);
    return null;
  }
  if (!proj) return null;

  const project = mapProjectRow(proj as Record<string, unknown>);

  const [{ data: ownerRow }, listsRes, tasksRes, msRes, empRes] = await Promise.all([
    supabase.from("profiles").select("full_name").eq("id", project.ownerId).maybeSingle(),
    supabase.from("task_lists").select("*").eq("project_id", projectId).order("sort_order").order("name"),
    supabase.from("tasks").select("*").eq("project_id", projectId),
    supabase.from("milestones").select("*").eq("project_id", projectId).order("due_date"),
    supabase.from("employees").select("*").contains("assigned_project_ids", [projectId]),
  ]);

  const ownerName =
    ownerRow && typeof (ownerRow as { full_name?: string }).full_name === "string"
      ? (ownerRow as { full_name: string }).full_name
      : null;

  if (listsRes.error) console.error(listsRes.error);
  if (tasksRes.error) console.error(tasksRes.error);
  if (msRes.error) console.error(msRes.error);
  if (empRes.error) console.error(empRes.error);

  const taskLists = (listsRes.data ?? []).map((r) => mapTaskListRow(r as Record<string, unknown>)).sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));
  const tasks = (tasksRes.data ?? []).map((r) => mapTaskRow(r as Record<string, unknown>));
  const milestones = (msRes.data ?? []).map((r) => mapMilestoneRow(r as Record<string, unknown>));
  const employees = (empRes.data ?? []).map((r) => mapEmployeeRow(r as Record<string, unknown>));

  return {
    project,
    taskLists,
    tasks,
    milestones,
    employees,
    ownerName,
  };
}

/** Projects owned by / belonging to a workspace profile */
export async function fetchProjectsByProfileId(profileId: string): Promise<Project[]> {
  if (!isSupabaseConfigured) return [];

  const { data, error } = await supabase
    .from("projects")
    .select("*")
    .eq("profile_id", profileId)
    .order("updated_at", { ascending: false });

  if (error) {
    console.error(error);
    return [];
  }

  return (data ?? []).map((row) => mapProjectRow(row as Record<string, unknown>));
}

export async function fetchTasksByProfileId(profileId: string): Promise<Task[]> {
  if (!isSupabaseConfigured) return [];

  const { data: projRows, error: pe } = await supabase.from("projects").select("id").eq("profile_id", profileId);
  if (pe) {
    console.error(pe);
    return [];
  }
  const projectIds = (projRows ?? []).map((r) => String((r as { id: string }).id));
  if (projectIds.length === 0) return [];

  const { data, error } = await supabase
    .from("tasks")
    .select("*")
    .in("project_id", projectIds)
    .order("updated_at", { ascending: false });

  if (error) {
    console.error(error);
    return [];
  }

  return (data ?? []).map((row) => mapTaskRow(row as Record<string, unknown>));
}

/** Tasks assigned to this employee (assignee_id) within workspace projects — EmployeeDetail Work tab. */
export async function fetchTasksByAssigneeAndProfileId(profileId: string, assigneeId: string): Promise<Task[]> {
  if (!isSupabaseConfigured) return [];

  const { data: projRows, error: pe } = await supabase.from("projects").select("id").eq("profile_id", profileId);
  if (pe) {
    console.error(pe);
    return [];
  }
  const projectIds = (projRows ?? []).map((r) => String((r as { id: string }).id));
  if (projectIds.length === 0) return [];

  const { data, error } = await supabase
    .from("tasks")
    .select("*")
    .in("project_id", projectIds)
    .eq("assignee_id", assigneeId)
    .order("updated_at", { ascending: false });

  if (error) {
    console.error(error);
    return [];
  }

  return (data ?? []).map((row) => mapTaskRow(row as Record<string, unknown>));
}

export async function fetchMilestonesByProfileId(profileId: string): Promise<Milestone[]> {
  if (!isSupabaseConfigured) return [];

  const { data: projRows, error: pe } = await supabase.from("projects").select("id").eq("profile_id", profileId);
  if (pe) {
    console.error(pe);
    return [];
  }
  const projectIds = (projRows ?? []).map((r) => String((r as { id: string }).id));
  if (projectIds.length === 0) return [];

  const { data, error } = await supabase
    .from("milestones")
    .select("*")
    .in("project_id", projectIds)
    .order("due_date");

  if (error) {
    console.error(error);
    return [];
  }

  return (data ?? []).map((row) => mapMilestoneRow(row as Record<string, unknown>));
}

function isUuid(value: string): boolean {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value.trim());
}

const MAX_ID_DOCUMENT_CHARS = 400_000;
const MAX_PAYMENT_EVIDENCE_CHARS = 400_000;

function shrinkIdDocumentForDb(a: ProjectAttachment | null | undefined): ProjectAttachment | null {
  if (!a) return null;
  const url = a.dataUrl ?? "";
  if (url.length <= MAX_ID_DOCUMENT_CHARS) return a;
  return {
    ...a,
    dataUrl:
      "data:text/plain;charset=utf-8," +
      encodeURIComponent(
        `[ID document omitted — file too large for database (${Math.round(url.length / 1024)} KB). Re-upload from the employee profile if needed.]`,
      ),
  };
}

function shrinkEvidenceForDb(a: ProjectAttachment | null | undefined): ProjectAttachment | null {
  if (!a) return null;
  const url = a.dataUrl ?? "";
  if (url.length <= MAX_PAYMENT_EVIDENCE_CHARS) return a;
  return {
    ...a,
    dataUrl:
      "data:text/plain;charset=utf-8," +
      encodeURIComponent(
        `[Evidence omitted — file too large for database (${Math.round(url.length / 1024)} KB). Re-upload from the payment or employee profile if needed.]`,
      ),
  };
}

function mapPaymentRow(row: Record<string, unknown>): Payment {
  return {
    id: String(row.id),
    paymentReferenceId:
      row.payment_reference_id != null ? String(row.payment_reference_id) : undefined,
    projectId: String(row.project_id ?? ""),
    title: String(row.title ?? ""),
    description: row.description != null ? String(row.description) : undefined,
    amount: typeof row.amount === "number" ? row.amount : Number(row.amount) || 0,
    type: row.type as Payment["type"],
    status: row.status as Payment["status"],
    date: String(row.date ?? ""),
    employeeId: row.employee_id != null ? String(row.employee_id) : undefined,
    evidence: (row.evidence ?? null) as ProjectAttachment | null,
    createdAt: row.created_at != null ? String(row.created_at) : nowIso(),
  };
}

function paymentToInsertRow(p: Payment): Record<string, unknown> {
  return {
    id: p.id,
    payment_reference_id: p.paymentReferenceId ?? null,
    project_id: p.projectId,
    title: p.title,
    description: p.description ?? null,
    amount: p.amount,
    type: p.type,
    status: p.status,
    date: p.date,
    employee_id: p.employeeId ?? null,
    evidence: shrinkEvidenceForDb(p.evidence),
    created_at: p.createdAt || nowIso(),
  };
}

function employeeToInsertRow(e: Employee, profileId: string): Record<string, unknown> {
  return {
    id: e.id,
    employee_reference_id: e.employeeReferenceId ?? null,
    name: e.name,
    email: e.email,
    phone: e.phone,
    phone_alt: e.phoneAlt ?? null,
    address: e.address ?? null,
    role: e.role,
    department: e.department,
    status: e.status,
    salary: e.salary ?? null,
    joined_at: e.joinedAt,
    assigned_project_ids: e.assignedProjectIds ?? [],
    id_document: shrinkIdDocumentForDb(e.idDocument),
    avatar_url: e.avatarUrl ?? null,
    profile_id: profileId,
    created_at: nowIso(),
    updated_at: nowIso(),
  };
}

function employeeUpdatesToRow(updates: Partial<Employee>): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  if (updates.name !== undefined) row.name = updates.name;
  if (updates.email !== undefined) row.email = updates.email;
  if (updates.phone !== undefined) row.phone = updates.phone;
  if (updates.phoneAlt !== undefined) row.phone_alt = updates.phoneAlt ?? null;
  if (updates.address !== undefined) row.address = updates.address ?? null;
  if (updates.role !== undefined) row.role = updates.role;
  if (updates.department !== undefined) row.department = updates.department;
  if (updates.status !== undefined) row.status = updates.status;
  if (updates.salary !== undefined) row.salary = updates.salary ?? null;
  if (updates.joinedAt !== undefined) row.joined_at = updates.joinedAt;
  if (updates.assignedProjectIds !== undefined) row.assigned_project_ids = updates.assignedProjectIds ?? [];
  if (updates.idDocument !== undefined) row.id_document = shrinkIdDocumentForDb(updates.idDocument);
  if (updates.avatarUrl !== undefined) row.avatar_url = updates.avatarUrl ?? null;
  if (updates.employeeReferenceId !== undefined) row.employee_reference_id = updates.employeeReferenceId ?? null;
  return row;
}

export async function fetchEmployeesByProfileId(profileId: string): Promise<Employee[]> {
  if (!isSupabaseConfigured) return [];

  const { data, error } = await supabase
    .from("employees")
    .select("*")
    .eq("profile_id", profileId)
    .order("name");

  if (error) {
    console.error(error);
    return [];
  }

  return (data ?? []).map((row) => mapEmployeeRow(row as Record<string, unknown>));
}

/**
 * The employee row whose `email` matches the profile’s email (same `profile_id`).
 * Use this when the signed-in user also registered as a team member with the same email.
 * For “all people in my workspace” use `fetchEmployeesByProfileId` instead.
 */
export async function fetchEmployeeMatchingProfileEmail(profileId: string): Promise<Employee | null> {
  if (!isSupabaseConfigured) return null;
  if (!isUuid(profileId)) return null;

  const pid = profileId.trim();
  const { data: prof, error: pe } = await supabase.from("profiles").select("email").eq("id", pid).maybeSingle();
  if (pe) {
    console.error(pe);
    return null;
  }
  if (!prof) return null;
  const want = String((prof as { email: string }).email || "")
    .trim()
    .toLowerCase();
  if (!want) return null;

  const { data: rows, error: ee } = await supabase.from("employees").select("*").eq("profile_id", pid);
  if (ee) {
    console.error(ee);
    return null;
  }
  for (const row of rows ?? []) {
    const e = (row as { email?: string }).email;
    if (String(e || "")
      .trim()
      .toLowerCase() === want) {
      return mapEmployeeRow(row as Record<string, unknown>);
    }
  }
  return null;
}

/** One employee by `id` or `employee_reference_id` (for `/app/employees/:employeeId`). */
export async function fetchEmployeeByIdOrRef(idOrRef: string): Promise<Employee | null> {
  if (!isSupabaseConfigured) return null;

  const { data: byId, error: errId } = await supabase
    .from("employees")
    .select("*")
    .eq("id", idOrRef)
    .maybeSingle();
  if (errId) console.error(errId);
  if (byId) return mapEmployeeRow(byId as Record<string, unknown>);

  const { data: byRef, error: errRef } = await supabase
    .from("employees")
    .select("*")
    .eq("employee_reference_id", idOrRef)
    .maybeSingle();
  if (errRef) console.error(errRef);
  if (!byRef) return null;
  return mapEmployeeRow(byRef as Record<string, unknown>);
}

async function employeeIdTakenGlobally(id: string): Promise<boolean> {
  const { data, error } = await supabase.from("employees").select("id").eq("id", id).maybeSingle();
  if (error) {
    console.error(error);
    return false;
  }
  return Boolean(data);
}

async function employeeReferenceIdTakenGlobally(ref: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("employees")
    .select("id")
    .eq("employee_reference_id", ref)
    .maybeSingle();
  if (error) {
    console.error(error);
    return false;
  }
  return Boolean(data);
}

/** `employee_reference_id` is unique table-wide; compute a free ref using profile rows + existence checks. */
async function resolveUnusedEmployeeReferenceId(profileEmployees: Employee[]): Promise<string> {
  let ref = peekNextEmployeeReferenceId(profileEmployees);
  for (let i = 0; i < 200; i++) {
    if (!(await employeeReferenceIdTakenGlobally(ref))) return ref;
    ref = incrementEmployeeReferenceId(ref);
  }
  return ref;
}

function employeeInsertErrorMessage(error: { message?: string; code?: string }): string {
  if (error.code === "23505" || /duplicate key|unique constraint/i.test(error.message ?? "")) {
    return "That employee reference or id already exists. Try again in a moment.";
  }
  return error.message ?? "Insert failed";
}

function isUniqueViolation(error: { message?: string; code?: string } | null): boolean {
  return Boolean(error && (error.code === "23505" || /duplicate key|unique constraint/i.test(error.message ?? "")));
}

export async function insertEmployeeInDb(
  employee: Employee,
  profileId: string,
): Promise<{ ok: boolean; message?: string; appliedEmployeeReferenceId?: string; appliedId?: string }> {
  if (!isSupabaseConfigured) return { ok: false, message: "Supabase not configured" };
  if (!isUuid(profileId)) {
    return { ok: false, message: "Sign in with a registered account so employees can sync to the database." };
  }

  const pid = profileId.trim();
  const remote = await fetchEmployeesByProfileId(pid);
  const safeRef = await resolveUnusedEmployeeReferenceId(remote);

  let rowId = employee.id;
  if (await employeeIdTakenGlobally(rowId)) {
    rowId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : rowId + "-" + String(Date.now());
  }

  const toInsert: Employee = { ...employee, id: rowId, employeeReferenceId: safeRef };

  const tryInsert = async (row: Employee) => {
    const { error } = await supabase.from("employees").insert(employeeToInsertRow(row, pid));
    return error;
  };

  let error = await tryInsert(toInsert);
  if (isUniqueViolation(error)) {
    const remote2 = await fetchEmployeesByProfileId(pid);
    const safeRef2 = await resolveUnusedEmployeeReferenceId(remote2);
    const newId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : employee.id + "-" + String(Date.now());
    const retryRow: Employee = { ...employee, id: newId, employeeReferenceId: safeRef2 };
    error = await tryInsert(retryRow);
    if (!error) {
      return {
        ok: true,
        appliedEmployeeReferenceId:
          retryRow.employeeReferenceId !== employee.employeeReferenceId ? retryRow.employeeReferenceId : undefined,
        appliedId: retryRow.id !== employee.id ? retryRow.id : undefined,
      };
    }
  }

  if (error) return { ok: false, message: employeeInsertErrorMessage(error) };

  return {
    ok: true,
    appliedEmployeeReferenceId: safeRef !== employee.employeeReferenceId ? safeRef : undefined,
    appliedId: rowId !== employee.id ? rowId : undefined,
  };
}

export async function updateEmployeeInDb(id: string, updates: Partial<Employee>): Promise<{ ok: boolean; message?: string }> {
  if (!isSupabaseConfigured) return { ok: false, message: "Supabase not configured" };

  const row = employeeUpdatesToRow(updates);
  if (Object.keys(row).length === 0) return { ok: true };

  row.updated_at = nowIso();

  const { error } = await supabase.from("employees").update(row).eq("id", id);
  if (error) return { ok: false, message: error.message };
  return { ok: true };
}

export async function deleteEmployeeInDb(id: string): Promise<{ ok: boolean; message?: string }> {
  if (!isSupabaseConfigured) return { ok: false, message: "Supabase not configured" };

  const { error } = await supabase.from("employees").delete().eq("id", id);
  if (error) return { ok: false, message: error.message };
  return { ok: true };
}

function stripEmployeesJoin(row: Record<string, unknown>): Record<string, unknown> {
  const { employees: _j, employee: _e, ...rest } = row;
  return rest;
}

/** Fallback: load ids then `.in` — used if embedded-resource filter is unavailable. */
async function fetchEmployeeExpensePaymentsByProfileIdFallback(profileId: string): Promise<Payment[]> {
  const pid = profileId.trim();
  const { data: emps, error: ee } = await supabase.from("employees").select("id").eq("profile_id", pid);
  if (ee) {
    console.error(ee);
    return [];
  }
  const empIds = (emps ?? []).map((r) => String((r as { id: string }).id));
  if (empIds.length === 0) return [];

  const { data, error } = await supabase
    .from("payments")
    .select("*")
    .eq("type", "expense")
    .not("employee_id", "is", null)
    .in("employee_id", empIds)
    .order("date", { ascending: false });

  if (error) {
    console.error(error);
    return [];
  }

  return (data ?? []).map((row) => mapPaymentRow(row as Record<string, unknown>));
}

/**
 * All expense payments tied to employees in this workspace (`employees.profile_id`).
 * Uses an inner join so rows load even when id-list filtering would fail or be empty.
 */
export async function fetchEmployeeExpensePaymentsByProfileId(profileId: string): Promise<Payment[]> {
  if (!isSupabaseConfigured) return [];
  if (!isUuid(profileId)) return [];

  const pid = profileId.trim();

  const { data, error } = await supabase
    .from("payments")
    .select(
      `
      *,
      employees!inner (
        profile_id
      )
    `,
    )
    .eq("type", "expense")
    .not("employee_id", "is", null)
    .eq("employees.profile_id", pid)
    .order("date", { ascending: false });

  if (error) {
    console.warn("fetchEmployeeExpensePaymentsByProfileId join failed, using fallback:", error.message);
    return fetchEmployeeExpensePaymentsByProfileIdFallback(pid);
  }

  return (data ?? []).map((row) => mapPaymentRow(stripEmployeesJoin(row as Record<string, unknown>) as Record<string, unknown>));
}

/** All payments for projects owned by this profile (income + expense). */
export async function fetchPaymentsByProfileId(profileId: string): Promise<Payment[]> {
  if (!isSupabaseConfigured) return [];
  if (!isUuid(profileId)) return [];
  const pid = profileId.trim();
  const { data: projs, error: pe } = await supabase.from("projects").select("id").eq("profile_id", pid);
  if (pe || !projs?.length) return [];
  const ids = (projs as { id: string }[]).map((r) => r.id);
  const { data, error } = await supabase.from("payments").select("*").in("project_id", ids);
  if (error) {
    console.warn("fetchPaymentsByProfileId:", error.message);
    return [];
  }
  return (data ?? []).map((row) => mapPaymentRow(row as Record<string, unknown>));
}

/** Insert payment linked to a project without requiring an employee row. */
export async function insertProjectIncomePaymentInDb(
  payment: Payment,
  profileId: string,
): Promise<{ ok: boolean; message?: string; appliedPaymentReferenceId?: string; appliedId?: string }> {
  if (!isSupabaseConfigured) return { ok: false, message: "Supabase not configured" };
  if (!isUuid(profileId)) {
    return { ok: false, message: "Sign in with a registered account to sync payments." };
  }
  const pid = profileId.trim();

  const { data: projRow, error: projErr } = await supabase
    .from("projects")
    .select("id")
    .eq("id", payment.projectId)
    .eq("profile_id", pid)
    .maybeSingle();
  if (projErr || !projRow) {
    return { ok: false, message: projErr?.message ?? "Project not found for this workspace." };
  }

  const remote = await fetchPaymentsByProfileId(pid);
  const local = useAppStore.getState().payments;
  const safeRef = createPaymentReferenceIdFromPools(remote, local);

  let rowId = payment.id;
  if (await paymentIdTakenGlobally(rowId)) {
    rowId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${payment.id}-${Date.now()}`;
  }

  const toInsert: Payment = {
    ...payment,
    id: rowId,
    paymentReferenceId: safeRef,
  };

  const tryInsert = async (row: Payment) => {
    const { error } = await supabase.from("payments").insert(paymentToInsertRow(row));
    return error;
  };

  let error = await tryInsert(toInsert);
  if (isUniquePaymentError(error)) {
    const remote2 = await fetchPaymentsByProfileId(pid);
    const local2 = useAppStore.getState().payments;
    const safeRef2 = createPaymentReferenceIdFromPools(remote2, local2);
    const newId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${payment.id}-${Date.now()}`;
    const retryRow: Payment = { ...payment, id: newId, paymentReferenceId: safeRef2 };
    error = await tryInsert(retryRow);
    if (!error) {
      return {
        ok: true,
        appliedPaymentReferenceId:
          retryRow.paymentReferenceId !== payment.paymentReferenceId ? retryRow.paymentReferenceId : undefined,
        appliedId: retryRow.id !== payment.id ? retryRow.id : undefined,
      };
    }
  }

  if (error) return { ok: false, message: error.message ?? "Insert failed" };

  return {
    ok: true,
    appliedPaymentReferenceId: safeRef !== payment.paymentReferenceId ? safeRef : undefined,
    appliedId: rowId !== payment.id ? rowId : undefined,
  };
}

async function paymentIdTakenGlobally(id: string): Promise<boolean> {
  const { data, error } = await supabase.from("payments").select("id").eq("id", id).maybeSingle();
  if (error) {
    console.error(error);
    return false;
  }
  return Boolean(data);
}

async function paymentReferenceIdTakenGlobally(ref: string): Promise<boolean> {
  const { data, error } = await supabase
    .from("payments")
    .select("id")
    .eq("payment_reference_id", ref)
    .maybeSingle();
  if (error) {
    console.error(error);
    return false;
  }
  return Boolean(data);
}

async function resolveUnusedPaymentReferenceId(profilePayments: Payment[]): Promise<string> {
  let ref = createPaymentReferenceId(profilePayments);
  for (let i = 0; i < 200; i++) {
    if (!(await paymentReferenceIdTakenGlobally(ref))) return ref;
    ref = incrementPaymentReferenceId(ref);
  }
  return ref;
}

function isUniquePaymentError(error: { message?: string; code?: string } | null): boolean {
  return Boolean(error && (error.code === "23505" || /duplicate key|unique constraint/i.test(error.message ?? "")));
}

export async function insertPaymentInDb(
  payment: Payment,
  profileId: string,
): Promise<{ ok: boolean; message?: string; appliedPaymentReferenceId?: string; appliedId?: string }> {
  if (!isSupabaseConfigured) return { ok: false, message: "Supabase not configured" };
  if (!isUuid(profileId)) {
    return { ok: false, message: "Sign in with a registered account to sync payments." };
  }
  if (!payment.employeeId) {
    return { ok: false, message: "Employee-linked payment is required." };
  }

  const pid = profileId.trim();

  const { data: empRow, error: empErr } = await supabase
    .from("employees")
    .select("id")
    .eq("id", payment.employeeId)
    .eq("profile_id", pid)
    .maybeSingle();
  if (empErr || !empRow) {
    return { ok: false, message: empErr?.message ?? "Employee not found for this workspace." };
  }

  const { data: projRow, error: projErr } = await supabase
    .from("projects")
    .select("id")
    .eq("id", payment.projectId)
    .eq("profile_id", pid)
    .maybeSingle();
  if (projErr || !projRow) {
    return { ok: false, message: projErr?.message ?? "Project not found — assign the employee to a project or create one first." };
  }

  const remote = await fetchEmployeeExpensePaymentsByProfileId(pid);
  const safeRef = await resolveUnusedPaymentReferenceId(remote);

  let rowId = payment.id;
  if (await paymentIdTakenGlobally(rowId)) {
    rowId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${payment.id}-${Date.now()}`;
  }

  const toInsert: Payment = {
    ...payment,
    id: rowId,
    paymentReferenceId: safeRef,
  };

  const tryInsert = async (row: Payment) => {
    const { error } = await supabase.from("payments").insert(paymentToInsertRow(row));
    return error;
  };

  let error = await tryInsert(toInsert);
  if (isUniquePaymentError(error)) {
    const remote2 = await fetchEmployeeExpensePaymentsByProfileId(pid);
    const safeRef2 = await resolveUnusedPaymentReferenceId(remote2);
    const newId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${payment.id}-${Date.now()}`;
    const retryRow: Payment = { ...payment, id: newId, paymentReferenceId: safeRef2 };
    error = await tryInsert(retryRow);
    if (!error) {
      return {
        ok: true,
        appliedPaymentReferenceId:
          retryRow.paymentReferenceId !== payment.paymentReferenceId ? retryRow.paymentReferenceId : undefined,
        appliedId: retryRow.id !== payment.id ? retryRow.id : undefined,
      };
    }
  }

  if (error) return { ok: false, message: error.message ?? "Insert failed" };

  return {
    ok: true,
    appliedPaymentReferenceId: safeRef !== payment.paymentReferenceId ? safeRef : undefined,
    appliedId: rowId !== payment.id ? rowId : undefined,
  };
}

function paymentUpdatesToRow(updates: Partial<Payment>): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  if (updates.projectId !== undefined) row.project_id = updates.projectId;
  if (updates.title !== undefined) row.title = updates.title;
  if (updates.description !== undefined) row.description = updates.description ?? null;
  if (updates.amount !== undefined) row.amount = updates.amount;
  if (updates.type !== undefined) row.type = updates.type;
  if (updates.status !== undefined) row.status = updates.status;
  if (updates.date !== undefined) row.date = updates.date;
  if (updates.employeeId !== undefined) row.employee_id = updates.employeeId ?? null;
  if (updates.paymentReferenceId !== undefined) row.payment_reference_id = updates.paymentReferenceId ?? null;
  if (updates.evidence !== undefined) row.evidence = shrinkEvidenceForDb(updates.evidence);
  return row;
}

export async function updatePaymentInDb(id: string, updates: Partial<Payment>): Promise<{ ok: boolean; message?: string }> {
  if (!isSupabaseConfigured) return { ok: false, message: "Supabase not configured" };

  const row = paymentUpdatesToRow(updates);
  if (Object.keys(row).length === 0) return { ok: true };

  const { error } = await supabase.from("payments").update(row).eq("id", id);
  if (error) return { ok: false, message: error.message };
  return { ok: true };
}

function projectUpdatesToRow(updates: Partial<Project>): Record<string, unknown> {
  const row: Record<string, unknown> = {};
  if (updates.name !== undefined) row.name = updates.name;
  if (updates.description !== undefined) row.description = updates.description;
  if (updates.status !== undefined) row.status = updates.status;
  if (updates.progress !== undefined) row.progress = updates.progress;
  if (updates.startDate !== undefined) row.start_date = updates.startDate;
  if (updates.endDate !== undefined) row.end_date = updates.endDate;
  if (updates.customerName !== undefined) row.customer_name = updates.customerName ?? null;
  if (updates.customerMobile !== undefined) row.customer_mobile = updates.customerMobile ?? null;
  if (updates.deliveryDate !== undefined) row.delivery_date = updates.deliveryDate ?? null;
  if (updates.projectPrice !== undefined) row.project_price = updates.projectPrice ?? null;
  if (updates.advancePaymentAmount !== undefined) row.advance_payment_amount = updates.advancePaymentAmount ?? null;
  if (updates.advancePaymentEvidence !== undefined) row.advance_payment_evidence = updates.advancePaymentEvidence;
  if (updates.proposalDocument !== undefined) row.proposal_document = updates.proposalDocument;
  if (updates.digitalReceipt !== undefined) row.digital_receipt = updates.digitalReceipt ?? null;
  if (updates.holdReason !== undefined) row.hold_reason = updates.holdReason ?? null;
  if (updates.holdAt !== undefined) row.hold_at = updates.holdAt ?? null;
  if (updates.ownerId !== undefined) row.owner_id = updates.ownerId;
  if (updates.memberIds !== undefined) row.member_ids = updates.memberIds;
  row.updated_at = nowIso();
  return row;
}

export async function updateProjectInDb(id: string, updates: Partial<Project>): Promise<{ ok: boolean; message?: string }> {
  if (!isSupabaseConfigured) return { ok: false, message: "Supabase not configured" };

  const row = projectUpdatesToRow(updates);
  if (Object.keys(row).length === 0) return { ok: true };

  const { error } = await supabase.from("projects").update(row).eq("id", id);
  if (error) return { ok: false, message: error.message };
  return { ok: true };
}

export async function insertTaskInDb(task: Task): Promise<{ ok: boolean; message?: string }> {
  if (!isSupabaseConfigured) return { ok: false, message: "Supabase not configured" };

  const { error } = await supabase.from("tasks").insert(taskToRow(task));
  if (error) return { ok: false, message: error.message };
  return { ok: true };
}

export async function updateTaskInDb(id: string, updates: Partial<Task>): Promise<{ ok: boolean; message?: string }> {
  if (!isSupabaseConfigured) return { ok: false, message: "Supabase not configured" };

  const row: Record<string, unknown> = {};
  if (updates.projectId !== undefined) row.project_id = updates.projectId;
  if (updates.taskListId !== undefined) row.task_list_id = updates.taskListId;
  if (updates.title !== undefined) row.title = updates.title;
  if (updates.description !== undefined) row.description = updates.description ?? null;
  if (updates.status !== undefined) row.status = updates.status;
  if (updates.priority !== undefined) row.priority = updates.priority;
  if (updates.assigneeId !== undefined) row.assignee_id = updates.assigneeId ?? null;
  if (updates.startDate !== undefined) row.start_date = updates.startDate ?? null;
  if (updates.dueDate !== undefined) row.due_date = updates.dueDate ?? "";
  if (updates.dependencies !== undefined) row.dependencies = updates.dependencies ?? [];
  if (updates.estimateHours !== undefined) row.estimate_hours = updates.estimateHours ?? null;
  row.updated_at = nowIso();

  const { error } = await supabase.from("tasks").update(row).eq("id", id);
  if (error) return { ok: false, message: error.message };
  return { ok: true };
}

export async function deleteTaskInDb(id: string): Promise<{ ok: boolean; message?: string }> {
  if (!isSupabaseConfigured) return { ok: false, message: "Supabase not configured" };

  const { error } = await supabase.from("tasks").delete().eq("id", id);
  if (error) return { ok: false, message: error.message };
  return { ok: true };
}

/**
 * After `insertProjectRecord`, push task lists, tasks, and milestones from the local store
 * so the cloud DB matches the wizard result.
 */
export async function syncProjectChildrenToSupabase(projectId: string): Promise<{ ok: boolean; message?: string }> {
  if (!isSupabaseConfigured) return { ok: true };

  const state = useAppStore.getState();
  const lists = state.taskLists.filter((tl) => tl.projectId === projectId);
  const projectTasks = state.tasks.filter((t) => t.projectId === projectId);
  const projectMilestones = state.milestones.filter((m) => m.projectId === projectId);

  if (lists.length === 0) return { ok: true };

  const listRows = lists.map((l) => taskListToRow(l));
  const { error: e1 } = await supabase.from("task_lists").upsert(listRows, { onConflict: "id" });
  if (e1) return { ok: false, message: e1.message };

  if (projectTasks.length > 0) {
    const taskRows = projectTasks.map((t) => taskToRow(t));
    const { error: e2 } = await supabase.from("tasks").upsert(taskRows, { onConflict: "id" });
    if (e2) return { ok: false, message: e2.message };
  }

  if (projectMilestones.length > 0) {
    const msRows = projectMilestones.map((m) => milestoneToRow(m));
    const { error: e3 } = await supabase.from("milestones").upsert(msRows, { onConflict: "id" });
    if (e3) return { ok: false, message: e3.message };
  }

  return { ok: true };
}
