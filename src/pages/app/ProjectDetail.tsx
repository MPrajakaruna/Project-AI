import { useState, useEffect, useCallback, useMemo } from "react";
import { useParams, Link } from "react-router-dom";
import { motion } from "framer-motion";
import { useAppStore } from "@/store/useAppStore";
import { StatusPill, PriorityBadge } from "@/components/common/StatusPill";
import { AvatarGroup } from "@/components/common/AvatarGroup";
import { EmptyState } from "@/components/common/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DatePicker } from "@/components/ui/date-picker";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  ArrowLeft,
  BarChart3,
  CheckSquare,
  Target,
  Calendar,
  Plus,
  User,
  MoreHorizontal,
  Trash2,
  PauseCircle,
  Download,
} from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  addDays,
  differenceInCalendarDays,
  format,
  formatDistanceToNow,
  startOfDay,
} from "date-fns";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ganttBarStartIso, isTaskOnGanttChart } from "@/lib/gantt-task-dates";
import { getProjectDisplayStatus } from "@/lib/project-status";
import { downloadHoldReceiptHtml } from "@/lib/hold-receipt";
import { DigitalReceiptPreview } from "@/components/receipt/DigitalReceiptPreview";
import type { Task } from "@/types";
import { isSupabaseConfigured } from "@/lib/supabase";
import {
  fetchProjectDetail,
  insertTaskInDb,
  updateTaskInDb,
  deleteTaskInDb,
  updateProjectInDb,
  newTaskId,
  type ProjectDetailBundle,
} from "@/lib/project-detail-db";

/** Radix Select does not allow empty string item values. */
const UNASSIGNED_VALUE = "__unassigned__";

