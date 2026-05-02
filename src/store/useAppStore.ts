import { create } from "zustand";
import { persist } from "zustand/middleware";
import type {
  Project,
  Task,
  TaskList,
  Member,
  Milestone,
  User,
  UserOrganization,
  ChatMessage,
  ChatAction,
  Employee,
  Payment,
  ProjectAttachment,
} from "@/types";
import { createPaymentReferenceId, peekNextEmployeeReferenceId } from "@/lib/reference-ids";
import { peekNextProjectReferenceId } from "@/lib/peek-next-project-id";
import { findEmployeeSalaryPaymentForMonth } from "@/lib/employee-salary-payment";
import type { ChatPendingAiAction } from "@/lib/chat-action-schema";
import { isSupabaseConfigured } from "@/lib/supabase";

interface AppState {
  // Auth
  isAuthenticated: boolean;
  user: User | null;
  login: (
    email: string,
    password: string,
    profile?: {
      userId?: string;
      name?: string;
      organization?: UserOrganization;
    },
  ) => void;
  logout: () => void;

  // UI
  selectedProjectId: string | null;
  /** Supabase-backed Home chat thread (`chat_conversations.id`), when using DB conversations. */
  selectedChatConversationId: string | null;
  setSelectedChatConversationId: (id: string | null) => void;
  sidebarCollapsed: boolean;
  setSelectedProject: (id: string | null) => void;
  toggleSidebar: () => void;
  setSidebarCollapsed: (collapsed: boolean) => void;

  /** Multi-turn AI command extraction for Home chat (not persisted). */
  chatPendingAiAction: ChatPendingAiAction | null;
  setChatPendingAiAction: (v: ChatPendingAiAction | null) => void;
  reassignChatMessagesProjectId: (fromId: string, toId: string) => void;
  /** Upsert employee row after remote-only updates (e.g. chat assign in DB mode). */
  mergeEmployeeRow: (employee: Employee) => void;

  // Data
  users: User[];
  projects: Project[];
  tasks: Task[];
  taskLists: TaskList[];
  members: Member[];
  milestones: Milestone[];
  chatMessages: ChatMessage[];
  employees: Employee[];
  payments: Payment[];

  // CRUD
  addProject: (
    project: Omit<Project, "id" | "createdAt" | "updatedAt" | "progress">,
    options?: { existingProjectsForNextRef?: Project[] },
  ) => string;
  updateProject: (id: string, updates: Partial<Project>) => void;
  /** Removes project and its tasks, lists, milestones, chat, and payments for that project. */
  deleteProject: (id: string) => void;
  addTask: (task: Omit<Task, "id" | "createdAt" | "updatedAt">) => string;
  updateTask: (id: string, updates: Partial<Task>) => void;
  deleteTask: (id: string) => void;
  addMilestone: (milestone: Omit<Milestone, "id">) => string;
  updateMilestone: (id: string, updates: Partial<Milestone>) => void;
  addChatMessage: (msg: Omit<ChatMessage, "id">) => void;
  applyChatAction: (messageId: string, actionId: string) => void;
  /**
   * Run task/milestone mutations for a chat action; optionally skip updating `chatMessages`
   * (caller persists applied state elsewhere, e.g. Supabase thread).
   */
  applyChatActionForMessage: (
    msg: ChatMessage,
    actionId: string,
    opts: { taskProjectId: string; persistAppliedToStore?: boolean; syncProjectToSupabase?: boolean },
  ) => void;
  addMemberToProject: (projectId: string, userId: string) => void;
  removeMemberFromProject: (projectId: string, userId: string) => void;

  // Employee CRUD
  addEmployee: (
    employee: Omit<Employee, "id">,
    options?: { existingEmployeesForNextRef?: Employee[] },
  ) => string;
  updateEmployee: (id: string, updates: Partial<Employee>) => void;
  /** Point tasks/payments at `toId` when DB forces a new primary key during sync. */
  remapEmployeeId: (fromId: string, toId: string) => void;
  deleteEmployee: (id: string) => void;
  assignEmployeeToProject: (employeeId: string, projectId: string) => void;
  removeEmployeeFromProject: (employeeId: string, projectId: string) => void;

