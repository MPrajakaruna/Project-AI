import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { motion } from "framer-motion";
import { useAppStore } from "@/store/useAppStore";
import { StatusPill } from "@/components/common/StatusPill";
import { AvatarGroup } from "@/components/common/AvatarGroup";
import { EmptyState } from "@/components/common/EmptyState";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Progress } from "@/components/ui/progress";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger, DialogFooter
} from "@/components/ui/dialog";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue
} from "@/components/ui/select";
import { Plus, Search, Grid3X3, List, FolderKanban, Calendar, ArrowRight, Upload, FileText, Check } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import type { DigitalReceipt, Employee, Project, ProjectAttachment, Task } from "@/types";
import { DigitalReceiptPreview } from "@/components/receipt/DigitalReceiptPreview";
import { getProjectDisplayStatus } from "@/lib/project-status";
import { mergeProjectPoolsForNextRef, peekNextProjectReferenceId } from "@/lib/peek-next-project-id";
import { insertProjectRecord } from "@/lib/projects-db";
import {
  fetchEmployeesByProfileId,
  fetchProjectsByProfileId,
  syncProjectChildrenToSupabase,
  updateEmployeeInDb,
} from "@/lib/project-detail-db";
import { isSupabaseConfigured } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { DatePicker } from "@/components/ui/date-picker";

/** Five-step wizard: Basics → Team → Payment → Review → Receipt & create */
type CreateStep = 0 | 1 | 2 | 3 | 4;

const STEP_LABELS = ["Basics", "Team", "Payment", "Review", "Receipt"] as const;

type DraftTask = {
  id: string;
  title: string;
  dueDate: string;
  priority: Task["priority"];
};

function formatBytes(bytes: number) {
  if (!bytes) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.min(sizes.length - 1, Math.floor(Math.log(bytes) / Math.log(k)));
  const value = bytes / Math.pow(k, i);
  return `${value.toFixed(value >= 10 || i === 0 ? 0 : 1)} ${sizes[i]}`;
}

async function fileToAttachment(file: File): Promise<ProjectAttachment> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
  return { name: file.name, mimeType: file.type || "application/octet-stream", size: file.size, dataUrl };
}