export default function ProjectDetail() {
  const { projectId } = useParams();
  const user = useAppStore((s) => s.user);
  const chatMessages = useAppStore((s) => s.chatMessages);
  const useRemoteDetail = isSupabaseConfigured && Boolean(user?.id);
  const {
    projects,
    getProjectTasks,
    getProjectMilestones,
    getProjectTaskLists,
    getProjectEmployees,
    addTask,
    updateTask,
    deleteTask,
    getUserById,
    updateProject,
  } = useAppStore();
  const { toast } = useToast();

  const [detailBundle, setDetailBundle] = useState<ProjectDetailBundle | null>(null);
  const [detailLoading, setDetailLoading] = useState(Boolean(useRemoteDetail && projectId));

  useEffect(() => {
    if (!useRemoteDetail || !projectId) {
      setDetailBundle(null);
      setDetailLoading(false);
      return;
    }
    setDetailLoading(true);
    let cancelled = false;
    fetchProjectDetail(projectId).then((b) => {
      if (!cancelled) {
        setDetailBundle(b);
        setDetailLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [useRemoteDetail, projectId]);

  const refreshDetail = useCallback(async () => {
    if (!useRemoteDetail || !projectId) return;
    const b = await fetchProjectDetail(projectId);
    setDetailBundle(b);
  }, [useRemoteDetail, projectId]);

  const storeProject = projects.find((p) => p.id === projectId);
  const hasRemoteBundle = Boolean(detailBundle);
  const persistToSupabase = useRemoteDetail && hasRemoteBundle;

  const project = hasRemoteBundle ? detailBundle!.project : storeProject;

  const projectTasks =
    hasRemoteBundle && detailBundle ? detailBundle.tasks : projectId ? getProjectTasks(projectId) : [];
  const projectEmployees =
    hasRemoteBundle && detailBundle ? detailBundle.employees : projectId ? getProjectEmployees(projectId) : [];
  const projectMilestones =
    hasRemoteBundle && detailBundle ? detailBundle.milestones : projectId ? getProjectMilestones(projectId) : [];
  const projectTaskLists =
    hasRemoteBundle && detailBundle ? detailBundle.taskLists : projectId ? getProjectTaskLists(projectId) : [];

  const progress =
    projectTasks.length === 0
      ? 0
      : Math.round((projectTasks.filter((t) => t.status === "done").length / projectTasks.length) * 100);

  const [newTaskOpen, setNewTaskOpen] = useState(false);
  const [taskTitle, setTaskTitle] = useState("");
  const [taskPriority, setTaskPriority] = useState<Task["priority"]>("medium");
  const [taskAssignee, setTaskAssignee] = useState("");
  const [taskDue, setTaskDue] = useState("");
  const [taskListId, setTaskListId] = useState("");

  const [holdOpen, setHoldOpen] = useState(false);

  const openNewTaskDialog = () => {
    setTaskTitle("");
    setTaskPriority("medium");
    setTaskAssignee("");
    setTaskDue("");
    setTaskListId(projectTaskLists[0]?.id ?? "");
    setNewTaskOpen(true);
  };
  const [holdReason, setHoldReason] = useState("");

  const [assigneeConfirmOpen, setAssigneeConfirmOpen] = useState(false);
  const [pendingAssigneeChange, setPendingAssigneeChange] = useState<{
    task: Task;
    nextEmployeeId: string | undefined;
  } | null>(null);
  const [assigneeSaving, setAssigneeSaving] = useState(false);

  const activityItems = useMemo(() => {
    if (!projectId) return [];
    return [...chatMessages]
      .filter((m) => m.projectId === projectId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  }, [chatMessages, projectId]);

  if (useRemoteDetail && detailLoading) {
    return (
      <div className="px-6 lg:px-8 py-16 max-w-[1200px] mx-auto text-center text-muted-foreground text-sm">
        Loading project…
      </div>
    );
  }

  if (!project) {
    return <EmptyState icon={<CheckSquare className="h-8 w-8" />} title="Project not found" description="This project doesn't exist." action={<Link to="/app/projects"><Button>Back to Projects</Button></Link>} />;
  }

  const ownerUser =
    hasRemoteBundle && detailBundle?.ownerName
      ? { id: project.ownerId, name: detailBundle.ownerName, email: "" }
      : getUserById(project.ownerId) ?? user ?? undefined;
  const resolveAssignee = (id: string | undefined) => {
    if (!id) return null;
    if (user?.id === id && user.name) return { name: user.name };
    const emp = projectEmployees.find(
      (e) => e.id === id || (e.employeeReferenceId != null && e.employeeReferenceId === id),
    );
    if (emp) return { name: emp.name };
    const u = getUserById(id);
    return u ? { name: u.name } : null;
  };

  const matchedProjectEmployee = (task: Task) => {
    const aid = task.assigneeId?.trim();
    if (!aid) return undefined;
    return projectEmployees.find(
      (e) => e.id === aid || (e.employeeReferenceId != null && e.employeeReferenceId === aid),
    );
  };

  const handleTaskAssigneeChange = async (task: Task, employeeId: string | undefined) => {
    if (persistToSupabase) {
      const res = await updateTaskInDb(task.id, { assigneeId: employeeId });
      if (!res.ok) {
        toast({ title: "Could not update assignee", description: res.message, variant: "destructive" });
        return;
      }
      await refreshDetail();
    } else {
      updateTask(task.id, { assigneeId: employeeId });
    }
  };

  const requestAssigneeChange = (task: Task, nextEmployeeId: string | undefined) => {
    const current = matchedProjectEmployee(task)?.id;
    if (nextEmployeeId === current) return;
    setPendingAssigneeChange({ task, nextEmployeeId });
    setAssigneeConfirmOpen(true);
  };

  const confirmPendingAssigneeChange = async () => {
    if (!pendingAssigneeChange) return;
    setAssigneeSaving(true);
    try {
      await handleTaskAssigneeChange(pendingAssigneeChange.task, pendingAssigneeChange.nextEmployeeId);
      setAssigneeConfirmOpen(false);
      setPendingAssigneeChange(null);
    } finally {
      setAssigneeSaving(false);
    }
  };

  const totalTasks = projectTasks.length;
  const completedTasks = projectTasks.filter((t) => t.status === "done").length;
  const dueSoon = projectTasks.filter((t) => t.status !== "done" && t.dueDate <= new Date(Date.now() + 7 * 86400000).toISOString().split("T")[0]).length;
  const overdue = projectTasks.filter((t) => t.status !== "done" && t.dueDate < new Date().toISOString().split("T")[0]).length;

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!taskTitle.trim()) return;
    const projectDeadline = project.deliveryDate || project.endDate || "";
    if (taskDue && projectDeadline && taskDue > projectDeadline) {
      toast({
        title: "Task due date exceeds project deadline",
        description: `Choose a date on or before ${projectDeadline}.`,
        variant: "destructive",
      });
      return;
    }
    const listId = taskListId || projectTaskLists[0]?.id || "";
    if (!listId) {
      toast({ title: "No task list found for this project.", variant: "destructive" });
      return;
    }
    if (persistToSupabase) {
      const ts = new Date().toISOString();
      const created: Task = {
        id: newTaskId(),
        projectId: project.id,
        taskListId: listId,
        title: taskTitle.trim(),
        status: "todo",
        priority: taskPriority,
        assigneeId: taskAssignee || undefined,
        dueDate: taskDue || "",
        dependencies: [],
        createdAt: ts,
        updatedAt: ts,
      };
      const res = await insertTaskInDb(created);
      if (!res.ok) {
        toast({ title: "Could not create task", description: res.message, variant: "destructive" });
        return;
      }
      await refreshDetail();
      toast({ title: "Task created" });
      setNewTaskOpen(false);
      setTaskTitle("");
      setTaskPriority("medium");
      setTaskAssignee("");
      setTaskDue("");
      setTaskListId("");
      return;
    }
    addTask({
      projectId: project.id,
      taskListId: listId,
      title: taskTitle,
      status: "todo",
      priority: taskPriority,
      assigneeId: taskAssignee || undefined,
      dueDate: taskDue || "",
      dependencies: [],
    });
    toast({ title: "Task created" });
    setNewTaskOpen(false);
    setTaskTitle(""); setTaskPriority("medium"); setTaskAssignee(""); setTaskDue(""); setTaskListId("");
  };

  const displayStatus = getProjectDisplayStatus(project);
  const canPlaceHold = project.status !== "completed" && project.status !== "hold";

  const openHoldDialog = () => {
    setHoldReason("");
    setHoldOpen(true);
  };

  const issueHoldReceipt = (
    proj: typeof project,
    reason: string,
    holdAtIso: string,
    issuedAtIso: string,
  ) => {
    downloadHoldReceiptHtml(
      { ...proj, status: "hold", holdReason: reason, holdAt: holdAtIso },
      {
        holdReason: reason,
        holdAtIso,
        issuedAtIso,
        issuedByName: user?.name,
      },
    );
  };

  const confirmPlaceOnHold = async (e: React.FormEvent) => {
    e.preventDefault();
    const reason = holdReason.trim();
    if (reason.length < 3) {
      toast({ title: "Please enter a hold reason (at least a few words).", variant: "destructive" });
      return;
    }
    const now = new Date();
    const holdAtIso = now.toISOString();
    const issuedAtIso = holdAtIso;
    if (persistToSupabase) {
      const res = await updateProjectInDb(project.id, {
        status: "hold",
        holdReason: reason,
        holdAt: holdAtIso,
      });
      if (!res.ok) {
        toast({ title: "Could not update project", description: res.message, variant: "destructive" });
        return;
      }
      await refreshDetail();
    } else {
      updateProject(project.id, { status: "hold", holdReason: reason, holdAt: holdAtIso });
    }
    const projAfterHold = { ...project, status: "hold" as const, holdReason: reason, holdAt: holdAtIso };
    issueHoldReceipt(projAfterHold, reason, holdAtIso, issuedAtIso);
    toast({ title: "Project placed on hold", description: "Hold receipt downloaded." });
    setHoldOpen(false);
    setHoldReason("");
  };

  const downloadExistingHoldReceipt = () => {
    if (!project.holdReason || !project.holdAt) {
      toast({ title: "Missing hold details", variant: "destructive" });
      return;
    }
    issueHoldReceipt(project, project.holdReason, project.holdAt, new Date().toISOString());
    toast({ title: "Receipt downloaded" });
  };

  return (
    <div className="px-6 lg:px-8 py-8 max-w-[1200px] mx-auto space-y-7">
      {/* Header */}
      <div>
        <Link to="/app/projects" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors mb-4">
          <ArrowLeft className="h-3 w-3" /> Projects
        </Link>
        <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
          <div className="min-w-0">
            <div className="flex items-center gap-3 flex-wrap">
              <h1 className="font-heading text-heading-lg truncate">{project.name}</h1>
              <StatusPill status={displayStatus} />
            </div>
            <p className="text-xs text-muted-foreground mt-1.5">
              <span className="font-mono tracking-wide text-foreground/90">{project.id}</span>
              <span className="mx-1.5 text-border">·</span>
              <span className="inline-flex items-center gap-1.5 font-mono">
                <Calendar className="h-3 w-3 shrink-0" />
                {project.startDate} → {project.endDate || "Ongoing"}
              </span>
            </p>
          </div>
          <div className="flex flex-col gap-2 items-stretch sm:items-end shrink-0">
            <div className="flex flex-wrap items-center justify-end gap-3 text-xs">
              <div className="flex items-center gap-1.5 text-muted-foreground">
                <User className="h-3.5 w-3.5 shrink-0" />
                <span>
                  <span className="font-medium text-foreground">{ownerUser?.name ?? "Owner"}</span>
                  <span className="text-muted-foreground"> · owner</span>
                </span>
              </div>
              {projectEmployees.length > 0 ? (
                <div className="flex items-center gap-1.5">
                  <span className="text-muted-foreground">Employees</span>
                  <AvatarGroup users={projectEmployees.map((e) => ({ id: e.id, name: e.name }))} max={4} size="md" />
                </div>
              ) : (
                <span className="text-muted-foreground">No employees on this project</span>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-2 justify-end">
            <Link to="/app/chat"><Button variant="outline" size="sm">Ask AI</Button></Link>
            {canPlaceHold && (
              <Button variant="outline" size="sm" className="gap-1.5" onClick={openHoldDialog}>
                <PauseCircle className="h-3.5 w-3.5" />Hold
              </Button>
            )}
            {project.status === "hold" && (
              <Button variant="outline" size="sm" className="gap-1.5" onClick={downloadExistingHoldReceipt}>
                <Download className="h-3.5 w-3.5" />Hold receipt
              </Button>
            )}
            <Button type="button" size="sm" onClick={openNewTaskDialog} className="gap-1.5"><Plus className="h-3.5 w-3.5" />New task</Button>
            </div>
          </div>
        </div>
      </div>

      {/* KPIs */}
      <div className="grid gap-3 sm:grid-cols-4">
        {[
          { label: "Total tasks", value: totalTasks },
          { label: "Completed", value: completedTasks, accent: "text-success" },
          { label: "Due soon", value: dueSoon, accent: "text-warning" },
          { label: "Overdue", value: overdue, accent: overdue > 0 ? "text-destructive" : undefined },
        ].map((kpi, i) => (
          <div key={i} className="rounded-lg border border-border bg-card p-4">
            <div className="text-[11px] text-muted-foreground mb-1.5">{kpi.label}</div>
            <div className={cn("font-heading text-[1.5rem] font-semibold tracking-tight", kpi.accent)}>
              {kpi.value}
            </div>
          </div>
        ))}
      </div>

      {/* Tabs */}
      <Tabs defaultValue="overview">
        <TabsList className="flex h-auto min-h-10 w-full flex-wrap justify-start gap-1 overflow-x-auto">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="tasks">Tasks</TabsTrigger>
          <TabsTrigger value="lists">Lists</TabsTrigger>
          <TabsTrigger value="milestones">Milestones</TabsTrigger>
          <TabsTrigger value="gantt">Gantt</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="mt-6 space-y-4">
          {project.status === "hold" && (project.holdReason || project.holdAt) && (
            <div className="rounded-lg border border-warning/30 bg-warning/5 p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <h3 className="text-heading-sm mb-1">On hold</h3>
                  {project.holdAt && (
                    <p className="text-caption text-muted-foreground mb-2">
                      Effective from{" "}
                      <span className="font-mono text-foreground">
                        {new Date(project.holdAt).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })}
                      </span>
                    </p>
                  )}
                  {project.holdReason && (
                    <p className="text-body-sm text-muted-foreground whitespace-pre-wrap">{project.holdReason}</p>
                  )}
                </div>
                <Button type="button" variant="outline" size="sm" className="gap-1.5 shrink-0" onClick={downloadExistingHoldReceipt}>
                  <Download className="h-3.5 w-3.5" />
                  Download receipt
                </Button>
              </div>
            </div>
          )}
          <div className="glass-card p-5">
            <h3 className="text-heading-sm mb-2">Description</h3>
            <p className="text-body-sm text-muted-foreground">{project.description}</p>
          </div>
          {(project.customerName || project.deliveryDate || typeof project.projectPrice === "number" || project.advancePaymentAmount || project.advancePaymentEvidence || project.proposalDocument) && (
            <div className="glass-card p-5">
              <h3 className="text-heading-sm mb-4">Customer & Delivery</h3>
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="text-caption text-muted-foreground mb-1">Customer</p>
                  <p className="text-body-sm font-medium">{project.customerName || "—"}</p>
                  {project.customerMobile && (
                    <p className="text-caption text-muted-foreground">{project.customerMobile}</p>
                  )}
                </div>
                <div>
                  <p className="text-caption text-muted-foreground mb-1">Delivery date</p>
                  <p className="text-body-sm font-medium">{project.deliveryDate || project.endDate || "—"}</p>
                </div>
                <div>
                  <p className="text-caption text-muted-foreground mb-1">Project price</p>
                  <p className="text-body-sm font-medium">
                    {typeof project.projectPrice === "number" && Number.isFinite(project.projectPrice)
                      ? project.projectPrice
                      : "—"}
                  </p>
                </div>
                <div>
                  <p className="text-caption text-muted-foreground mb-1">Customer advance</p>
                  <p className="text-body-sm font-medium">
                    {typeof project.advancePaymentAmount === "number" ? project.advancePaymentAmount : "—"}
                  </p>
                  {project.advancePaymentEvidence?.name && (
                    <p className="text-caption text-muted-foreground">
                      Slip: {project.advancePaymentEvidence.name}
                    </p>
                  )}
                </div>
                <div>
                  <p className="text-caption text-muted-foreground mb-1">Proposal / document</p>
                  <p className="text-body-sm font-medium">
                    {project.proposalDocument?.name || "—"}
                  </p>
                </div>
              </div>
            </div>
          )}
          {project.digitalReceipt && (
            <div className="glass-card p-5">
              <h3 className="text-heading-sm mb-4">Digital receipt</h3>
              <DigitalReceiptPreview receipt={project.digitalReceipt} showToolbar projectId={project.id} />
            </div>
          )}
          <div className="glass-card p-5">
            <h3 className="text-heading-sm mb-3">Progress</h3>
            <Progress value={progress} className="h-2" />
            <p className="text-caption text-muted-foreground mt-2">{completedTasks} of {totalTasks} tasks completed</p>
          </div>
          <div className="glass-card p-5">
            <h3 className="text-heading-sm mb-2">Owner &amp; team</h3>
            <p className="text-body-sm text-muted-foreground mb-3">
              One owner per project. Staff appear as <span className="font-medium text-foreground">employees</span> (assign them under Employees). There are no member or admin user lists on projects.
            </p>
            <div className="flex flex-wrap items-center gap-3 text-body-sm">
              <span className="text-muted-foreground">Owner:</span>
              <span className="font-medium">{ownerUser?.name ?? "—"}</span>
              {projectEmployees.length > 0 && (
                <>
                  <span className="text-muted-foreground">·</span>
                  <span className="text-muted-foreground">Employees:</span>
                  <AvatarGroup users={projectEmployees.map((e) => ({ id: e.id, name: e.name }))} max={6} size="sm" />
                </>
              )}
            </div>
          </div>
          {projectMilestones.length > 0 && (
            <div className="glass-card p-5">
              <h3 className="text-heading-sm mb-3">Upcoming Milestones</h3>
              <div className="space-y-2">
                {projectMilestones.filter((m) => m.status !== "completed").map((m) => (
                  <div key={m.id} className="flex items-center gap-3 p-2 rounded-lg bg-muted/30">
                    <Target className="h-4 w-4 text-primary shrink-0" />
                    <span className="text-body-sm font-medium flex-1">{m.title}</span>
                    <span className="text-caption text-muted-foreground">{m.dueDate}</span>
                    <StatusPill status={m.status} />
                  </div>
                ))}
              </div>
            </div>
          )}
        </TabsContent>

        <TabsContent value="tasks" className="mt-6">
          {projectTasks.length === 0 ? (
            <EmptyState icon={<CheckSquare className="h-8 w-8" />} title="No tasks yet" description="Create tasks to start tracking work." action={<Button type="button" onClick={openNewTaskDialog}>Add Task</Button>} />
          ) : (
            <div className="glass-card overflow-hidden">
              <table className="w-full">
                <thead>
                  <tr className="border-b border-border text-left">
                    <th className="p-3 text-caption font-medium text-muted-foreground">Task</th>
                    <th className="p-3 text-caption font-medium text-muted-foreground">Assignee</th>
                    <th className="p-3 text-caption font-medium text-muted-foreground">Status</th>
                    <th className="p-3 text-caption font-medium text-muted-foreground">Priority</th>
                    <th className="p-3 text-caption font-medium text-muted-foreground">Due</th>
                    <th className="p-3 w-10"></th>
                  </tr>
                </thead>
                <tbody>
                  {projectTasks.map((task) => {
                    const assignee = resolveAssignee(task.assigneeId);
                    const empMatch = matchedProjectEmployee(task);
                    const assigneeSelectValue = empMatch?.id ?? UNASSIGNED_VALUE;
                    return (
                      <tr key={task.id} className="border-b border-border last:border-0 hover:bg-muted/50 transition-colors">
                        <td className="p-3 text-body-sm font-medium">{task.title}</td>
                        <td className="p-3 min-w-[11rem]">
                          {projectEmployees.length === 0 ? (
                            <span
                              className="text-caption text-muted-foreground"
                              title="Assign employees to this project from the Employees page."
                            >
                              —
                            </span>
                          ) : assignee && !empMatch ? (
                            <div className="flex items-center gap-2">
                              <div className="h-5 w-5 rounded-full bg-primary/10 text-primary flex items-center justify-center text-[10px] font-semibold">
                                {assignee.name.charAt(0)}
                              </div>
                              <span className="text-caption text-muted-foreground">{assignee.name.split(" ")[0]}</span>
                            </div>
                          ) : (
                            <Select
                              value={assigneeSelectValue}
                              onValueChange={(v) =>
                                requestAssigneeChange(task, v === UNASSIGNED_VALUE ? undefined : v)
                              }
                            >
                              <SelectTrigger className="h-8 w-full max-w-[14rem] gap-2 border border-border/50 bg-background/60 px-2 text-caption">
                                {assignee ? (
                                  <div className="flex min-w-0 flex-1 items-center gap-2">
                                    <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-primary/10 text-[10px] font-semibold text-primary">
                                      {assignee.name.charAt(0)}
                                    </div>
                                    <span className="truncate text-muted-foreground">{assignee.name.split(" ")[0]}</span>
                                  </div>
                                ) : (
                                  <span className="text-muted-foreground">Assign employee…</span>
                                )}
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value={UNASSIGNED_VALUE}>Unassigned</SelectItem>
                                {projectEmployees.map((emp) => (
                                  <SelectItem key={emp.id} value={emp.id}>
                                    {emp.name}
                                  </SelectItem>
                                ))}
                              </SelectContent>
                            </Select>
                          )}
                        </td>
                        <td className="p-3">
                          <Select
                            value={task.status}
                            onValueChange={async (v) => {
                              const status = v as Task["status"];
                              if (persistToSupabase) {
                                const res = await updateTaskInDb(task.id, { status });
                                if (!res.ok) {
                                  toast({ title: "Could not update task", description: res.message, variant: "destructive" });
                                  return;
                                }
                                await refreshDetail();
                              } else {
                                updateTask(task.id, { status });
                              }
                            }}
                          >
                            <SelectTrigger className="h-7 w-28 text-caption border-0 bg-transparent p-0"><StatusPill status={task.status} /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="todo">To Do</SelectItem>
                              <SelectItem value="in-progress">In Progress</SelectItem>
                              <SelectItem value="done">Done</SelectItem>
                              <SelectItem value="blocked">Blocked</SelectItem>
                            </SelectContent>
                          </Select>
                        </td>
                        <td className="p-3"><PriorityBadge priority={task.priority} /></td>
                        <td className="p-3 text-body-sm text-muted-foreground">{task.dueDate || "—"}</td>
                        <td className="p-3">
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild><Button variant="ghost" size="icon" className="h-7 w-7"><MoreHorizontal className="h-3.5 w-3.5" /></Button></DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem
                                className="text-destructive"
                                onClick={async () => {
                                  if (persistToSupabase) {
                                    const res = await deleteTaskInDb(task.id);
                                    if (!res.ok) {
                                      toast({ title: "Could not delete task", description: res.message, variant: "destructive" });
                                      return;
                                    }
                                    await refreshDetail();
                                  } else {
                                    deleteTask(task.id);
                                  }
                                  toast({ title: "Task deleted" });
                                }}
                              >
                                <Trash2 className="mr-2 h-3.5 w-3.5" />Delete
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>

        <TabsContent value="lists" className="mt-6">
          {projectTaskLists.length === 0 ? (
            <EmptyState icon={<CheckSquare className="h-8 w-8" />} title="No lists" description="Lists are created automatically with projects." />
          ) : (
            <div className="grid gap-4 md:grid-cols-3">
              {projectTaskLists.map((list) => {
                const listTasks = projectTasks.filter((t) => t.taskListId === list.id);
                return (
                  <div key={list.id} className="glass-card p-4">
                    <div className="flex items-center justify-between mb-3">
                      <h3 className="text-body-sm font-semibold">{list.name}</h3>
                      <span className="text-caption text-muted-foreground">{listTasks.length}</span>
                    </div>
                    <div className="space-y-2">
                      {listTasks.length === 0 ? (
                        <p className="text-caption text-muted-foreground py-4 text-center">No tasks</p>
                      ) : (
                        listTasks.map((task) => {
                          const assignee = resolveAssignee(task.assigneeId);
                          return (
                            <div key={task.id} className="p-3 rounded-lg bg-muted/30 border border-border/50">
                              <p className="text-body-sm font-medium mb-1">{task.title}</p>
                              <div className="flex items-center gap-2">
                                <PriorityBadge priority={task.priority} />
                                {assignee && (
                                  <div className="flex items-center gap-1 ml-auto">
                                    <div className="h-4 w-4 rounded-full bg-primary/10 text-primary flex items-center justify-center text-[8px] font-semibold">{assignee.name.charAt(0)}</div>
                                  </div>
                                )}
                                {task.dueDate && <span className="text-[10px] text-muted-foreground ml-auto">{task.dueDate}</span>}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </TabsContent>

        <TabsContent value="milestones" className="mt-6 min-h-[12rem]">
          <div className="space-y-3">
            {projectMilestones.length === 0 ? (
              <EmptyState icon={<Target className="h-8 w-8" />} title="No milestones" description="Create milestones via AI Chat or add them later." />
            ) : (
              projectMilestones.map((m) => (
                <div key={m.id} className="glass-card p-4 flex items-center gap-4">
                  <Target className="h-5 w-5 text-primary shrink-0" />
                  <div className="flex-1">
                    <p className="text-body-sm font-medium">{m.title}</p>
                    <p className="text-caption text-muted-foreground">{m.dueDate}</p>
                  </div>
                  <StatusPill status={m.status} />
                </div>
              ))
            )}
          </div>
        </TabsContent>

        <TabsContent value="gantt" className="mt-6 min-h-[12rem]">
          <ProjectGanttInline
            tasks={projectTasks}
            resolveAssignee={(id) => {
              const r = resolveAssignee(id);
              return r ? { name: r.name } : undefined;
            }}
          />
        </TabsContent>

        <TabsContent value="activity" className="mt-6 min-h-[12rem]">
          <div className="glass-card p-5 space-y-4">
            {activityItems.length === 0 ? (
              <EmptyState
                icon={<Calendar className="h-8 w-8" />}
                title="No activity yet"
                description="Messages from workspace chat for this project will appear here. Open Chat from the sidebar and select this project."
              />
            ) : (
              activityItems.map((m) => (
                <div key={m.id} className="flex gap-3 border-b border-border/40 pb-4 last:border-0 last:pb-0">
                  <div
                    className={cn(
                      "mt-1.5 h-2 w-2 shrink-0 rounded-full",
                      m.role === "user" ? "bg-primary" : m.role === "assistant" ? "bg-muted-foreground" : "bg-warning",
                    )}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="mb-1 flex flex-wrap items-baseline gap-2">
                      <span className="text-caption font-medium capitalize text-foreground">{m.role}</span>
                      <span className="text-caption text-muted-foreground">
                        {formatDistanceToNow(new Date(m.createdAt), { addSuffix: true })}
                      </span>
                    </div>
                    <p className="text-body-sm text-muted-foreground line-clamp-4 whitespace-pre-wrap">{m.content}</p>
                  </div>
                </div>
              ))
            )}
          </div>
        </TabsContent>
      </Tabs>

      <AlertDialog
        open={assigneeConfirmOpen}
        onOpenChange={(open) => {
          setAssigneeConfirmOpen(open);
          if (!open) setPendingAssigneeChange(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Update assignee?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2 text-sm text-muted-foreground">
                {pendingAssigneeChange ? (
                  <>
                    <p>
                      Change assignee from{" "}
                      <span className="font-medium text-foreground">
                        {matchedProjectEmployee(pendingAssigneeChange.task)?.name ??
                          resolveAssignee(pendingAssigneeChange.task.assigneeId)?.name ??
                          "Unassigned"}
                      </span>{" "}
                      to{" "}
                      <span className="font-medium text-foreground">
                        {pendingAssigneeChange.nextEmployeeId
                          ? projectEmployees.find((e) => e.id === pendingAssigneeChange.nextEmployeeId)?.name ??
                            "Employee"
                          : "Unassigned"}
                      </span>
                      ?
                    </p>
                    <p className="text-caption">
                      Task: <span className="font-medium text-foreground">{pendingAssigneeChange.task.title}</span>
                    </p>
                  </>
                ) : (
                  <span />
                )}
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={assigneeSaving}>Cancel</AlertDialogCancel>
            <Button type="button" disabled={assigneeSaving} onClick={() => void confirmPendingAssigneeChange()}>
              {assigneeSaving ? "Saving…" : "Confirm"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <Dialog open={holdOpen} onOpenChange={setHoldOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Place project on hold</DialogTitle>
            <p className="text-sm text-muted-foreground pt-1">
              Enter why work is pausing. The hold date and time are saved automatically as the moment you confirm. A receipt with customer and project details will download.
            </p>
          </DialogHeader>
          <form onSubmit={confirmPlaceOnHold} className="space-y-4">
            <div className="rounded-md border border-border bg-muted/40 px-3 py-2.5 text-caption text-muted-foreground">
              <span className="font-medium text-foreground">Recorded at confirm:</span> current date &amp; time on this device (no manual entry).
            </div>
            <div>
              <Label htmlFor="hold-reason">Reason for hold</Label>
              <Textarea
                id="hold-reason"
                className="mt-1.5 min-h-[100px]"
                value={holdReason}
                onChange={(e) => setHoldReason(e.target.value)}
                placeholder="e.g. Waiting for client approval on revised scope…"
                required
              />
            </div>
            <DialogFooter className="gap-2 sm:gap-0">
              <Button type="button" variant="outline" onClick={() => setHoldOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" className="gap-1.5">
                <Download className="h-3.5 w-3.5" />
                Confirm &amp; download receipt
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <Dialog open={newTaskOpen} onOpenChange={setNewTaskOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>New Task</DialogTitle></DialogHeader>
          <form onSubmit={handleAddTask} className="space-y-4">
            <div><Label>Title</Label><Input className="mt-1.5" value={taskTitle} onChange={(e) => setTaskTitle(e.target.value)} placeholder="Task title" /></div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Priority</Label>
                <Select value={taskPriority} onValueChange={(v) => setTaskPriority(v as Task["priority"])}>
                  <SelectTrigger className="mt-1.5"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Low</SelectItem>
                    <SelectItem value="medium">Medium</SelectItem>
                    <SelectItem value="high">High</SelectItem>
                    <SelectItem value="urgent">Urgent</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>List</Label>
                <Select value={taskListId} onValueChange={setTaskListId}>
                  <SelectTrigger className="mt-1.5"><SelectValue placeholder="Select list" /></SelectTrigger>
                  <SelectContent>
                    {projectTaskLists.map((tl) => (
                      <SelectItem key={tl.id} value={tl.id}>{tl.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label>Assign to employee</Label>
                <Select
                  value={taskAssignee ? taskAssignee : UNASSIGNED_VALUE}
                  onValueChange={(v) => setTaskAssignee(v === UNASSIGNED_VALUE ? "" : v)}
                >
                  <SelectTrigger className="mt-1.5"><SelectValue placeholder={projectEmployees.length ? "Unassigned" : "No employees on project"} /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value={UNASSIGNED_VALUE}>Unassigned</SelectItem>
                    {projectEmployees.map((emp) => (
                      <SelectItem key={emp.id} value={emp.id}>{emp.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {projectEmployees.length === 0 && (
                  <p className="text-caption text-muted-foreground mt-1">Assign employees to this project from the Employees page.</p>
                )}
              </div>
              <div>
                <Label>Due Date</Label>
                <div className="mt-1.5">
                  <DatePicker
                    value={taskDue}
                    onChange={setTaskDue}
                    placeholder="Select due date"
                    max={project.deliveryDate || project.endDate || undefined}
                  />
                </div>
                {(project.deliveryDate || project.endDate) && (
                  <p className="text-[11px] text-muted-foreground mt-1">
                    Must be on or before the project deadline:{" "}
                    <span className="font-medium text-foreground tabular-nums">
                      {project.deliveryDate || project.endDate}
                    </span>
                  </p>
                )}
              </div>
            </div>
            <DialogFooter className="gap-2 sm:gap-0">
              <Button type="button" variant="outline" onClick={() => setNewTaskOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" className="bg-gradient-primary text-primary-foreground hover:opacity-90">Create Task</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}

// Inline Gantt for project detail tab
function ProjectGanttInline({
  tasks,
  resolveAssignee,
}: {
  tasks: Task[];
  resolveAssignee: (id: string) => { name: string } | undefined;
}) {
  const scheduledTasks = tasks.filter(isTaskOnGanttChart);

  if (scheduledTasks.length === 0) {
    return (
      <EmptyState
        icon={<Target className="h-8 w-8" />}
        title="No scheduled tasks"
        description="Add due dates to tasks (start date optional). Tasks with only a due date appear as a single-day bar."
      />
    );
  }

  const allDates = scheduledTasks.flatMap((t) => [new Date(ganttBarStartIso(t)), new Date(t.dueDate)]);
  const rawMin = new Date(Math.min(...allDates.map((d) => d.getTime())));
  const rawMax = new Date(Math.max(...allDates.map((d) => d.getTime())));
  const paddedMin = startOfDay(addDays(rawMin, -2));
  const paddedMax = startOfDay(addDays(rawMax, 5));
  const rangeDays = Math.max(1, differenceInCalendarDays(paddedMax, paddedMin));

  const today = startOfDay(new Date());
  const showTodayLine = today >= paddedMin && today <= paddedMax;
  const todayPct = showTodayLine ? (differenceInCalendarDays(today, paddedMin) / rangeDays) * 100 : null;

  const cellFrac = 100 / rangeDays;
  const gridBg = `repeating-linear-gradient(to right, transparent 0, transparent calc(${cellFrac}% - 1px), hsl(var(--border) / 0.45) ${cellFrac}%)`;

  const statusStyles: Record<string, { bar: string; label: string }> = {
    todo: { bar: "bg-muted-foreground/55", label: "To do" },
    "in-progress": { bar: "bg-primary", label: "In progress" },
    done: { bar: "bg-success", label: "Done" },
    blocked: { bar: "bg-destructive", label: "Blocked" },
  };

  return (
    <div className="glass-card overflow-hidden rounded-xl border border-border/60 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 bg-muted/15 px-4 py-3">
        <div>
          <p className="text-caption font-medium uppercase tracking-wider text-muted-foreground">Timeline preview</p>
          <p className="text-xs text-muted-foreground">
            {format(paddedMin, "MMM d")} – {format(paddedMax, "MMM d, yyyy")} · {rangeDays} days
          </p>
        </div>
        <Link
          to="/app/gantt"
          className="inline-flex items-center gap-1.5 rounded-md border border-border/80 bg-background/80 px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
        >
          <BarChart3 className="h-3.5 w-3.5" />
          Full timeline
        </Link>
      </div>

      <div className="overflow-x-auto">
        <div className="min-w-[min(100%,720px)] [--gantt-task-w:10.5rem] sm:[--gantt-task-w:12.5rem]">
          {/* Header row */}
          <div className="flex border-b border-border/60 bg-card/80">
            <div className="sticky left-0 z-20 flex w-[var(--gantt-task-w)] shrink-0 items-end border-r border-border/60 bg-card px-3 pb-2 pt-3">
              <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Task</span>
            </div>
            <div className="relative min-w-0 flex-1 px-2 pb-2 pt-2">
              <div className="mb-1 flex justify-between gap-2 text-[10px] tabular-nums text-muted-foreground">
                <span>{format(paddedMin, "EEE MMM d")}</span>
                <span>{format(paddedMax, "EEE MMM d")}</span>
              </div>
              <div className="relative h-7 rounded-md bg-muted/30" style={{ backgroundImage: gridBg }}>
                {showTodayLine && todayPct != null && (
                  <div
                    className="pointer-events-none absolute inset-y-0 z-[1] w-px bg-destructive/55"
                    style={{ left: `${todayPct}%`, transform: "translateX(-50%)" }}
                    aria-hidden
                  />
                )}
              </div>
            </div>
          </div>

          {scheduledTasks.map((task, idx) => {
                const startDay = startOfDay(new Date(ganttBarStartIso(task)));
                const endDay = startOfDay(new Date(task.dueDate));
                const spanDays = Math.max(1, differenceInCalendarDays(endDay, startDay) + 1);
                const leftPct = (differenceInCalendarDays(startDay, paddedMin) / rangeDays) * 100;
                const widthPct = (spanDays / rangeDays) * 100;
                const assignee = task.assigneeId ? resolveAssignee(task.assigneeId) : null;
                const st = statusStyles[task.status] ?? statusStyles.todo;
                const isOverdue = task.status !== "done" && endDay < today;
                const barLabel = `${format(startDay, "MMM d")} → ${format(endDay, "MMM d, yyyy")}`;

                return (
                  <div
                    key={task.id}
                    className={cn(
                      "flex border-b border-border/40 transition-colors last:border-0 hover:bg-muted/25",
                      idx % 2 === 1 && "bg-muted/[0.07]",
                    )}
                  >
                    <div className="sticky left-0 z-[6] w-[var(--gantt-task-w)] shrink-0 border-r border-border/60 bg-card/95 px-3 py-2.5 backdrop-blur supports-[backdrop-filter]:bg-card/85">
                      <p className="truncate text-sm font-medium">{task.title}</p>
                      <p className="truncate text-[11px] text-muted-foreground">{assignee?.name ?? "Unassigned"}</p>
                    </div>
                    <div className="relative min-w-0 flex-1 px-2 py-2">
                      <div
                        className="relative h-9 overflow-hidden rounded-lg bg-muted/25 ring-1 ring-border/30"
                        style={{ backgroundImage: gridBg }}
                      >
                        {showTodayLine && todayPct != null && (
                          <div
                            className="pointer-events-none absolute inset-y-1 z-[1] w-px bg-destructive/45"
                            style={{ left: `${todayPct}%`, transform: "translateX(-50%)" }}
                            aria-hidden
                          />
                        )}
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <div
                              role="presentation"
                              className={cn(
                                "absolute top-1/2 z-[2] h-7 max-w-full -translate-y-1/2 cursor-default rounded-md shadow-sm ring-1 ring-black/5 transition-[filter] hover:brightness-105",
                                st.bar,
                                isOverdue && "ring-2 ring-destructive/40",
                                task.status === "done" && "opacity-65",
                              )}
                              style={{
                                left: `${leftPct}%`,
                                width: `${Math.max(widthPct, cellFrac)}%`,
                              }}
                            />
                          </TooltipTrigger>
                          <TooltipContent side="top" className="max-w-xs">
                            <p className="font-semibold">{task.title}</p>
                            <p className="text-xs text-muted-foreground">{barLabel}</p>
                            <p className="mt-1 text-xs capitalize text-muted-foreground">{st.label}</p>
                            {isOverdue && (
                              <p className="mt-1 text-xs font-medium text-destructive">
                                Overdue ({differenceInCalendarDays(today, endDay)}d)
                              </p>
                            )}
                          </TooltipContent>
                        </Tooltip>
                      </div>
                    </div>
                  </div>
                );
              })}

          {showTodayLine && (
            <div className="border-t border-border/50 bg-muted/10 px-4 py-2 text-[10px] text-muted-foreground">
              <span className="inline-flex items-center gap-1.5 font-medium text-destructive">
                <span className="h-2 w-px bg-destructive/80" />
                Today ({format(today, "MMM d")})
              </span>
            </div>
          )}

          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border/60 bg-muted/10 px-4 py-3">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">Status</span>
            {Object.entries(statusStyles).map(([key, { bar, label }]) => (
              <div key={key} className="flex items-center gap-1.5">
                <div className={cn("h-2.5 w-6 rounded-sm shadow-sm", bar)} />
                <span className="text-[11px] capitalize text-muted-foreground">{label}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