  // Payment CRUD
  addPayment: (payment: Omit<Payment, "id" | "createdAt">) => string;
  /**
   * Salary / payroll expense: always `type: expense`. One ledger row per employee per month
   * (updates in place so payment reference ID stays stable).
   */
  recordEmployeeSalaryExpense: (args: {
    employeeId: string;
    projectId: string;
    month: string;
    amount: number;
    date: string;
    title: string;
    description: string;
    status: Payment["status"];
    evidence: ProjectAttachment | null;
  }) => { id: string; isUpdate: boolean };
  updatePayment: (id: string, updates: Partial<Payment>) => void;
  /** When DB insert forces a new payment row id (PK collision). */
  remapPaymentId: (fromId: string, toId: string) => void;
  deletePayment: (id: string) => void;

  /**
   * Employee rows created locally, waiting for first successful `insertEmployeeInDb` (shared with Team + Employee payments).
   */
  pendingSyncEmployeeIds: string[];
  registerPendingSyncEmployee: (id: string) => void;
  unregisterPendingSyncEmployee: (id: string) => void;

  // Helpers
  getProjectTasks: (projectId: string) => Task[];
  getProjectMembers: (projectId: string) => (User & { role: string })[];
  getProjectMilestones: (projectId: string) => Milestone[];
  getProjectTaskLists: (projectId: string) => TaskList[];
  getUserById: (id: string) => User | undefined;
  computeProjectProgress: (projectId: string) => number;
  getProjectEmployees: (projectId: string) => Employee[];
  getProjectPayments: (projectId: string) => Payment[];
}

const now = () => new Date().toISOString();
let idCounter = 100;
const genId = (prefix: string) => `${prefix}${++idCounter}`;

function newPaymentPrimaryKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return genId("pay");
}

function newEmployeePrimaryKey(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return genId("e");
}

function normalizeEmployeeStatus(status: unknown): Employee["status"] {
  if (status === "hold") return "hold";
  if (status === "active") return "active";
  if (status === "free") return "free";
  return "free";
}

