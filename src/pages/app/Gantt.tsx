import { useState, useMemo, useRef, useEffect } from "react";
import { useLocation } from "react-router-dom";
import { useAppStore } from "@/store/useAppStore";
import { fetchProjectsByProfileId, fetchTasksByProfileId } from "@/lib/project-detail-db";
import { isSupabaseConfigured } from "@/lib/supabase";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/common/EmptyState";
import { StatusPill } from "@/components/common/StatusPill";
import { PriorityBadge } from "@/components/common/StatusPill";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";
import { format, differenceInDays, addDays, startOfWeek, startOfMonth, isWeekend, isSameDay } from "date-fns";
import {
  Tooltip, TooltipContent, TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  BarChart3,
  ZoomIn,
  ZoomOut,
  CalendarIcon,
  ChevronRight,
  Clock,
  User,
  Flag,
  ArrowRight,
  Maximize2,
  Filter,
  X,
} from "lucide-react";
import { motion } from "framer-motion";
import type { Project, Task } from "@/types";
import { ganttBarStartIso, hasNonEmptyDate } from "@/lib/gantt-task-dates";

type ZoomLevel = "day" | "week" | "month";

const STATUS_COLORS: Record<string, { bar: string; text: string }> = {
  todo: { bar: "bg-muted-foreground/50", text: "text-background" },
  "in-progress": { bar: "bg-primary", text: "text-primary-foreground" },
  done: { bar: "bg-success", text: "text-success-foreground" },
  blocked: { bar: "bg-destructive", text: "text-destructive-foreground" },
};

const PRIORITY_COLORS: Record<string, string> = {
  low: "border-l-muted-foreground/40",
  medium: "border-l-primary",
  high: "border-l-warning",
  urgent: "border-l-destructive",
};

