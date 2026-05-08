import { useMemo, useEffect, useState } from "react";
import { motion } from "framer-motion";
import { Link, useLocation } from "react-router-dom";
import { useAppStore } from "@/store/useAppStore";
import { StatusPill } from "@/components/common/StatusPill";
import { getProjectDisplayStatus } from "@/lib/project-status";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  fetchProjectsByProfileId,
  fetchTasksByProfileId,
  fetchMilestonesByProfileId,
} from "@/lib/project-detail-db";
import { isSupabaseConfigured } from "@/lib/supabase";
import type { Milestone, Project, Task } from "@/types";
import {
  FolderKanban,
  CheckSquare,
  TrendingUp,
  Target,
  ArrowRight,
  Plus,
} from "lucide-react";

const fadeUp = {
  initial: { opacity: 0, y: 6 },
  animate: { opacity: 1, y: 0 },
  transition: { duration: 0.25, ease: "easeOut" as const },
};

export default function Dashboard() {
  const location = useLocation();
  const user = useAppStore((s) => s.user);
  const storeProjects = useAppStore((s) => s.projects);
  const storeTasks = useAppStore((s) => s.tasks);
  const storeMilestones = useAppStore((s) => s.milestones);

  const [dbProjects, setDbProjects] = useState<Project[] | undefined>(undefined);
  const [dbTasks, setDbTasks] = useState<Task[] | undefined>(undefined);
  const [dbMilestones, setDbMilestones] = useState<Milestone[] | undefined>(undefined);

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

  const milestones = useMemo(() => {
    if (!dbMode || !user?.id) return storeMilestones;
    const remote = dbMilestones ?? [];
    const remoteIds = new Set(remote.map((m) => m.id));
    const pendingLocal = storeMilestones.filter((m) => {
      const proj = projects.find((p) => p.id === m.projectId);
      return proj?.ownerId === user.id && !remoteIds.has(m.id);
    });
    return [...remote, ...pendingLocal];
  }, [dbMode, user?.id, dbMilestones, storeMilestones, projects]);

  useEffect(() => {
    if (!dbMode || !user?.id) {
      setDbProjects(undefined);
      setDbTasks(undefined);
      setDbMilestones(undefined);
      return;
    }
    let cancelled = false;
    Promise.all([
      fetchProjectsByProfileId(user.id),
      fetchTasksByProfileId(user.id),
      fetchMilestonesByProfileId(user.id),
    ]).then(([p, t, m]) => {
      if (!cancelled) {
        setDbProjects(p);
        setDbTasks(t);
        setDbMilestones(m);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [dbMode, user?.id, location.pathname]);

  const listLoading = dbMode && (dbProjects === undefined || dbTasks === undefined || dbMilestones === undefined);

  const recentProjectsSorted = useMemo(() => {
    return [...projects].sort(
      (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
    );
  }, [projects]);

  const activeProjects = projects.filter((p) => getProjectDisplayStatus(p) === "active").length;
  const pendingTasks = tasks.filter((t) => t.status !== "done").length;
  const avgProgress = projects.length
    ? Math.round(projects.reduce((a, p) => a + p.progress, 0) / projects.length)
    : 0;
  const upcomingMilestones = milestones.filter((m) => m.status === "upcoming").length;

  const kpis = [
    { label: "Active projects", value: activeProjects, icon: FolderKanban, hint: "+2 this week" },
    {
      label: "Open tasks",
      value: pendingTasks,
      icon: CheckSquare,
      hint: `${tasks.filter((t) => t.status === "blocked").length} blocked`,
    },
    { label: "Avg progress", value: `${avgProgress}%`, icon: TrendingUp, hint: "across all projects" },
    { label: "Upcoming milestones", value: upcomingMilestones, icon: Target, hint: "this quarter" },
  ];

  const recentTasks = useMemo(() => {
    const open = tasks.filter((t) => t.status !== "done");
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const weekEnd = new Date(today);
    weekEnd.setDate(weekEnd.getDate() + 7);
    const inWeek = open.filter((t) => {
      if (!t.dueDate?.trim()) return false;
      const d = new Date(`${t.dueDate}T12:00:00`);
      return !Number.isNaN(d.getTime()) && d >= today && d <= weekEnd;
    });
    const pool = inWeek.length > 0 ? inWeek : open;
    return [...pool]
      .sort((a, b) => {
        const ad = a.dueDate?.trim() ? new Date(a.dueDate).getTime() : Number.POSITIVE_INFINITY;
        const bd = b.dueDate?.trim() ? new Date(b.dueDate).getTime() : Number.POSITIVE_INFINITY;
        return ad - bd;
      })
      .slice(0, 6);
  }, [tasks]);

  return (
    <div className="px-6 lg:px-8 py-8 max-w-[1200px] mx-auto space-y-10">
      <motion.div {...fadeUp} className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground mb-2">Today</p>
          <h1 className="font-heading text-heading-lg">
            Good to see you, {user?.name?.split(" ")[0] || "there"}.
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            Here's what's moving across your workspace.
          </p>
        </div>
        <div className="flex gap-2">
          <Link to="/app/chat">
            <Button variant="outline" size="sm">
              Ask AI
            </Button>
          </Link>
          <Link to="/app/projects">
            <Button size="sm" className="gap-1.5">
              <Plus className="h-3.5 w-3.5" /> New project
            </Button>
          </Link>
        </div>
      </motion.div>

      {listLoading ? (
        <div className="flex min-h-[12rem] items-center justify-center rounded-lg border border-border/50 bg-card/30 text-sm text-muted-foreground">
          Loading workspace…
        </div>
      ) : (
        <>
          <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
            {kpis.map((k, i) => (
              <motion.div
                key={k.label}
                {...fadeUp}
                transition={{ duration: 0.25, delay: i * 0.04, ease: "easeOut" }}
                className="rounded-lg border border-border bg-card p-5 hover:border-border/80 transition-colors"
              >
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">{k.label}</span>
                  <k.icon className="h-3.5 w-3.5 text-muted-foreground" />
                </div>
                <div className="mt-2.5 font-heading text-[1.75rem] font-semibold tracking-tight">
                  {k.value}
                </div>
                <div className="mt-1 text-[11px] text-muted-foreground">{k.hint}</div>
              </motion.div>
            ))}
          </div>

          <div className="grid gap-5 lg:grid-cols-5">
            <motion.div {...fadeUp} className="lg:col-span-3 rounded-lg border border-border bg-card">
              <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
                <div>
                  <h2 className="text-sm font-semibold">Recent projects</h2>
                  <p className="text-[11px] text-muted-foreground">Most recently updated</p>
                </div>
                <Link
                  to="/app/projects"
                  className="text-xs text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1"
                >
                  View all <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
              <ul className="divide-y divide-border">
                {recentProjectsSorted.slice(0, 4).map((project) => (
                  <li key={project.id}>
                    <Link
                      to={`/app/projects/${project.id}`}
                      className="flex items-center gap-4 px-5 py-3.5 hover:bg-muted/40 transition-colors"
                    >
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1.5">
                          <span className="text-sm font-medium truncate">{project.name}</span>
                          <StatusPill status={getProjectDisplayStatus(project)} />
                        </div>
                        <div className="flex items-center gap-3">
                          <Progress value={project.progress} className="h-1 flex-1" />
                          <span className="text-[11px] font-mono text-muted-foreground tabular-nums w-9 text-right">
                            {project.progress}%
                          </span>
                        </div>
                      </div>
                      <ArrowRight className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    </Link>
                  </li>
                ))}
              </ul>
            </motion.div>

            <motion.div {...fadeUp} className="lg:col-span-2 rounded-lg border border-border bg-card">
              <div className="flex items-center justify-between border-b border-border px-5 py-3.5">
                <div>
                  <h2 className="text-sm font-semibold">Due soon</h2>
                  <p className="text-[11px] text-muted-foreground">Next 7 days</p>
                </div>
                <Link
                  to="/app/tasks"
                  className="text-xs text-muted-foreground hover:text-foreground transition-colors flex items-center gap-1"
                >
                  All tasks <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
              <ul className="divide-y divide-border">
                {recentTasks.length === 0 && (
                  <li className="px-5 py-8 text-center text-xs text-muted-foreground">
                    No pending tasks. You're all caught up.
                  </li>
                )}
                {recentTasks.map((task) => {
                  const project = projects.find((p) => p.id === task.projectId);
                  return (
                    <li key={task.id} className="px-5 py-3 hover:bg-muted/40 transition-colors">
                      <div className="flex items-start gap-3">
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">{task.title}</p>
                          <p className="text-[11px] text-muted-foreground truncate">
                            {project?.name} · {task.dueDate || "No due date"}
                          </p>
                        </div>
                        <StatusPill status={task.status} />
                      </div>
                    </li>
                  );
                })}
              </ul>
            </motion.div>
          </div>
        </>
      )}
    </div>
  );
}
