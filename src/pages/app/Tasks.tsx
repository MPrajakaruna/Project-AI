import { useState, useMemo, useEffect } from "react";
import { useLocation } from "react-router-dom";
import { useAppStore } from "@/store/useAppStore";
import { StatusPill, PriorityBadge } from "@/components/common/StatusPill";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Search, CheckSquare, X } from "lucide-react";
import { EmptyState } from "@/components/common/EmptyState";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import type { Employee, Project, Task } from "@/types";
import {
  fetchEmployeesByProfileId,
  fetchProjectsByProfileId,
  fetchTasksByProfileId,
  updateTaskInDb,
} from "@/lib/project-detail-db";
import { isSupabaseConfigured } from "@/lib/supabase";

function isTaskOverdue(task: Task): boolean {
  if (task.status === "done") return false;
  if (!task.dueDate) return false;
  const today = new Date().toISOString().split("T")[0];
  return task.dueDate < today;
}

export default function Tasks() {
  const location = useLocation();
  const { toast } = useToast();
  const user = useAppStore((s) => s.user);
  const storeTasks = useAppStore((s) => s.tasks);
  const storeProjects = useAppStore((s) => s.projects);
  const storeEmployees = useAppStore((s) => s.employees);
  const getUserById = useAppStore((s) => s.getUserById);
  const updateTask = useAppStore((s) => s.updateTask);

  const [dbTasks, setDbTasks] = useState<Task[] | undefined>(undefined);
  const [dbProjects, setDbProjects] = useState<Project[] | undefined>(undefined);
  const [dbEmployees, setDbEmployees] = useState<Employee[] | undefined>(undefined);

  const dbMode = isSupabaseConfigured && Boolean(user?.id);

  const projects = useMemo(() => {
    if (!dbMode || !user?.id) return storeProjects;
    const remote = dbProjects ?? [];
    const remoteIds = new Set(remote.map((p) => p.id));
    const pendingLocal = storeProjects.filter((p) => p.ownerId === user.id && !remoteIds.has(p.id));
    return [...remote, ...pendingLocal];
  }, [dbMode, user?.id, dbProjects, storeProjects]);

  const employees = useMemo(() => {
    if (!dbMode || !user?.id) return storeEmployees;
    if (dbEmployees === undefined) return storeEmployees;
    const remote = dbEmployees;
    const remoteIds = new Set(remote.map((e) => e.id));
    const pendingLocal = storeEmployees.filter((e) => !remoteIds.has(e.id));
    return [...remote, ...pendingLocal];
  }, [dbMode, user?.id, dbEmployees, storeEmployees]);

  const tasks = useMemo(() => {
    if (!dbMode || !user?.id) return storeTasks;
    const remote = dbTasks ?? [];
    const remoteIds = new Set(remote.map((t) => t.id));
    const pendingLocal = storeTasks.filter((t) => {
      const proj = projects.find((p) => p.id === t.projectId);
      return proj?.ownerId === user.id && !remoteIds.has(t.id);
    });
    return [...remote, ...pendingLocal];
  }, [dbMode, user?.id, dbTasks, storeTasks, projects]);

  useEffect(() => {
    if (!dbMode || !user?.id) {
      setDbTasks(undefined);
      setDbProjects(undefined);
      setDbEmployees(undefined);
      return;
    }
    let cancelled = false;
    Promise.all([
      fetchTasksByProfileId(user.id),
      fetchProjectsByProfileId(user.id),
      fetchEmployeesByProfileId(user.id),
    ]).then(([t, p, e]) => {
      if (!cancelled) {
        setDbTasks(t);
        setDbProjects(p);
        setDbEmployees(e);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [dbMode, user?.id, location.pathname]);

  const listLoading =
    dbMode && (dbTasks === undefined || dbProjects === undefined || dbEmployees === undefined);

  const resolveAssignee = (task: Task): { name: string } | null => {
    const aid = task.assigneeId?.trim();
    if (!aid) return null;
    const u = getUserById(aid);
    if (u) return u;
    const emp =
      employees.find((e) => e.id === aid) ??
      employees.find((e) => e.employeeReferenceId === aid);
    if (emp) return { name: emp.name };
    if (user?.id === aid && user.name) return { name: user.name };
    return null;
  };

  const handleStatusChange = async (task: Task, next: Task["status"]) => {
    const prev = task.status;
    updateTask(task.id, { status: next });
    if (!dbMode) return;
    const res = await updateTaskInDb(task.id, { status: next });
    if (!res.ok) {
      updateTask(task.id, { status: prev });
      toast({
        title: "Couldn't save status",
        description: res.message ?? "Try again.",
        variant: "destructive",
      });
    }
  };

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [priorityFilter, setPriorityFilter] = useState("all");
  const [projectFilter, setProjectFilter] = useState("all");

  const filtered = useMemo(() => {
    return tasks.filter((t) => {
      if (search && !t.title.toLowerCase().includes(search.toLowerCase())) return false;
      if (statusFilter === "overdue") {
        if (!isTaskOverdue(t)) return false;
      } else if (statusFilter !== "all" && t.status !== statusFilter) return false;
      if (priorityFilter !== "all" && t.priority !== priorityFilter) return false;
      if (projectFilter !== "all" && t.projectId !== projectFilter) return false;
      return true;
    });
  }, [tasks, search, statusFilter, priorityFilter, projectFilter]);

  const hasFilters =
    search.length > 0 || statusFilter !== "all" || priorityFilter !== "all" || projectFilter !== "all";

  const clearFilters = () => {
    setSearch("");
    setStatusFilter("all");
    setPriorityFilter("all");
    setProjectFilter("all");
  };

  return (
    <div className="px-6 lg:px-8 py-8 max-w-[1200px] mx-auto space-y-6">
      <p className="text-sm text-muted-foreground">
        {listLoading ? "Loading tasks…" : `${filtered.length} of ${tasks.length} tasks`}
      </p>

      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            placeholder="Search tasks…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-9"
          />
        </div>
        <Select value={projectFilter} onValueChange={setProjectFilter}>
          <SelectTrigger className="w-40 h-9 text-xs"><SelectValue placeholder="Project" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All projects</SelectItem>
            {projects.map((p) => (
              <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-36 h-9 text-xs"><SelectValue placeholder="Status" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All statuses</SelectItem>
            <SelectItem value="overdue">Overdue (by due date)</SelectItem>
            <SelectItem value="todo">To do</SelectItem>
            <SelectItem value="in-progress">In progress</SelectItem>
            <SelectItem value="done">Done</SelectItem>
            <SelectItem value="blocked">Blocked</SelectItem>
          </SelectContent>
        </Select>
        <Select value={priorityFilter} onValueChange={setPriorityFilter}>
          <SelectTrigger className="w-36 h-9 text-xs"><SelectValue placeholder="Priority" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All priorities</SelectItem>
            <SelectItem value="low">Low</SelectItem>
            <SelectItem value="medium">Medium</SelectItem>
            <SelectItem value="high">High</SelectItem>
            <SelectItem value="urgent">Urgent</SelectItem>
          </SelectContent>
        </Select>
        {hasFilters && (
          <Button variant="ghost" size="sm" onClick={clearFilters} className="h-9 gap-1.5 text-xs text-muted-foreground">
            <X className="h-3 w-3" /> Clear
          </Button>
        )}
      </div>

      {!listLoading && filtered.length === 0 ? (
        <EmptyState
          icon={<CheckSquare className="h-5 w-5" />}
          title="No tasks found"
          description="Try adjusting your filters or create a new task."
        />
      ) : listLoading ? null : (
        <div className="rounded-lg border border-border bg-card overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-border text-left">
                  <th className="px-4 py-2.5 text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground">Task</th>
                  <th className="px-4 py-2.5 text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground">Project</th>
                  <th className="px-4 py-2.5 text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground">Assignee</th>
                  <th className="px-4 py-2.5 text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground">Status</th>
                  <th className="px-4 py-2.5 text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground">Priority</th>
                  <th className="px-4 py-2.5 text-[11px] font-medium uppercase tracking-[0.1em] text-muted-foreground">Due</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((task) => {
                  const project = projects.find((p) => p.id === task.projectId);
                  const assignee = resolveAssignee(task);
                  const overdue = isTaskOverdue(task);
                  return (
                    <tr
                      key={task.id}
                      className={cn(
                        "border-b border-border last:border-0 transition-colors hover:bg-muted/40",
                        overdue && "bg-destructive/[0.06]",
                      )}
                    >
                      <td className="px-4 py-2.5 font-medium">{task.title}</td>
                      <td className="px-4 py-2.5 text-muted-foreground">{project?.name || "—"}</td>
                      <td className="px-4 py-2.5">
                        {assignee ? (
                          <div className="flex items-center gap-2">
                            <div className="h-5 w-5 rounded-full bg-primary/15 text-primary flex items-center justify-center text-[10px] font-semibold ring-1 ring-primary/25">
                              {assignee.name.charAt(0)}
                            </div>
                            <span className="text-xs">{assignee.name.split(" ")[0]}</span>
                          </div>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <Select
                          value={task.status}
                          onValueChange={(v) => void handleStatusChange(task, v as Task["status"])}
                        >
                          <SelectTrigger className="h-7 w-28 text-xs border-0 bg-transparent p-0 hover:bg-muted/40 rounded-md">
                            <StatusPill status={task.status} />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="todo">To do</SelectItem>
                            <SelectItem value="in-progress">In progress</SelectItem>
                            <SelectItem value="done">Done</SelectItem>
                            <SelectItem value="blocked">Blocked</SelectItem>
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="px-4 py-2.5"><PriorityBadge priority={task.priority} /></td>
                      <td
                        className={cn(
                          "px-4 py-2.5 text-xs font-mono tabular-nums",
                          overdue ? "font-medium text-destructive" : "text-muted-foreground",
                        )}
                      >
                        {task.dueDate || "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