export default function Gantt() {
  const location = useLocation();
  const user = useAppStore((s) => s.user);
  const storeProjects = useAppStore((s) => s.projects);
  const storeTasks = useAppStore((s) => s.tasks);
  const employees = useAppStore((s) => s.employees);
  const getUserById = useAppStore((s) => s.getUserById);

  const [dbTasks, setDbTasks] = useState<Task[] | undefined>(undefined);
  const [dbProjects, setDbProjects] = useState<Project[] | undefined>(undefined);

  const dbMode = isSupabaseConfigured && Boolean(user?.id);

  const projects = useMemo(() => {
    if (!dbMode || !user?.id) return storeProjects;
    const remote = dbProjects ?? [];
    const remoteIds = new Set(remote.map((p) => p.id));
    const pendingLocal = storeProjects.filter((p) => p.ownerId === user.id && !remoteIds.has(p.id));
    return [...remote, ...pendingLocal];
  }, [dbMode, user?.id, dbProjects, storeProjects]);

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
      return;
    }
    let cancelled = false;
    Promise.all([fetchTasksByProfileId(user.id), fetchProjectsByProfileId(user.id)]).then(([t, p]) => {
      if (!cancelled) {
        setDbTasks(t);
        setDbProjects(p);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [dbMode, user?.id, location.pathname]);

  const listLoading = dbMode && (dbTasks === undefined || dbProjects === undefined);

  const resolveAssignee = (task: Task): { name: string } | null => {
    if (!task.assigneeId) return null;
    const u = getUserById(task.assigneeId);
    if (u) return u;
    const emp = employees.find((e) => e.id === task.assigneeId);
    if (emp) return { name: emp.name };
    if (user?.id === task.assigneeId && user.name) return { name: user.name };
    return null;
  };

  const [projectId, setProjectId] = useState("");
  const [zoom, setZoom] = useState<ZoomLevel>("week");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [dateFrom, setDateFrom] = useState<Date | undefined>(undefined);
  const [dateTo, setDateTo] = useState<Date | undefined>(undefined);
  const [selectedTask, setSelectedTask] = useState<Task | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(max-width: 640px)").matches,
  );

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 640px)");
    const onChange = () => setCompact(mq.matches);
    onChange();
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  useEffect(() => {
    if (projects.length === 0) return;
    if (!projectId || !projects.some((p) => p.id === projectId)) {
      setProjectId(projects[0].id);
    }
  }, [projects, projectId]);

  const allProjectTasks = useMemo(
    () =>
      tasks.filter((t) => t.projectId === projectId && hasNonEmptyDate(t.dueDate)),
    [tasks, projectId]
  );

  const filteredTasks = useMemo(() => {
    return allProjectTasks.filter((t) => {
      if (statusFilter !== "all" && t.status !== statusFilter) return false;
      if (dateFrom && new Date(t.dueDate) < dateFrom) return false;
      if (dateTo && new Date(ganttBarStartIso(t)) > dateTo) return false;
      return true;
    });
  }, [allProjectTasks, statusFilter, dateFrom, dateTo]);

  // Timeline calculations
  const { paddedMin, paddedMax, totalDays, dayWidth, headers, subHeaders } = useMemo(() => {
    const allDates = filteredTasks.flatMap((t) => [new Date(ganttBarStartIso(t)), new Date(t.dueDate)]);
    const min = allDates.length ? new Date(Math.min(...allDates.map((d) => d.getTime()))) : new Date();
    const max = allDates.length ? new Date(Math.max(...allDates.map((d) => d.getTime()))) : new Date();

    const pMin = addDays(min, -5);
    const pMax = addDays(max, 10);
    const total = Math.max(1, differenceInDays(pMax, pMin));
    const dw =
      zoom === "day"
        ? compact
          ? 44
          : 60
        : zoom === "week"
          ? compact
            ? 22
            : 36
          : compact
            ? 8
            : 12;

    // Generate main + sub headers
    const mainH: { label: string; left: number; width: number }[] = [];
    const subH: { label: string; left: number; width: number; isWeekend: boolean; isToday: boolean }[] = [];
    const today = new Date();

    if (zoom === "day") {
      // Main: months, Sub: days
      const cursor = new Date(pMin);
      let currentMonth = -1;
      let monthStart = 0;
      while (cursor <= pMax) {
        const dayIdx = differenceInDays(cursor, pMin);
        const left = dayIdx * dw;
        if (cursor.getMonth() !== currentMonth) {
          if (currentMonth !== -1) {
            mainH[mainH.length - 1].width = left - monthStart;
          }
          mainH.push({ label: format(cursor, "MMM yyyy"), left, width: 0 });
          monthStart = left;
          currentMonth = cursor.getMonth();
        }
        subH.push({
          label: format(cursor, "d"),
          left,
          width: dw,
          isWeekend: isWeekend(cursor),
          isToday: isSameDay(cursor, today),
        });
        cursor.setDate(cursor.getDate() + 1);
      }
      if (mainH.length > 0) mainH[mainH.length - 1].width = total * dw - monthStart;
    } else if (zoom === "week") {
      // Main: months, Sub: weeks
      const cursor = startOfWeek(pMin, { weekStartsOn: 1 });
      let currentMonth = -1;
      let monthStart = 0;
      while (cursor <= pMax) {
        const dayIdx = Math.max(0, differenceInDays(cursor, pMin));
        const left = dayIdx * dw;
        if (cursor.getMonth() !== currentMonth) {
          if (currentMonth !== -1 && mainH.length > 0) {
            mainH[mainH.length - 1].width = left - monthStart;
          }
          mainH.push({ label: format(cursor, "MMM yyyy"), left, width: 0 });
          monthStart = left;
          currentMonth = cursor.getMonth();
        }
        const weekEnd = addDays(cursor, 6);
        subH.push({
          label: `${format(cursor, "d")}–${format(weekEnd, "d")}`,
          left,
          width: 7 * dw,
          isWeekend: false,
          isToday: today >= cursor && today <= weekEnd,
        });
        cursor.setDate(cursor.getDate() + 7);
      }
      if (mainH.length > 0) mainH[mainH.length - 1].width = total * dw - monthStart;
    } else {
      // Main: years, Sub: months
      const cursor = startOfMonth(pMin);
      let currentYear = -1;
      let yearStart = 0;
      while (cursor <= pMax) {
        const dayIdx = Math.max(0, differenceInDays(cursor, pMin));
        const left = dayIdx * dw;
        if (cursor.getFullYear() !== currentYear) {
          if (currentYear !== -1 && mainH.length > 0) {
            mainH[mainH.length - 1].width = left - yearStart;
          }
          mainH.push({ label: `${cursor.getFullYear()}`, left, width: 0 });
          yearStart = left;
          currentYear = cursor.getFullYear();
        }
        const daysInMonth = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0).getDate();
        subH.push({
          label: format(cursor, "MMM"),
          left,
          width: daysInMonth * dw,
          isWeekend: false,
          isToday: today.getMonth() === cursor.getMonth() && today.getFullYear() === cursor.getFullYear(),
        });
        cursor.setMonth(cursor.getMonth() + 1);
      }
      if (mainH.length > 0) mainH[mainH.length - 1].width = total * dw - yearStart;
    }

    return { paddedMin: pMin, paddedMax: pMax, totalDays: total, dayWidth: dw, headers: mainH, subHeaders: subH };
  }, [filteredTasks, zoom, compact]);

  const chartWidth = totalDays * dayWidth;
  const today = new Date();
  const todayLeft = differenceInDays(today, paddedMin) * dayWidth;
  const showToday = todayLeft > 0 && todayLeft < chartWidth;

  const stats = useMemo(() => ({
    total: allProjectTasks.length,
    done: allProjectTasks.filter((t) => t.status === "done").length,
    inProgress: allProjectTasks.filter((t) => t.status === "in-progress").length,
    blocked: allProjectTasks.filter((t) => t.status === "blocked").length,
  }), [allProjectTasks]);

  function openTaskDetail(task: Task) {
    setSelectedTask(task);
    setDrawerOpen(true);
  }

  function clearFilters() {
    setStatusFilter("all");
    setDateFrom(undefined);
    setDateTo(undefined);
  }

  const hasFilters = statusFilter !== "all" || dateFrom || dateTo;

  function scrollToToday() {
    if (scrollRef.current && showToday) {
      const w = scrollRef.current.clientWidth;
      scrollRef.current.scrollLeft = Math.max(0, todayLeft - w / 2);
    }
  }

  return (
    <div className="mx-auto max-w-[1400px] space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
      {/* Header */}
      <div className="flex min-w-0 flex-col gap-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground mb-2">Workspace</p>
            <h1 className="font-heading text-heading-lg">Timeline</h1>
            <p className="text-sm text-muted-foreground mt-1">Visualize tasks, dependencies, and overdue work.</p>
          </div>
          <Select value={projectId} onValueChange={setProjectId} disabled={listLoading || projects.length === 0}>
            <SelectTrigger className="h-10 w-full min-w-0 sm:h-9 sm:w-56 shrink-0">
              <SelectValue placeholder={listLoading ? "Loading projects…" : "Select project"} />
            </SelectTrigger>
            <SelectContent>
              {projects.map((p) => (
                <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {!listLoading && (
          <>
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          {[
            { label: "Total Tasks", value: stats.total, color: "text-foreground" },
            { label: "In Progress", value: stats.inProgress, color: "text-primary" },
            { label: "Completed", value: stats.done, color: "text-success" },
            { label: "Blocked", value: stats.blocked, color: "text-destructive" },
          ].map((s) => (
            <Card key={s.label} className="border-border/50">
              <CardContent className="p-3 flex items-center justify-between">
                <span className="text-xs text-muted-foreground">{s.label}</span>
                <span className={cn("text-lg font-bold", s.color)}>{s.value}</span>
              </CardContent>
            </Card>
          ))}
        </div>

        <div className="-mx-1 flex items-center gap-2 overflow-x-auto px-1 pb-1 sm:mx-0 sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0 sm:gap-3">
          {/* Zoom */}
          <div className="flex shrink-0 items-center overflow-hidden rounded-lg border border-border">
            {(["day", "week", "month"] as ZoomLevel[]).map((z) => (
              <Button
                key={z}
                variant={zoom === z ? "secondary" : "ghost"}
                size="sm"
                className="h-8 rounded-none text-xs capitalize"
                onClick={() => setZoom(z)}
              >
                {z === "day" && <ZoomIn className="mr-1 h-3 w-3" />}
                {z === "month" && <ZoomOut className="mr-1 h-3 w-3" />}
                {z}
              </Button>
            ))}
          </div>

          <Separator orientation="vertical" className="h-6 hidden sm:block" />

          {/* Date From */}
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className={cn("h-8 shrink-0 gap-1.5 text-xs", !dateFrom && "text-muted-foreground")}>
                <CalendarIcon className="h-3 w-3" />
                {dateFrom ? format(dateFrom, "MMM d, yyyy") : "From"}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={dateFrom}
                onSelect={setDateFrom}
                initialFocus
                className="p-3 pointer-events-auto"
              />
            </PopoverContent>
          </Popover>

          <ArrowRight className="h-3 w-3 text-muted-foreground hidden sm:block" />

          {/* Date To */}
          <Popover>
            <PopoverTrigger asChild>
              <Button variant="outline" size="sm" className={cn("h-8 shrink-0 gap-1.5 text-xs", !dateTo && "text-muted-foreground")}>
                <CalendarIcon className="h-3 w-3" />
                {dateTo ? format(dateTo, "MMM d, yyyy") : "To"}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-auto p-0" align="start">
              <Calendar
                mode="single"
                selected={dateTo}
                onSelect={setDateTo}
                initialFocus
                className="p-3 pointer-events-auto"
              />
            </PopoverContent>
          </Popover>

          <Separator orientation="vertical" className="h-6 hidden sm:block" />

          {/* Status filter */}
          <Select value={statusFilter} onValueChange={setStatusFilter}>
            <SelectTrigger className="h-8 w-[130px] shrink-0 text-xs">
              <Filter className="h-3 w-3 mr-1" />
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Status</SelectItem>
              <SelectItem value="todo">To Do</SelectItem>
              <SelectItem value="in-progress">In Progress</SelectItem>
              <SelectItem value="done">Done</SelectItem>
              <SelectItem value="blocked">Blocked</SelectItem>
            </SelectContent>
          </Select>

          {hasFilters && (
            <Button variant="ghost" size="sm" className="h-8 shrink-0 gap-1 text-xs text-muted-foreground" onClick={clearFilters}>
              <X className="h-3 w-3" /> Clear
            </Button>
          )}

          <div className="hidden flex-1 sm:block" />

          {showToday && (
            <Button variant="outline" size="sm" className="h-8 shrink-0 gap-1.5 text-xs sm:w-auto" onClick={scrollToToday}>
              <Maximize2 className="h-3 w-3" /> Today
            </Button>
          )}
        </div>
          </>
        )}
      </div>

      {listLoading ? (
        <div className="flex min-h-[min(68dvh,28rem)] items-center justify-center rounded-lg border border-border/50 bg-card/30 text-sm text-muted-foreground">
          Loading timeline…
        </div>
      ) : filteredTasks.length === 0 ? (
        <EmptyState
          icon={<BarChart3 className="h-8 w-8" />}
          title="No scheduled tasks"
          description="Add start/due dates to tasks or ask AI to generate a plan."
        />
      ) : (
        <Card className="min-w-0 overflow-hidden border-border/50 [--gantt-task-w:8rem] sm:[--gantt-task-w:11rem] md:[--gantt-task-w:15rem]">
          <div
            className={cn(
              "scrollbar-hide min-w-0 overflow-auto scroll-smooth overscroll-contain",
              "[-webkit-overflow-scrolling:touch] touch-pan-x touch-pan-y",
              "max-h-[min(68dvh,42rem)]",
            )}
            ref={scrollRef}
            style={
              {
                // used for background grid lines
                ["--gantt-col-w" as never]: `${dayWidth}px`,
              } as React.CSSProperties
            }
          >
            <div className="relative min-w-max" style={{ minWidth: `calc(var(--gantt-task-w) + ${chartWidth}px)` }}>
              {/* Double header */}
              <div className="sticky top-0 z-10 border-b border-border bg-card">
                {/* Main header (months/years) */}
                <div className="flex">
                  <div className="sticky left-0 z-20 w-[var(--gantt-task-w)] shrink-0 border-r border-border bg-card" />
                  <div
                    className={cn(
                      "relative min-w-0 flex-1",
                      "bg-[repeating-linear-gradient(to_right,transparent,transparent_calc(var(--gantt-col-w)_-_1px),hsl(var(--border)/0.25)_var(--gantt-col-w))]",
                    )}
                    style={{ height: 28 }}
                  >
                    {headers.map((h, i) => (
                      <div
                        key={i}
                        className="absolute top-0 text-[11px] font-semibold text-foreground border-l border-border/40 px-2 py-1.5 truncate"
                        style={{ left: h.left, width: h.width }}
                      >
                        {h.label}
                      </div>
                    ))}
                  </div>
                </div>
                {/* Sub header (days/weeks) */}
                <div className="flex border-t border-border/50">
                  <div className="sticky left-0 z-20 w-[var(--gantt-task-w)] shrink-0 border-r border-border bg-card px-2 py-1.5 sm:px-3">
                    <span className="text-[10px] font-medium uppercase tracking-wider text-muted-foreground">Task</span>
                  </div>
                  <div
                    className={cn(
                      "relative min-w-0 flex-1",
                      "bg-[repeating-linear-gradient(to_right,transparent,transparent_calc(var(--gantt-col-w)_-_1px),hsl(var(--border)/0.25)_var(--gantt-col-w))]",
                    )}
                    style={{ height: 26 }}
                  >
                    {subHeaders.map((sh, i) => (
                      <div
                        key={i}
                        className={cn(
                          "absolute top-0 text-[10px] text-muted-foreground border-l border-border/30 px-1 py-1.5 truncate",
                          sh.isWeekend && "bg-muted/30",
                          sh.isToday && "bg-primary/8 font-semibold text-primary"
                        )}
                        style={{ left: sh.left, width: sh.width }}
                      >
                        {sh.label}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Task rows */}
              {filteredTasks.map((task, idx) => {
                const start = new Date(ganttBarStartIso(task));
                const end = new Date(task.dueDate);
                const left = differenceInDays(start, paddedMin) * dayWidth;
                const width = Math.max(dayWidth, differenceInDays(end, start) * dayWidth);
                const assignee = task.assigneeId ? resolveAssignee(task) : null;
                const colors = STATUS_COLORS[task.status] || STATUS_COLORS.todo;
                const isOverdue = task.status !== "done" && end < today;
                const progressPct = task.status === "done" ? 100 : task.status === "in-progress" ? 50 : 0;

                return (
                  <motion.div
                    key={task.id}
                    initial={{ opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: idx * 0.03 }}
                    className={cn(
                      "flex border-b border-border/30 last:border-0 hover:bg-muted/20 transition-colors cursor-pointer group",
                      `border-l-2 ${PRIORITY_COLORS[task.priority] || ""}`
                    )}
                    onClick={() => openTaskDetail(task)}
                  >
                    {/* Task label panel */}
                    <div className="sticky left-0 z-[5] flex w-[var(--gantt-task-w)] shrink-0 items-center gap-2 border-r border-border bg-card/95 backdrop-blur supports-[backdrop-filter]:bg-card/80 px-2 py-2.5 sm:gap-2.5 sm:px-3">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-medium truncate group-hover:text-primary transition-colors">{task.title}</p>
                        <div className="flex items-center gap-2 mt-0.5">
                          {assignee ? (
                            <div className="flex items-center gap-1">
                              <div className="h-4 w-4 rounded-full bg-primary/10 text-primary flex items-center justify-center text-[8px] font-bold shrink-0">
                                {assignee.name.charAt(0)}
                              </div>
                              <span className="text-[11px] text-muted-foreground truncate">{assignee.name}</span>
                            </div>
                          ) : (
                            <span className="text-[11px] text-muted-foreground/50">Unassigned</span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Timeline area */}
                    <div
                      className={cn(
                        "relative flex-1",
                        "bg-[repeating-linear-gradient(to_right,transparent,transparent_calc(var(--gantt-col-w)_-_1px),hsl(var(--border)/0.18)_var(--gantt-col-w))]",
                      )}
                      style={{ height: 52 }}
                    >
                      {/* Weekend shading for day view */}
                      {zoom === "day" && subHeaders.filter((sh) => sh.isWeekend).map((sh, i) => (
                        <div key={i} className="absolute top-0 bottom-0 bg-muted/20" style={{ left: sh.left, width: sh.width }} />
                      ))}

                      {/* Task bar */}
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <div
                            className={cn(
                              "absolute top-2.5 h-7 rounded-md transition-all group-hover:shadow-md",
                              colors.bar,
                              isOverdue && "ring-1 ring-destructive/50",
                              task.status === "done" && "opacity-60"
                            )}
                            style={{ left, width }}
                          >
                            {/* Progress fill */}
                            {progressPct > 0 && progressPct < 100 && (
                              <div
                                className="absolute inset-y-0 left-0 rounded-l-md bg-foreground/10"
                                style={{ width: `${progressPct}%` }}
                              />
                            )}
                            {/* Label */}
                            {width > 50 && (
                              <span className={cn("px-2 text-[10px] font-medium leading-7 truncate block relative z-10", colors.text)}>
                                {task.title}
                              </span>
                            )}
                            {/* Overdue indicator */}
                            {isOverdue && (
                              <div className="absolute -top-1 -right-1 h-3 w-3 rounded-full bg-destructive border-2 border-card" />
                            )}
                          </div>
                        </TooltipTrigger>
                        <TooltipContent side="top" className="max-w-xs">
                          <div className="space-y-1.5">
                            <p className="font-semibold text-sm">{task.title}</p>
                            <div className="flex items-center gap-2 text-xs text-muted-foreground">
                              <Clock className="h-3 w-3" />
                              {format(start, "MMM d")} → {format(end, "MMM d, yyyy")}
                            </div>
                            <div className="flex items-center gap-2">
                              <StatusPill status={task.status} />
                              <PriorityBadge priority={task.priority} />
                            </div>
                            {assignee && (
                              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                                <User className="h-3 w-3" /> {assignee.name}
                              </div>
                            )}
                            {isOverdue && (
                              <p className="text-xs font-medium text-destructive">
                                Overdue by {differenceInDays(today, end)} days
                              </p>
                            )}
                          </div>
                        </TooltipContent>
                      </Tooltip>

                      {/* Dependency arrows */}
                      {task.dependencies.map((depId) => {
                        const dep = filteredTasks.find((t) => t.id === depId);
                        if (!dep) return null;
                        const depEnd = differenceInDays(new Date(dep.dueDate), paddedMin) * dayWidth;
                        return (
                          <svg key={depId} className="absolute top-0 left-0 pointer-events-none" style={{ width: chartWidth, height: 52 }}>
                            <line
                              x1={depEnd}
                              y1={26}
                              x2={left}
                              y2={26}
                              stroke="hsl(var(--muted-foreground))"
                              strokeWidth={1}
                              strokeDasharray="4 2"
                              opacity={0.3}
                            />
                            <polygon
                              points={`${left},22 ${left},30 ${left - 4},26`}
                              fill="hsl(var(--muted-foreground))"
                              opacity={0.3}
                            />
                          </svg>
                        );
                      })}
                    </div>
                  </motion.div>
                );
              })}

              {/* Today line */}
              {showToday && (
                <div
                  className="pointer-events-none absolute bottom-0 top-0 z-20 w-px bg-destructive/60"
                  style={{ left: `calc(var(--gantt-task-w) + ${todayLeft}px)` }}
                >
                  <div className="absolute -left-3 top-0 rounded-b bg-destructive/10 px-1 py-0.5 text-[8px] font-bold text-destructive sm:-left-[18px] sm:text-[9px]">
                    TODAY
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Legend */}
          <div className="scrollbar-hide flex items-center gap-3 overflow-x-auto border-t border-border bg-muted/20 p-2 sm:gap-4 sm:p-3">
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Status:</span>
            {Object.entries(STATUS_COLORS).map(([status, colors]) => (
              <div key={status} className="flex items-center gap-1.5">
                <div className={cn("h-2.5 w-6 rounded-sm", colors.bar)} />
                <span className="capitalize text-[11px] text-muted-foreground">{status.replace("-", " ")}</span>
              </div>
            ))}
            <Separator orientation="vertical" className="hidden h-4 sm:block" />
            <span className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">Priority:</span>
            {["low", "medium", "high", "urgent"].map((p) => (
              <div key={p} className="flex items-center gap-1.5">
                <div className={cn("h-3 w-0.5 rounded-full", p === "low" ? "bg-muted-foreground/40" : p === "medium" ? "bg-primary" : p === "high" ? "bg-warning" : "bg-destructive")} />
                <span className="capitalize text-[11px] text-muted-foreground">{p}</span>
              </div>
            ))}
            <Separator orientation="vertical" className="hidden h-4 sm:block" />
            <div className="flex items-center gap-1.5">
              <div className="h-2.5 w-2.5 rounded-full border-2 border-card bg-destructive" />
              <span className="text-[11px] text-muted-foreground">Overdue</span>
            </div>
          </div>
        </Card>
      )}

      {/* Task Detail Drawer */}
      <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
        <SheetContent className="sm:max-w-md">
          {selectedTask && (
            <>
              <SheetHeader>
                <SheetTitle className="text-lg">{selectedTask.title}</SheetTitle>
              </SheetHeader>
              <div className="mt-6 space-y-5">
                <div className="flex items-center gap-3">
                  <StatusPill status={selectedTask.status} />
                  <PriorityBadge priority={selectedTask.priority} />
                </div>

                {selectedTask.description && (
                  <div>
                    <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider mb-1">Description</p>
                    <p className="text-sm text-foreground">{selectedTask.description}</p>
                  </div>
                )}

                <Separator />

                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider mb-1">Start Date</p>
                    <div className="flex items-center gap-1.5 text-sm">
                      <CalendarIcon className="h-3.5 w-3.5 text-muted-foreground" />
                      {selectedTask.startDate ? format(new Date(selectedTask.startDate), "MMM d, yyyy") : "—"}
                    </div>
                  </div>
                  <div>
                    <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider mb-1">Due Date</p>
                    <div className="flex items-center gap-1.5 text-sm">
                      <CalendarIcon className="h-3.5 w-3.5 text-muted-foreground" />
                      {format(new Date(selectedTask.dueDate), "MMM d, yyyy")}
                    </div>
                  </div>
                </div>

                <div>
                  <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider mb-1">Assignee</p>
                  {selectedTask.assigneeId ? (
                    <div className="flex items-center gap-2">
                      <div className="h-7 w-7 rounded-full bg-primary/10 text-primary flex items-center justify-center text-xs font-bold">
                        {resolveAssignee(selectedTask)?.name.charAt(0) || "?"}
                      </div>
                      <span className="text-sm">{resolveAssignee(selectedTask)?.name || "Unknown"}</span>
                    </div>
                  ) : (
                    <span className="text-sm text-muted-foreground">Unassigned</span>
                  )}
                </div>

                {selectedTask.dependencies.length > 0 && (
                  <div>
                    <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider mb-1">Dependencies</p>
                    <div className="space-y-1">
                      {selectedTask.dependencies.map((depId) => {
                        const dep = tasks.find((t) => t.id === depId);
                        return dep ? (
                          <div key={depId} className="flex items-center gap-2 text-sm">
                            <ChevronRight className="h-3 w-3 text-muted-foreground" />
                            <span>{dep.title}</span>
                            <StatusPill status={dep.status} />
                          </div>
                        ) : null;
                      })}
                    </div>
                  </div>
                )}

                {selectedTask.estimateHours && (
                  <div>
                    <p className="text-xs text-muted-foreground font-medium uppercase tracking-wider mb-1">Estimate</p>
                    <p className="text-sm">{selectedTask.estimateHours}h</p>
                  </div>
                )}

                <Separator />

                <div className="flex items-center gap-4 text-xs text-muted-foreground">
                  <span>Created: {format(new Date(selectedTask.createdAt), "MMM d, yyyy")}</span>
                  <span>Updated: {format(new Date(selectedTask.updatedAt), "MMM d, yyyy")}</span>
                </div>
              </div>
            </>
          )}
        </SheetContent>
      </Sheet>
    </div>
  );
}