function normalizeEmployees(list: Employee[]): Employee[] {
  return list.map((e) => ({ ...e, status: normalizeEmployeeStatus((e as any).status) }));
}

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      // Auth
      isAuthenticated: false,
      user: null,
      login: (_email, _password, profile) =>
        set({
          isAuthenticated: true,
          user: {
            id:
              profile?.userId?.trim() ||
              (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
                ? crypto.randomUUID()
                : `user-${Date.now()}`),
            name: profile?.name?.trim() || _email.split("@")[0] || "User",
            email: _email,
            ...(profile?.organization ? { organization: profile.organization } : {}),
          },
        }),
      logout: () =>
        set({
          isAuthenticated: false,
          user: null,
          chatPendingAiAction: null,
          selectedChatConversationId: null,
        }),

      // UI
      selectedProjectId: null,
      sidebarCollapsed: false,
      chatPendingAiAction: null,
      setChatPendingAiAction: (v) => set({ chatPendingAiAction: v }),
      reassignChatMessagesProjectId: (fromId, toId) =>
        set((s) => ({
          chatMessages: s.chatMessages.map((m) => (m.projectId === fromId ? { ...m, projectId: toId } : m)),
        })),
      mergeEmployeeRow: (employee) =>
        set((s) => {
          const i = s.employees.findIndex((e) => e.id === employee.id);
          if (i === -1) return { employees: [...s.employees, employee] };
          return {
            employees: s.employees.map((e) => (e.id === employee.id ? { ...e, ...employee } : e)),
          };
        }),
      selectedChatConversationId: null,
      setSelectedChatConversationId: (id) =>
        set((s) => ({
          selectedChatConversationId: id,
          selectedProjectId: null,
          chatPendingAiAction:
            s.chatPendingAiAction && s.chatPendingAiAction.threadId !== id
              ? null
              : s.chatPendingAiAction,
        })),
      setSelectedProject: (id) =>
        set((s) => ({
          selectedProjectId: id,
          chatPendingAiAction:
            s.chatPendingAiAction && s.chatPendingAiAction.threadId !== id
              ? null
              : s.chatPendingAiAction,
        })),
      toggleSidebar: () => set((s) => ({ sidebarCollapsed: !s.sidebarCollapsed })),
      setSidebarCollapsed: (collapsed) => set({ sidebarCollapsed: collapsed }),

      // Data (no seed/demo rows — add projects and employees from the UI or Supabase)
      users: [],
      projects: [],
      tasks: [],
      taskLists: [],
      members: [],
      milestones: [],
      chatMessages: [],
      employees: normalizeEmployees([]),
      payments: [],
      pendingSyncEmployeeIds: [],

      // CRUD
      addProject: (project, options) => {
        const pool = options?.existingProjectsForNextRef ?? get().projects;
        const id = peekNextProjectReferenceId(pool);
        const defaultLists: TaskList[] = [
          { id: genId("tl"), projectId: id, name: "Backlog", order: 0 },
          { id: genId("tl"), projectId: id, name: "In Progress", order: 1 },
          { id: genId("tl"), projectId: id, name: "Done", order: 2 },
        ];
        set((s) => ({
          projects: [...s.projects, { ...project, id, progress: 0, createdAt: now(), updatedAt: now() }],
          taskLists: [...s.taskLists, ...defaultLists],
        }));
        return id;
      },
      updateProject: (id, updates) =>
        set((s) => ({
          projects: s.projects.map((p) => (p.id === id ? { ...p, ...updates, updatedAt: now() } : p)),
        })),
      deleteProject: (id) =>
        set((s) => ({
          projects: s.projects.filter((p) => p.id !== id),
          tasks: s.tasks.filter((t) => t.projectId !== id),
          taskLists: s.taskLists.filter((tl) => tl.projectId !== id),
          milestones: s.milestones.filter((m) => m.projectId !== id),
          chatMessages: s.chatMessages.filter((m) => m.projectId !== id),
          payments: s.payments.filter((p) => p.projectId !== id),
          employees: s.employees.map((e) => ({
            ...e,
            assignedProjectIds: e.assignedProjectIds.filter((pid) => pid !== id),
          })),
          selectedProjectId: s.selectedProjectId === id ? null : s.selectedProjectId,
        })),
      addTask: (task) => {
        const id = genId("t");
        set((s) => ({
          tasks: [...s.tasks, { ...task, id, createdAt: now(), updatedAt: now() }],
        }));
        return id;
      },
      updateTask: (id, updates) =>
        set((s) => ({
          tasks: s.tasks.map((t) => (t.id === id ? { ...t, ...updates, updatedAt: now() } : t)),
        })),
      deleteTask: (id) =>
        set((s) => ({ tasks: s.tasks.filter((t) => t.id !== id) })),
      addMilestone: (milestone) => {
        const id = genId("ms");
        set((s) => ({ milestones: [...s.milestones, { ...milestone, id }] }));
        return id;
      },
      updateMilestone: (id, updates) =>
        set((s) => ({
          milestones: s.milestones.map((m) => (m.id === id ? { ...m, ...updates } : m)),
        })),
      addChatMessage: (msg) =>
        set((s) => ({ chatMessages: [...s.chatMessages, { ...msg, id: genId("m") }] })),
      applyChatActionForMessage: (msg, actionId, opts) => {
        const action = msg.actions?.find((a) => a.id === actionId);
        if (!action || action.applied) return;

        const projectId = opts.taskProjectId;
        const state = get();

        if (action.type === "CREATE_TASK") {
          const p = action.payload;
          const backlogList = state.taskLists.find((tl) => tl.projectId === projectId && tl.name === "Backlog");
          state.addTask({
            projectId,
            taskListId: backlogList?.id || "",
            title: (p.title as string) || "New Task",
            status: "todo",
            priority: (p.priority as Task["priority"]) || "medium",
            dueDate: (p.dueDate as string) || "",
            assigneeId: p.assigneeId as string | undefined,
            dependencies: [],
          });
        } else if (action.type === "CREATE_MILESTONE") {
          const p = action.payload;
          state.addMilestone({
            projectId,
            title: (p.title as string) || "New Milestone",
            dueDate: (p.dueDate as string) || "",
            status: "upcoming",
          });
        } else if (action.type === "UPDATE_TASK") {
          const p = action.payload;
          if (p.taskId) state.updateTask(p.taskId as string, p as Partial<Task>);
        } else if (action.type === "ASSIGN_TASK") {
          const p = action.payload;
          if (p.taskId) state.updateTask(p.taskId as string, { assigneeId: p.assigneeId as string });
        }

        if (opts.syncProjectToSupabase && isSupabaseConfigured) {
          void import("@/lib/project-detail-db").then(({ syncProjectChildrenToSupabase }) => {
            void syncProjectChildrenToSupabase(projectId).then((r) => {
              if (!r.ok) console.warn("[applyChatActionForMessage] syncProjectChildrenToSupabase:", r.message);
            });
          });
        }

        if (opts.persistAppliedToStore !== false) {
          set((s) => ({
            chatMessages: s.chatMessages.map((m) =>
              m.id === msg.id
                ? { ...m, actions: m.actions?.map((a) => (a.id === actionId ? { ...a, applied: true } : a)) }
                : m,
            ),
          }));
        }
      },
      applyChatAction: (messageId, actionId) => {
        const state = get();
        const msg = state.chatMessages.find((m) => m.id === messageId);
        if (!msg) return;
        const projectId = msg.projectId || state.selectedProjectId || state.projects[0]?.id;
        if (!projectId) return;
        const syncProjectToSupabase = Boolean(isSupabaseConfigured && state.user?.id);
        get().applyChatActionForMessage(msg, actionId, {
          taskProjectId: projectId,
          persistAppliedToStore: true,
          syncProjectToSupabase,
        });
      },
      addMemberToProject: (projectId, userId) =>
        set((s) => ({
          projects: s.projects.map((p) =>
            p.id === projectId && !p.memberIds.includes(userId)
              ? { ...p, memberIds: [...p.memberIds, userId] }
              : p
          ),
        })),
      removeMemberFromProject: (projectId, userId) =>
        set((s) => ({
          projects: s.projects.map((p) =>
            p.id === projectId ? { ...p, memberIds: p.memberIds.filter((id) => id !== userId) } : p
          ),
        })),

      // Employee CRUD
      addEmployee: (employee, options) => {
        const id = newEmployeePrimaryKey();
        const extra = options?.existingEmployeesForNextRef ?? [];
        const byId = new Map<string, Employee>();
        for (const e of get().employees) byId.set(e.id, e);
        for (const e of extra) byId.set(e.id, e);
        const employeeReferenceId = peekNextEmployeeReferenceId([...byId.values()]);
        set((s) => ({
          employees: [
            ...s.employees,
            { ...employee, status: normalizeEmployeeStatus((employee as any).status), id, employeeReferenceId },
          ],
        }));
        return id;
      },
      updateEmployee: (id, updates) =>
        set((s) => ({
          employees: s.employees.map((e) =>
            e.id === id
              ? {
                  ...e,
                  ...updates,
                  ...(Object.prototype.hasOwnProperty.call(updates, "status")
                    ? { status: normalizeEmployeeStatus((updates as any).status) }
                    : null),
                }
              : e
          ),
        })),
      remapEmployeeId: (fromId, toId) =>
        set((s) => ({
          employees: s.employees.map((e) => (e.id === fromId ? { ...e, id: toId } : e)),
          tasks: s.tasks.map((t) => (t.assigneeId === fromId ? { ...t, assigneeId: toId } : t)),
          payments: s.payments.map((p) => (p.employeeId === fromId ? { ...p, employeeId: toId } : p)),
        })),
      deleteEmployee: (id) =>
        set((s) => ({ employees: s.employees.filter((e) => e.id !== id) })),
      assignEmployeeToProject: (employeeId, projectId) =>
        set((s) => ({
          employees: s.employees.map((e) =>
            e.id === employeeId && !e.assignedProjectIds.includes(projectId)
              ? {
                  ...e,
                  assignedProjectIds: [...e.assignedProjectIds, projectId],
                  status: normalizeEmployeeStatus("active"),
                }
              : e
          ),
        })),
      removeEmployeeFromProject: (employeeId, projectId) =>
        set((s) => ({
          employees: s.employees.map((e) => {
            if (e.id !== employeeId) return e;
            const nextIds = e.assignedProjectIds.filter((pid) => pid !== projectId);
            const becomesFree =
              nextIds.length === 0 && normalizeEmployeeStatus(e.status) === "active";
            return {
              ...e,
              assignedProjectIds: nextIds,
              ...(becomesFree ? { status: normalizeEmployeeStatus("free") } : {}),
            };
          }),
        })),

      // Payment CRUD
      addPayment: (payment) => {
        const id = newPaymentPrimaryKey();
        const paymentReferenceId = createPaymentReferenceId(get().payments);
        set((s) => ({ payments: [...s.payments, { ...payment, id, paymentReferenceId, createdAt: now() }] }));
        return id;
      },
      recordEmployeeSalaryExpense: (args) => {
        const existing = findEmployeeSalaryPaymentForMonth(get().payments, args.employeeId, args.month);
        if (existing) {
          set((s) => ({
            payments: s.payments.map((p) =>
              p.id === existing.id
                ? {
                    ...p,
                    projectId: args.projectId,
                    title: args.title,
                    description: args.description,
                    amount: args.amount,
                    date: args.date,
                    status: args.status,
                    type: "expense" as const,
                    employeeId: args.employeeId,
                    evidence: args.evidence ?? p.evidence ?? null,
                  }
                : p,
            ),
          }));
          return { id: existing.id, isUpdate: true };
        }
        const id = newPaymentPrimaryKey();
        const paymentReferenceId = createPaymentReferenceId(get().payments);
        set((s) => ({
          payments: [
            ...s.payments,
            {
              projectId: args.projectId,
              employeeId: args.employeeId,
              title: args.title,
              description: args.description,
              amount: args.amount,
              type: "expense" as const,
              status: args.status,
              date: args.date,
              evidence: args.evidence,
              id,
              paymentReferenceId,
              createdAt: now(),
            },
          ],
        }));
        return { id, isUpdate: false };
      },
      updatePayment: (id, updates) =>
        set((s) => ({
          payments: s.payments.map((p) => (p.id === id ? { ...p, ...updates } : p)),
        })),
      remapPaymentId: (fromId, toId) =>
        set((s) => ({
          payments: s.payments.map((p) => (p.id === fromId ? { ...p, id: toId } : p)),
        })),
      deletePayment: (id) =>
        set((s) => ({ payments: s.payments.filter((p) => p.id !== id) })),

      registerPendingSyncEmployee: (id) =>
        set((s) =>
          s.pendingSyncEmployeeIds.includes(id)
            ? s
            : { pendingSyncEmployeeIds: [...s.pendingSyncEmployeeIds, id] },
        ),
      unregisterPendingSyncEmployee: (id) =>
        set((s) => ({
          pendingSyncEmployeeIds: s.pendingSyncEmployeeIds.filter((x) => x !== id),
        })),

      // Helpers
      getProjectTasks: (projectId) => get().tasks.filter((t) => t.projectId === projectId),
      getProjectMembers: (projectId) => {
        const project = get().projects.find((p) => p.id === projectId);
        if (!project) return [];
        return project.memberIds.map((uid) => {
          const user = get().users.find((u) => u.id === uid);
          const member = get().members.find((m) => m.userId === uid);
          return { ...(user || { id: uid, name: "Unknown", email: "" }), role: member?.role || "Member" };
        });
      },
      getProjectMilestones: (projectId) => get().milestones.filter((m) => m.projectId === projectId),
      getProjectTaskLists: (projectId) =>
        get()
          .taskLists.filter((tl) => tl.projectId === projectId)
          .sort((a, b) => a.order - b.order),
      getUserById: (id) => get().users.find((u) => u.id === id),
      computeProjectProgress: (projectId) => {
        const tasks = get().tasks.filter((t) => t.projectId === projectId);
        if (tasks.length === 0) return 0;
        return Math.round((tasks.filter((t) => t.status === "done").length / tasks.length) * 100);
      },
      getProjectEmployees: (projectId) =>
        get().employees.filter((e) => e.assignedProjectIds.includes(projectId)),
      getProjectPayments: (projectId) =>
        get().payments.filter((p) => p.projectId === projectId),
    }),
    {
      name: "projectai-store",
      partialize: (state) => ({
        isAuthenticated: state.isAuthenticated,
        user: state.user,
        sidebarCollapsed: state.sidebarCollapsed,
        selectedProjectId: state.selectedProjectId,
        selectedChatConversationId: state.selectedChatConversationId,
      }),
    }
  )
);