export default function Projects() {
  const { projects: storeProjects, user, employees: storeEmployees, addProject, addTask, assignEmployeeToProject, computeProjectProgress, getProjectEmployees } = useAppStore();
  const [dbProjects, setDbProjects] = useState<Project[] | undefined>(undefined);
  const [dbEmployees, setDbEmployees] = useState<Employee[] | undefined>(undefined);
  const [listVersion, setListVersion] = useState(0);

  const dbMode = isSupabaseConfigured && Boolean(user?.id);
  const listLoading = dbMode && dbProjects === undefined;

  const employees = useMemo(() => {
    if (!dbMode || !user?.id) return storeEmployees;
    if (dbEmployees === undefined) return [];
    return dbEmployees;
  }, [dbMode, user?.id, dbEmployees, storeEmployees]);
  /** In DB mode the list is loaded from Supabase; merge in-session rows this user created until sync succeeds. */
  const projects = useMemo(() => {
    if (!dbMode || !user?.id) return storeProjects;
    const remote = dbProjects ?? [];
    const remoteIds = new Set(remote.map((p) => p.id));
    const pendingLocal = storeProjects.filter((p) => p.ownerId === user.id && !remoteIds.has(p.id));
    return [...remote, ...pendingLocal];
  }, [dbMode, user?.id, dbProjects, storeProjects]);

  const [search, setSearch] = useState("");
  const [view, setView] = useState<"grid" | "list">("grid");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [sortBy, setSortBy] = useState("recent");
  const { toast } = useToast();

  useEffect(() => {
    if (!dbMode || !user?.id) {
      setDbProjects(undefined);
      setDbEmployees(undefined);
      return;
    }
    let cancelled = false;
    Promise.all([fetchProjectsByProfileId(user.id), fetchEmployeesByProfileId(user.id)]).then(([rows, emps]) => {
      if (!cancelled) {
        setDbProjects(rows);
        setDbEmployees(emps);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [dbMode, user?.id, listVersion]);

  // Create project wizard state
  const [step, setStep] = useState<CreateStep>(0);
  const [formName, setFormName] = useState("");
  const [formCustomerName, setFormCustomerName] = useState("");
  const [formCustomerMobile, setFormCustomerMobile] = useState("");
  const [formDeliveryDate, setFormDeliveryDate] = useState("");
  const [formEmployeeIds, setFormEmployeeIds] = useState<string[]>([]);
  const [draftTasks, setDraftTasks] = useState<DraftTask[]>([]);
  const [formProjectPrice, setFormProjectPrice] = useState<string>("");
  const [formAdvanceAmount, setFormAdvanceAmount] = useState<string>("");
  const [formEvidence, setFormEvidence] = useState<ProjectAttachment | null>(null);
  const [formProposal, setFormProposal] = useState<ProjectAttachment | null>(null);
  const [formDesc, setFormDesc] = useState("");
  const [formStart, setFormStart] = useState("");
  const [formWantReceipt, setFormWantReceipt] = useState<boolean | null>(null);
  const [formReceiptCompanyName, setFormReceiptCompanyName] = useState("");
  const [formReceiptCustomerEmail, setFormReceiptCustomerEmail] = useState("");
  const [formReceiptBalanceDueDate, setFormReceiptBalanceDueDate] = useState("");
  const [formReceiptNotes, setFormReceiptNotes] = useState("");

  const wizardProgress = useMemo(() => {
    const total = 5;
    return Math.round(((step + 1) / total) * 100);
  }, [step]);

  useEffect(() => {
    if (step !== 4 || !dialogOpen) return;
    const org = user?.organization;
    if (org?.name?.trim()) {
      setFormReceiptCompanyName((prev) => (prev.trim() ? prev : org.name.trim()));
    }
  }, [step, dialogOpen, user?.organization]);

  const resetWizard = () => {
    setStep(0);
    setFormName("");
    setFormCustomerName("");
    setFormCustomerMobile("");
    setFormDeliveryDate("");
    setFormEmployeeIds([]);
    setDraftTasks([]);
    setFormProjectPrice("");
    setFormAdvanceAmount("");
    setFormEvidence(null);
    setFormProposal(null);
    setFormDesc("");
    setFormStart("");
    setFormWantReceipt(null);
    setFormReceiptCompanyName("");
    setFormReceiptCustomerEmail("");
    setFormReceiptBalanceDueDate("");
    setFormReceiptNotes("");
  };

  const todayPreview = useMemo(() => new Date().toISOString().split("T")[0], []);
  const upcomingProjectReferenceId = useMemo(
    () =>
      peekNextProjectReferenceId(
        mergeProjectPoolsForNextRef(storeProjects, dbMode ? dbProjects : null),
      ),
    [storeProjects, dbProjects, dbMode],
  );

  const filtered = projects
    .filter((p) => p.name.toLowerCase().includes(search.toLowerCase()))
    .sort((a, b) => {
      if (sortBy === "name") return a.name.localeCompare(b.name);
      if (sortBy === "status") return getProjectDisplayStatus(a).localeCompare(getProjectDisplayStatus(b));
      return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
    });

  const validateStep = (s: CreateStep) => {
    if (s === 0) {
      if (!formName.trim()) return "Project name is required";
      if (!formCustomerName.trim()) return "Customer name is required";
      if (!formCustomerMobile.trim()) return "Mobile number is required";
      if (!/^[+\d][\d\s-]{7,}$/.test(formCustomerMobile.trim())) return "Enter a valid mobile number";
      if (!formDeliveryDate) return "Project delivery date is required";
      if (formStart && formStart > formDeliveryDate) {
        return "Start date can't be after the delivery deadline";
      }
    }
    if (s === 2) {
      if (!formProjectPrice.trim()) return "Project price is required";
      const price = Number(formProjectPrice);
      if (Number.isNaN(price) || price <= 0) return "Project price must be a positive number";
      if (!formAdvanceAmount.trim()) return "Customer advance payment is required";
      const advance = Number(formAdvanceAmount);
      if (Number.isNaN(advance) || advance < 0) return "Advance payment must be a valid number";
      if (advance > price) return "Advance payment can't be greater than the project price";
      if (!formEvidence) return "Payment slip attachment is required";
    }
    if (s === 4) {
      if (formWantReceipt === null) return "Choose whether to issue a professional digital receipt";
      if (formWantReceipt) {
        if (!formReceiptCompanyName.trim()) return "Company / issuer name is required for the receipt";
        if (!formReceiptBalanceDueDate) return "Balance payment due date is required";
      }
    }
    return null;
  };

  const goNext = () => {
    if (step >= 4) return;
    const err = validateStep(step);
    if (err) {
      toast({ title: err, variant: "destructive" });
      return;
    }
    setStep((prev) => Math.min(4, prev + 1) as CreateStep);
  };

  const goBack = () => setStep((prev) => Math.max(0, prev - 1) as CreateStep);

  const handleFinalCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    for (const s of [0, 2, 4] as CreateStep[]) {
      const err = validateStep(s);
      if (err) {
        toast({ title: err, variant: "destructive" });
        setStep(s);
        return;
      }
    }

    const today = new Date().toISOString().split("T")[0];
    const orgProfile = useAppStore.getState().user?.organization;
    const price = Number(formProjectPrice);
    const advance = Number(formAdvanceAmount);
    const balanceDue = Math.max(0, (Number.isFinite(price) ? price : 0) - (Number.isFinite(advance) ? advance : 0));
    const ownerId = user?.id || "u1";
    const memberIds = [ownerId];

    const mergedForId = mergeProjectPoolsForNextRef(useAppStore.getState().projects, dbProjects);
    const nextProjectRef = peekNextProjectReferenceId(mergedForId);

    let digitalReceipt: DigitalReceipt | undefined;
    if (formWantReceipt) {
      digitalReceipt = {
        issuerCompanyName: formReceiptCompanyName.trim(),
        issuerLogoUrl: orgProfile?.logoUrl ?? undefined,
        customerEmail: formReceiptCustomerEmail.trim() || undefined,
        balancePaymentDue: formReceiptBalanceDueDate,
        projectDeliveryDeadline: formDeliveryDate,
        notes: formReceiptNotes.trim() || undefined,
        issuedOn: today,
        snapshot: {
          projectName: formName.trim(),
          projectReferenceId: nextProjectRef,
          customerName: formCustomerName.trim(),
          customerMobile: formCustomerMobile.trim(),
          totalPrice: price,
          advancePaid: advance,
          balanceDue,
        },
      };
    }

    const projectId = addProject(
      {
        name: formName.trim(),
        description: formDesc,
        status: "active",
        startDate: formStart || today,
        endDate: formDeliveryDate,
        customerName: formCustomerName.trim(),
        customerMobile: formCustomerMobile.trim(),
        deliveryDate: formDeliveryDate,
        projectPrice: Number.isFinite(price) && price > 0 ? price : undefined,
        advancePaymentAmount: Number.isFinite(advance) ? advance : undefined,
        advancePaymentEvidence: formEvidence,
        proposalDocument: formProposal,
        digitalReceipt,
        ownerId,
        memberIds,
      },
      { existingProjectsForNextRef: mergedForId },
    );

    // Assign employees to project (team)
    for (const eid of formEmployeeIds) {
      try { assignEmployeeToProject(eid, projectId); } catch { /* noop */ }
    }

    // Create initial tasks (if any)
    const listsForProject = useAppStore.getState().taskLists.filter((tl) => tl.projectId === projectId);
    const backlogList =
      listsForProject.find((tl) => tl.name === "Backlog") ?? listsForProject.sort((a, b) => a.order - b.order)[0];
    const backlogId = backlogList?.id ?? "";
    for (const t of draftTasks) {
      if (!t.title.trim()) continue;
      if (!backlogId) {
        toast({
          title: "Couldn't attach draft tasks",
          description: "Task lists weren't ready — create tasks from the project page.",
          variant: "destructive",
        });
        break;
      }
      addTask({
        projectId,
        taskListId: backlogId,
        title: t.title.trim(),
        status: "todo",
        priority: t.priority,
        dueDate: t.dueDate || formDeliveryDate || "",
        dependencies: [],
      });
    }

    const createdProject = useAppStore.getState().projects.find((p) => p.id === projectId);
    const createdName = formName.trim();
    let cloudSyncError: string | undefined;
    if (createdProject) {
      const sync = await insertProjectRecord(createdProject);
      if (!sync.ok && "message" in sync) {
        cloudSyncError = sync.message;
      } else if (!sync.ok && "skipped" in sync && sync.skipped) {
        cloudSyncError =
          "Supabase URL/anonymous key are missing (.env) — the project was created locally only.";
      } else if (sync.ok) {
        const cs = await syncProjectChildrenToSupabase(projectId);
        if (!cs.ok) cloudSyncError = cs.message;
        else if (dbMode && user?.id && formEmployeeIds.length > 0) {
          for (const eid of formEmployeeIds) {
            const emp =
              employees.find((x) => x.id === eid) ||
              dbEmployees?.find((x) => x.id === eid) ||
              storeEmployees.find((x) => x.id === eid);
            if (!emp) continue;
            const nextIds = [...new Set([...emp.assignedProjectIds, projectId])];
            const er = await updateEmployeeInDb(eid, { assignedProjectIds: nextIds, status: "active" });
            if (!er.ok && !cloudSyncError) cloudSyncError = er.message;
          }
        }
      }
    }
    setListVersion((v) => v + 1);

    setDialogOpen(false);
    resetWizard();

    requestAnimationFrame(() => {
      if (cloudSyncError) {
        toast({
          title: "Saved locally — cloud sync failed",
          description: `${createdName} was added to this device. ${cloudSyncError}`,
          variant: "destructive",
        });
      } else {
        toast({
          title: "Project created successfully",
          description: `${createdName} is in your workspace. You can open it from the list anytime.`,
        });
      }
    });
  };

  const getEmployeeAvatars = (p: (typeof projects)[0]) =>
    getProjectEmployees(p.id).map((e) => ({ id: e.id, name: e.name }));

  return (
    <div className="px-6 lg:px-8 py-8 max-w-[1200px] mx-auto space-y-7">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground mb-2">Workspace</p>
          <p className="text-sm text-muted-foreground mt-0.5">
            {listLoading
              ? "Loading projects…"
              : `${projects.length} total · ${projects.filter((p) => getProjectDisplayStatus(p) === "active").length} active`}
          </p>
        </div>
        <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
          <DialogTrigger asChild>
            <Button size="sm" className="gap-1.5">
              <Plus className="h-3.5 w-3.5" /> New project
            </Button>
          </DialogTrigger>
          <DialogContent
            className={cn(
              "flex max-h-[min(92dvh,56rem)] w-[calc(100vw-1rem)] flex-col gap-0 overflow-hidden p-3 sm:w-full sm:max-h-[92dvh] sm:p-5",
              step === 4 && formWantReceipt ? "max-w-[min(100vw-1rem,56rem)]" : "max-w-[min(100vw-1rem,28rem)] sm:max-w-[min(100vw-2rem,36rem)]",
              "min-h-0 translate-y-[-50%]",
            )}
          >
            <DialogHeader className="shrink-0 space-y-0 pb-3 text-left">
              <DialogTitle>Create project</DialogTitle>
            </DialogHeader>

            <div className="flex min-h-0 flex-1 flex-col">
              {/* Progress — stays fixed above scroll */}
              <div className="shrink-0 space-y-2.5 border-b border-border/60 pb-3">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs text-muted-foreground">
                    Step {step + 1} of 5 · {STEP_LABELS[step]}
                  </p>
                  <p className="text-xs tabular-nums text-muted-foreground">{wizardProgress}%</p>
                </div>
                <Progress value={wizardProgress} className="h-1.5 sm:h-2" />
                {/* Mobile: horizontal scroll · md+: equal 5-column grid */}
                <div className="hidden md:grid md:grid-cols-5 md:gap-2">
                  {STEP_LABELS.map((label, i) => {
                    const active = i === step;
                    const done = i < step;
                    return (
                      <div
                        key={label}
                        className={cn(
                          "flex items-center gap-2 rounded-lg border px-2 py-2 text-[11px] leading-tight sm:text-xs",
                          active ? "border-primary/40 bg-primary/5 text-foreground" : done ? "border-border bg-card text-foreground" : "border-border/60 bg-muted/30 text-muted-foreground",
                        )}
                      >
                        <span
                          className={cn(
                            "flex h-6 w-6 shrink-0 items-center justify-center rounded-md text-[10px] font-medium",
                            done ? "bg-success/15 text-success" : active ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground",
                          )}
                        >
                          {done ? <Check className="h-3 w-3" /> : i + 1}
                        </span>
                        <span className="min-w-0 truncate">{label}</span>
                      </div>
                    );
                  })}
                </div>
                <div className="flex gap-2 overflow-x-auto pb-0.5 pt-0.5 [-ms-overflow-style:none] [scrollbar-width:none] md:hidden [&::-webkit-scrollbar]:hidden">
                  {STEP_LABELS.map((label, i) => {
                    const active = i === step;
                    const done = i < step;
                    return (
                      <div
                        key={label}
                        className={cn(
                          "flex min-w-[5.5rem] shrink-0 snap-start flex-col items-center gap-1 rounded-lg border px-2 py-2 text-center text-[10px]",
                          active ? "border-primary/40 bg-primary/5 text-foreground" : done ? "border-border bg-card" : "border-border/60 bg-muted/30 text-muted-foreground",
                        )}
                      >
                        <span
                          className={cn(
                            "flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-semibold",
                            done ? "bg-success/15 text-success" : active ? "bg-primary/10 text-primary" : "bg-muted",
                          )}
                        >
                          {done ? <Check className="h-3 w-3" /> : i + 1}
                        </span>
                        <span className="leading-tight">{label}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Step body — fixed region; scroll inside so footer never overlaps */}
              <div className="min-h-0 flex-1 overflow-y-auto overscroll-y-contain py-3 pr-0.5 [-webkit-overflow-scrolling:touch]">
                <div className="min-h-full space-y-4">
              {/* Step content */}
              {step === 0 && (
                <div className="space-y-6">
                  <div>
                    <p className="text-sm font-medium text-foreground">Project & customer</p>
                    <p className="text-xs text-muted-foreground mt-0.5">Identify the job and who it’s for.</p>
                  </div>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label className="text-xs font-medium">Project name</Label>
                      <Input placeholder="e.g., Kitchen Renovation" value={formName} onChange={(e) => setFormName(e.target.value)} className="min-h-11 sm:min-h-10" />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium">Customer name</Label>
                      <Input placeholder="e.g., John Smith" value={formCustomerName} onChange={(e) => setFormCustomerName(e.target.value)} className="min-h-11 sm:min-h-10" />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium">Mobile number</Label>
                      <Input
                        inputMode="tel"
                        autoComplete="tel"
                        placeholder="e.g., +91 98765 43210"
                        value={formCustomerMobile}
                        onChange={(e) => setFormCustomerMobile(e.target.value)}
                        className="min-h-11 sm:min-h-10"
                      />
                    </div>
                  </div>
                  <div className="border-t border-border/60 pt-5">
                    <p className="text-sm font-medium text-foreground">Timeline</p>
                    <p className="text-xs text-muted-foreground mt-0.5 mb-3">Delivery deadline drives overdue status.</p>
                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="space-y-1.5 sm:col-span-2">
                        <Label className="text-xs font-medium">Project delivery date (deadline)</Label>
                        <DatePicker
                          value={formDeliveryDate}
                          onChange={setFormDeliveryDate}
                          placeholder="Choose deadline"
                          allowClear={false}
                          className="w-full"
                        />
                        <div className="rounded-lg border border-border/80 bg-muted/30 px-3 py-2 text-[11px] text-muted-foreground leading-relaxed">
                          End date for this project. After this date, unfinished work may show as{" "}
                          <span className="font-medium text-destructive">overdue</span>.
                        </div>
                      </div>
                      <div className="space-y-1.5 sm:col-span-2 sm:max-w-xs">
                        <Label className="text-xs font-medium">Start date (optional)</Label>
                        <DatePicker
                          value={formStart}
                          onChange={setFormStart}
                          max={formDeliveryDate || undefined}
                          placeholder="Optional"
                          allowClear
                          className="w-full sm:max-w-xs"
                        />
                        <p className="text-[11px] text-muted-foreground">On or before the delivery deadline.</p>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {step === 1 && (
                <div className="space-y-5">
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <div>
                        <p className="text-sm font-medium">Assign team</p>
                        <p className="text-xs text-muted-foreground">
                          The logged-in account owns this project. Select employees to attach to the project team.
                        </p>
                      </div>
                    </div>

                    <div className="rounded-xl border border-border bg-card p-4">
                      <p className="text-xs font-medium text-muted-foreground mb-3">Employees (team)</p>
                      {dbMode && dbEmployees === undefined && (
                        <p className="text-xs text-muted-foreground mb-3">Loading employees…</p>
                      )}
                      {dbMode && dbEmployees !== undefined && employees.length === 0 && (
                        <p className="text-xs text-muted-foreground mb-3">
                          No employees in your workspace yet. Add them under Team → Employees.
                        </p>
                      )}
                      <div className="space-y-2 max-h-56 overflow-auto pr-1">
                        {employees.map((e) => {
                          const checked = formEmployeeIds.includes(e.id);
                          return (
                            <label key={e.id} className="flex items-center gap-2.5 text-sm cursor-pointer">
                              <Checkbox
                                checked={checked}
                                onCheckedChange={(v) => {
                                  setFormEmployeeIds((prev) => {
                                    const has = prev.includes(e.id);
                                    if (v && !has) return [...prev, e.id];
                                    if (!v && has) return prev.filter((id) => id !== e.id);
                                    return prev;
                                  });
                                }}
                              />
                              <span className="flex-1 min-w-0">
                                <span className="font-medium truncate block">{e.name}</span>
                                <span className="text-xs text-muted-foreground truncate block">{e.role}</span>
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  <div className="rounded-xl border border-border bg-card p-4">
                    <div className="flex items-center justify-between mb-3">
                      <div>
                        <p className="text-sm font-medium">Create initial tasks</p>
                        <p className="text-xs text-muted-foreground">Optional — add starter tasks (unassigned by default).</p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8"
                        onClick={() =>
                          setDraftTasks((prev) => [
                            ...prev,
                            {
                              id: `dt-${Date.now()}-${prev.length}`,
                              title: "",
                              dueDate: formDeliveryDate || "",
                              priority: "medium",
                            },
                          ])
                        }
                      >
                        <Plus className="mr-2 h-3.5 w-3.5" />
                        Add task
                      </Button>
                    </div>

                    {draftTasks.length === 0 ? (
                      <p className="text-xs text-muted-foreground">No tasks added.</p>
                    ) : (
                      <div className="space-y-3">
                        {draftTasks.map((t) => (
                          <div key={t.id} className="grid gap-3 sm:grid-cols-12 rounded-lg border border-border/60 bg-background/40 p-3">
                            <div className="sm:col-span-6 space-y-1.5">
                              <Label className="text-[11px] text-muted-foreground">Task title</Label>
                              <Input
                                value={t.title}
                                placeholder="e.g., Site visit & measurement"
                                onChange={(e) =>
                                  setDraftTasks((prev) => prev.map((x) => (x.id === t.id ? { ...x, title: e.target.value } : x)))
                                }
                              />
                            </div>
                            <div className="sm:col-span-3 space-y-1.5">
                              <Label className="text-[11px] text-muted-foreground">Due</Label>
                              <DatePicker
                                value={t.dueDate}
                                onChange={(v) =>
                                  setDraftTasks((prev) => prev.map((x) => (x.id === t.id ? { ...x, dueDate: v } : x)))
                                }
                                max={formDeliveryDate || undefined}
                                placeholder="Due date"
                                allowClear
                                className="w-full"
                              />
                            </div>
                            <div className="sm:col-span-3 space-y-1.5">
                              <Label className="text-[11px] text-muted-foreground">Priority</Label>
                              <Select
                                value={t.priority}
                                onValueChange={(v) =>
                                  setDraftTasks((prev) => prev.map((x) => (x.id === t.id ? { ...x, priority: v as Task["priority"] } : x)))
                                }
                              >
                                <SelectTrigger className="h-10">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="low">Low</SelectItem>
                                  <SelectItem value="medium">Medium</SelectItem>
                                  <SelectItem value="high">High</SelectItem>
                                  <SelectItem value="urgent">Urgent</SelectItem>
                                </SelectContent>
                              </Select>
                            </div>
                            <div className="sm:col-span-12 flex justify-end">
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                className="h-8 text-muted-foreground"
                                onClick={() => setDraftTasks((prev) => prev.filter((x) => x.id !== t.id))}
                              >
                                Remove
                              </Button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}

              {step === 2 && (
                <div className="space-y-4">
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    Enter the full project price, the customer advance payment, and attach a slip or screenshot for the advance.
                  </p>
                  <div className="grid gap-4 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium">Project price (total)</Label>
                      <Input
                        inputMode="decimal"
                        placeholder="e.g., 50000"
                        value={formProjectPrice}
                        onChange={(e) => setFormProjectPrice(e.target.value)}
                      />
                      <p className="text-[11px] text-muted-foreground">Total contract or quoted price.</p>
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-xs font-medium">Customer advance payment</Label>
                      <Input
                        inputMode="decimal"
                        placeholder="e.g., 5000"
                        value={formAdvanceAmount}
                        onChange={(e) => setFormAdvanceAmount(e.target.value)}
                      />
                      <p className="text-[11px] text-muted-foreground">Must not exceed project price.</p>
                    </div>
                    <div className="space-y-1.5 sm:col-span-2">
                      <Label className="text-xs font-medium">Payment slip (attach)</Label>
                      <div className="rounded-lg border border-border bg-card p-3">
                        {formEvidence ? (
                          <div className="flex items-start gap-3">
                            <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                              <FileText className="h-4 w-4" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <p className="text-sm font-medium truncate">{formEvidence.name}</p>
                              <p className="text-xs text-muted-foreground">{formatBytes(formEvidence.size)}</p>
                            </div>
                            <Button variant="outline" size="sm" className="h-8" type="button" onClick={() => setFormEvidence(null)}>
                              Remove
                            </Button>
                          </div>
                        ) : (
                          <label className="flex cursor-pointer flex-col gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-3">
                            <span className="text-sm text-muted-foreground">Upload bank slip, receipt, or screenshot of the advance payment</span>
                            <span className="inline-flex shrink-0 items-center justify-center gap-2 self-start rounded-md border border-border bg-background px-3 py-1.5 text-xs sm:self-auto">
                              <Upload className="h-3.5 w-3.5" />
                              Choose file
                            </span>
                            <input
                              type="file"
                              className="hidden"
                              accept="image/*,application/pdf"
                              onChange={async (e) => {
                                const f = e.target.files?.[0];
                                if (!f) return;
                                try {
                                  setFormEvidence(await fileToAttachment(f));
                                } catch {
                                  toast({ title: "Couldn't read file", variant: "destructive" });
                                }
                              }}
                            />
                          </label>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium">Proposal / project document (optional)</Label>
                    <div className="rounded-lg border border-border bg-card p-3">
                      {formProposal ? (
                        <div className="flex items-start gap-3">
                          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                            <FileText className="h-4 w-4" />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium truncate">{formProposal.name}</p>
                            <p className="text-xs text-muted-foreground">{formatBytes(formProposal.size)}</p>
                          </div>
                          <Button variant="outline" size="sm" className="h-8" type="button" onClick={() => setFormProposal(null)}>
                            Remove
                          </Button>
                        </div>
                      ) : (
                        <label className="flex cursor-pointer items-center justify-between gap-3">
                          <span className="text-sm text-muted-foreground">Attach a proposal, brief, or doc</span>
                          <span className="inline-flex items-center gap-2 rounded-md border border-border bg-background px-3 py-1.5 text-xs">
                            <Upload className="h-3.5 w-3.5" />
                            Attach
                          </span>
                          <input
                            type="file"
                            className="hidden"
                            accept="image/*,application/pdf,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.txt"
                            onChange={async (e) => {
                              const f = e.target.files?.[0];
                              if (!f) return;
                              try {
                                setFormProposal(await fileToAttachment(f));
                              } catch {
                                toast({ title: "Couldn't read file", variant: "destructive" });
                              }
                            }}
                          />
                        </label>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <Label className="text-xs font-medium">Description (optional)</Label>
                    <Textarea
                      placeholder="Optional — notes, scope, or extra details…"
                      value={formDesc}
                      onChange={(e) => setFormDesc(e.target.value)}
                      className="min-h-[100px] max-h-[min(200px,28dvh)] resize-y"
                    />
                  </div>

                  <div className="rounded-xl border border-border bg-card p-4">
                    <p className="text-xs font-medium text-muted-foreground mb-3">Review</p>
                    <div className="grid gap-3 sm:grid-cols-2 text-sm">
                      <div>
                        <p className="text-[11px] text-muted-foreground">Project</p>
                        <p className="font-medium">{formName || "—"}</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-muted-foreground">Delivery / end date (deadline)</p>
                        <p className="font-medium">{formDeliveryDate || "—"}</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-muted-foreground">Customer</p>
                        <p className="font-medium">{formCustomerName || "—"}</p>
                        <p className="text-xs text-muted-foreground">{formCustomerMobile || ""}</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-muted-foreground">Team</p>
                        <p className="font-medium">
                          Owner: {user?.name || "Logged-in user"}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formEmployeeIds.length} employee{formEmployeeIds.length === 1 ? "" : "s"} selected
                        </p>
                        {draftTasks.length > 0 && (
                          <p className="text-xs text-muted-foreground">{draftTasks.length} task{draftTasks.length === 1 ? "" : "s"} will be created</p>
                        )}
                      </div>
                      <div>
                        <p className="text-[11px] text-muted-foreground">Project price</p>
                        <p className="font-medium">{formProjectPrice ? `${formProjectPrice}` : "—"}</p>
                      </div>
                      <div>
                        <p className="text-[11px] text-muted-foreground">Customer advance</p>
                        <p className="font-medium">{formAdvanceAmount ? `${formAdvanceAmount}` : "—"}</p>
                        <p className="text-xs text-muted-foreground">{formEvidence ? `Slip: ${formEvidence.name}` : ""}</p>
                      </div>
                      {formProposal && (
                        <div className="sm:col-span-2">
                          <p className="text-[11px] text-muted-foreground">Proposal</p>
                          <p className="text-sm">{formProposal.name}</p>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {step === 4 && (
                <form id="create-project-wizard-final-form" onSubmit={handleFinalCreate} className="space-y-5">
                  <div>
                    <p className="text-sm font-medium text-foreground">Professional digital receipt</p>
                    <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                      Optional formal receipt with balance and deadlines — or create the project without one.
                    </p>
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    <button
                      type="button"
                      onClick={() => setFormWantReceipt(false)}
                      className={cn(
                        "min-h-[4.5rem] rounded-xl border px-3 py-3 text-left text-sm transition-colors active:scale-[0.99]",
                        formWantReceipt === false
                          ? "border-primary/50 bg-primary/5 ring-1 ring-primary/20"
                          : "border-border/60 bg-muted/20 hover:bg-muted/40",
                      )}
                    >
                      <span className="font-medium block">No receipt</span>
                      <span className="text-xs text-muted-foreground mt-0.5 block">Create project only</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFormWantReceipt(true);
                        setFormReceiptBalanceDueDate((d) => (d.trim() ? d : formDeliveryDate));
                      }}
                      className={cn(
                        "min-h-[4.5rem] rounded-xl border px-3 py-3 text-left text-sm transition-colors active:scale-[0.99]",
                        formWantReceipt === true
                          ? "border-primary/50 bg-primary/5 ring-1 ring-primary/20"
                          : "border-border/60 bg-muted/20 hover:bg-muted/40",
                      )}
                    >
                      <span className="font-medium block">Include receipt</span>
                      <span className="text-xs text-muted-foreground mt-0.5 block">Company branding & preview</span>
                    </button>
                  </div>

                  {formWantReceipt ? (
                    <div className="flex flex-col gap-6 xl:flex-row xl:items-start xl:gap-8 min-w-0 pt-1">
                      <div className="min-w-0 flex-1 space-y-4 xl:max-w-xl">
                        <p className="text-sm font-medium">Receipt details</p>
                        {user?.organization ? (
                          <div className="flex gap-3 rounded-lg border border-primary/15 bg-primary/5 px-3 py-2.5">
                            {user.organization.logoUrl ? (
                              <img
                                src={user.organization.logoUrl}
                                alt=""
                                className="h-12 w-12 shrink-0 rounded-lg border border-border object-cover"
                              />
                            ) : null}
                            <div className="min-w-0 text-xs leading-relaxed">
                              <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">From your registration</p>
                              <p className="font-medium text-foreground mt-0.5">{user.organization.name}</p>
                              {user.organization.address?.trim() ? (
                                <p className="text-muted-foreground mt-0.5">{user.organization.address}</p>
                              ) : null}
                              <p className="text-muted-foreground mt-1">
                                {[user.organization.phone && `Tel: ${user.organization.phone}`, user.organization.whatsapp && `WA: ${user.organization.whatsapp}`]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </p>
                            </div>
                          </div>
                        ) : null}
                        <div className="space-y-1.5">
                          <Label className="text-xs font-medium">Company / issuer name</Label>
                          <Input
                            placeholder="e.g., Acme Interiors Pvt Ltd"
                            value={formReceiptCompanyName}
                            onChange={(e) => setFormReceiptCompanyName(e.target.value)}
                          />
                          <p className="text-[11px] text-muted-foreground">Appears at the top of the receipt.</p>
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs font-medium">Customer email (optional)</Label>
                          <Input
                            type="email"
                            placeholder="customer@email.com"
                            value={formReceiptCustomerEmail}
                            onChange={(e) => setFormReceiptCustomerEmail(e.target.value)}
                          />
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs font-medium">Balance payment due</Label>
                          <DatePicker
                            value={formReceiptBalanceDueDate}
                            onChange={setFormReceiptBalanceDueDate}
                            min={formStart || undefined}
                            placeholder="Balance due date"
                            allowClear
                            className="w-full"
                          />
                          <p className="text-[11px] text-muted-foreground">
                            When the remaining balance should be settled (defaults to project delivery if you continue from
                            the previous step).
                          </p>
                        </div>
                        <div className="rounded-lg border border-border/70 bg-muted/25 px-3 py-2.5 text-xs space-y-2">
                          <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide">From project</p>
                          <p className="break-words">
                            <span className="text-muted-foreground">Project ID (on save):</span>{" "}
                            <span className="font-mono font-semibold text-foreground tabular-nums">
                              {upcomingProjectReferenceId}
                            </span>
                          </p>
                          <p className="break-words">
                            <span className="text-muted-foreground">Customer:</span>{" "}
                            <span className="font-medium text-foreground">{formCustomerName || "—"}</span>
                            {formCustomerMobile ? (
                              <span className="text-muted-foreground"> · {formCustomerMobile}</span>
                            ) : null}
                          </p>
                          <p className="break-words">
                            <span className="text-muted-foreground">Project delivery deadline:</span>{" "}
                            <span className="font-medium text-foreground tabular-nums">{formDeliveryDate || "—"}</span>
                          </p>
                          <p className="break-words">
                            <span className="text-muted-foreground">Balance due:</span>{" "}
                            <span className="font-semibold text-foreground tabular-nums">
                              {(() => {
                                const p = Number(formProjectPrice);
                                const a = Number(formAdvanceAmount);
                                if (!Number.isFinite(p) || !Number.isFinite(a)) return "—";
                                return Math.max(0, p - a).toLocaleString(undefined, {
                                  minimumFractionDigits: 0,
                                  maximumFractionDigits: 2,
                                });
                              })()}
                            </span>
                          </p>
                        </div>
                        <div className="space-y-1.5">
                          <Label className="text-xs font-medium">Notes on receipt (optional)</Label>
                          <Textarea
                            placeholder="Payment terms, reference, or short note…"
                            value={formReceiptNotes}
                            onChange={(e) => setFormReceiptNotes(e.target.value)}
                            className="min-h-[72px] max-h-[120px] resize-y text-sm"
                          />
                        </div>
                      </div>
                      <div className="min-w-0 w-full lg:w-[min(100%,420px)] lg:shrink-0 space-y-2">
                        <p className="text-xs font-medium text-muted-foreground">Preview</p>
                        <div className="max-h-[min(52dvh,28rem)] overflow-y-auto overflow-x-hidden rounded-lg pr-0.5 lg:max-h-[calc(92dvh-14rem)] lg:overflow-y-auto">
                          <DigitalReceiptPreview
                            showToolbar
                            receipt={{
                              issuerCompanyName: formReceiptCompanyName.trim() || "Your company",
                              issuerLogoUrl: user?.organization?.logoUrl ?? undefined,
                              customerEmail: formReceiptCustomerEmail.trim() || undefined,
                              balancePaymentDue: formReceiptBalanceDueDate || formDeliveryDate || todayPreview,
                              projectDeliveryDeadline: formDeliveryDate || formReceiptBalanceDueDate || todayPreview,
                              notes: formReceiptNotes.trim() || undefined,
                              issuedOn: todayPreview,
                              snapshot: {
                                projectName: formName.trim() || "Project",
                                projectReferenceId: upcomingProjectReferenceId,
                                customerName: formCustomerName.trim() || "—",
                                customerMobile: formCustomerMobile.trim() || "—",
                                totalPrice: Number.isFinite(Number(formProjectPrice)) ? Number(formProjectPrice) : 0,
                                advancePaid: Number.isFinite(Number(formAdvanceAmount)) ? Number(formAdvanceAmount) : 0,
                                balanceDue: Math.max(
                                  0,
                                  (Number.isFinite(Number(formProjectPrice)) ? Number(formProjectPrice) : 0) -
                                    (Number.isFinite(Number(formAdvanceAmount)) ? Number(formAdvanceAmount) : 0),
                                ),
                              },
                            }}
                          />
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div className="rounded-xl border border-border bg-card p-5 space-y-2">
                      <p className="text-sm font-medium">Ready to create</p>
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        No digital receipt will be attached. You can still add documents later from the project page.
                      </p>
                    </div>
                  )}
                </form>
              )}

                </div>
              </div>

              <div className="shrink-0 border-t border-border/60 bg-background pt-3">
                {step === 4 ? (
                  <DialogFooter className="flex-col gap-2 sm:flex-row sm:justify-end sm:gap-0 sm:space-x-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full sm:w-auto"
                      onClick={() => { setDialogOpen(false); resetWizard(); }}
                    >
                      Cancel
                    </Button>
                    <Button
                      type="submit"
                      form="create-project-wizard-final-form"
                      className="w-full bg-gradient-primary text-primary-foreground hover:opacity-90 sm:w-auto"
                    >
                      Create project
                    </Button>
                  </DialogFooter>
                ) : (
                  <DialogFooter className="flex-col gap-2 sm:flex-row sm:justify-end sm:gap-0 sm:space-x-2">
                    <Button
                      type="button"
                      variant="outline"
                      className="w-full sm:w-auto"
                      onClick={() => (step === 0 ? (setDialogOpen(false), resetWizard()) : goBack())}
                    >
                      {step === 0 ? "Cancel" : "Back"}
                    </Button>
                    <Button type="button" className="w-full bg-gradient-primary text-primary-foreground hover:opacity-90 sm:w-auto" onClick={goNext}>
                      Next
                      <ArrowRight className="ml-2 h-4 w-4" />
                    </Button>
                  </DialogFooter>
                )}
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {/* Toolbar */}
      <div className="flex items-center gap-2.5">
        <div className="relative flex-1 max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            placeholder="Search projects…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-9"
          />
        </div>
        <Select value={sortBy} onValueChange={setSortBy}>
          <SelectTrigger className="w-32 h-9 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="recent">Recent</SelectItem>
            <SelectItem value="name">Name</SelectItem>
            <SelectItem value="status">Status</SelectItem>
          </SelectContent>
        </Select>
        <div className="flex rounded-md border border-border overflow-hidden">
          <Button variant={view === "grid" ? "secondary" : "ghost"} size="icon" className="h-9 w-9 rounded-none" onClick={() => setView("grid")}>
            <Grid3X3 className="h-4 w-4" />
          </Button>
          <Button variant={view === "list" ? "secondary" : "ghost"} size="icon" className="h-9 w-9 rounded-none" onClick={() => setView("list")}>
            <List className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {filtered.length === 0 ? (
        <EmptyState
          icon={<FolderKanban className="h-5 w-5" />}
          title="No projects found"
          description="Create your first project to get started."
          action={<Button onClick={() => setDialogOpen(true)} className="gap-1.5"><Plus className="h-3.5 w-3.5" /> Create project</Button>}
        />
      ) : view === "grid" ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filtered.map((p, i) => {
            const progress = computeProjectProgress(p.id);
            const team = getEmployeeAvatars(p);
            const displayStatus = getProjectDisplayStatus(p);
            return (
              <motion.div
                key={p.id}
                className="h-full min-h-[15.5rem]"
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.03, duration: 0.25, ease: "easeOut" }}
              >
                <Link
                  to={`/app/projects/${p.id}`}
                  className="group flex h-full min-h-[15.5rem] w-full flex-col rounded-lg border border-border bg-card p-5 transition-colors hover:border-border/60 hover:bg-card/90"
                >
                  <div className="mb-3 flex shrink-0 flex-col gap-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="truncate text-sm font-semibold">{p.name}</h3>
                      <StatusPill status={displayStatus} />
                    </div>
                    <p className="text-[10px] font-mono tabular-nums tracking-wide text-muted-foreground truncate" title={`Project ID ${p.id}`}>
                      <span className="text-muted-foreground/70">ID</span> {p.id}
                    </p>
                  </div>
                  <p className="mb-4 min-h-[2.5rem] flex-1 text-xs leading-relaxed text-muted-foreground line-clamp-2">
                    {p.description?.trim() ? p.description : "No description yet."}
                  </p>
                  <div className="mt-auto shrink-0 space-y-2.5">
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>Progress</span>
                      <span className="font-mono tabular-nums">{progress}%</span>
                    </div>
                    <Progress value={progress} className="h-1" />
                  </div>
                  <div className="mt-4 flex shrink-0 items-center justify-between gap-2 border-t border-border pt-4">
                    {team.length > 0 ? (
                      <AvatarGroup users={team} max={4} />
                    ) : (
                      <span className="text-[11px] text-muted-foreground">No employees</span>
                    )}
                    <span className="flex items-center gap-1 text-[11px] text-muted-foreground">
                      <Calendar className="h-3 w-3 shrink-0" />
                      {p.endDate || "Ongoing"}
                    </span>
                  </div>
                </Link>
              </motion.div>
            );
          })}
        </div>
      ) : (
        <div className="rounded-lg border border-border bg-card overflow-hidden">
          <ul className="divide-y divide-border">
            {filtered.map((p) => {
              const progress = computeProjectProgress(p.id);
              const team = getEmployeeAvatars(p);
              const displayStatus = getProjectDisplayStatus(p);
              return (
                <li key={p.id}>
                  <Link
                    to={`/app/projects/${p.id}`}
                    className="flex items-center gap-4 px-5 py-3.5 hover:bg-muted/40 transition-colors"
                  >
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                        <span className="text-sm font-medium truncate">{p.name}</span>
                        <StatusPill status={displayStatus} />
                      </div>
                      <p className="text-[10px] font-mono tabular-nums tracking-wide text-muted-foreground truncate mb-1" title={`Project ID ${p.id}`}>
                        <span className="text-muted-foreground/70">ID</span> {p.id}
                      </p>
                      <p className="text-xs text-muted-foreground truncate">{p.description}</p>
                    </div>
                    {team.length > 0 ? (
                      <AvatarGroup users={team} max={3} />
                    ) : (
                      <span className="text-[11px] text-muted-foreground w-20 shrink-0 text-right">No employees</span>
                    )}
                    <div className="flex items-center gap-3 w-44">
                      <Progress value={progress} className="h-1 flex-1" />
                      <span className="text-[11px] font-mono text-muted-foreground tabular-nums w-9 text-right">
                        {progress}%
                      </span>
                    </div>
                    <ArrowRight className="h-3.5 w-3.5 text-muted-foreground" />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </div>
  );
}
