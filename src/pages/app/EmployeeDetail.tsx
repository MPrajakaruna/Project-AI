import { Link, useParams } from "react-router-dom";
import { useEffect, useMemo, useState } from "react";
import { useAppStore } from "@/store/useAppStore";
import { isSupabaseConfigured } from "@/lib/supabase";
import {
  fetchEmployeeByIdOrRef,
  fetchEmployeeExpensePaymentsByProfileId,
  fetchProjectsByProfileId,
  fetchTasksByAssigneeAndProfileId,
  insertPaymentInDb,
  updateEmployeeInDb,
  updatePaymentInDb,
} from "@/lib/project-detail-db";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Separator } from "@/components/ui/separator";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { StatusPill } from "@/components/common/StatusPill";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { AlertTriangle, ArrowLeft, Briefcase, Calendar, CheckSquare, Download, PauseCircle, Phone, User } from "lucide-react";
import type { Employee, Payment, Project, ProjectAttachment, Task } from "@/types";
import { payrollMonthTag } from "@/lib/employee-salary-payment";

function isoToday() {
  return new Date().toISOString().split("T")[0];
}

function monthKey(iso: string) {
  return iso.slice(0, 7); // YYYY-MM
}

const moneyLkr = new Intl.NumberFormat("en-LK", {
  style: "currency",
  currency: "LKR",
  maximumFractionDigits: 2,
});

function fmtMoneyLkr(n: number) {
  return moneyLkr.format(n);
}

function extractMonth(desc?: string) {
  if (!desc) return "";
  const m = /Month:\s*(\d{4}-\d{2})/.exec(desc);
  return m?.[1] || "";
}

function addMonths(yyyyMm: string, delta: number) {
  const [y, m] = yyyyMm.split("-").map((x) => Number(x));
  const d = new Date(y, (m - 1) + delta, 1);
  const yy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${yy}-${mm}`;
}

function monthCompare(a: string, b: string) {
  return a.localeCompare(b);
}

function endOfMonthIso(yyyyMm: string) {
  const [y, m] = yyyyMm.split("-").map((x) => Number(x));
  const d = new Date(y, m, 0); // day 0 of next month = last day of this month
  const yy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function formatMonthLabel(yyyyMm: string) {
  const [y, m] = yyyyMm.split("-").map((x) => Number(x));
  const d = new Date(y, (m || 1) - 1, 1);
  if (Number.isNaN(d.getTime())) return yyyyMm;
  return d.toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

type SalaryRow =
  | { kind: "paid"; payment: Payment; month: string; dueDate: string }
  | { kind: "expected"; month: string; dueDate: string; amount: number; status: "pending" | "overdue" };

function isPaidPayment(p: Payment) {
  return p.status === "paid";
}

function missingEvidenceWarning(p: Payment) {
  return p.status === "paid" && !p.evidence;
}

function downloadAttachment(att: ProjectAttachment) {
  const a = document.createElement("a");
  a.href = att.dataUrl;
  a.download = att.name || "attachment";
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}

export default function EmployeeDetail() {
  const { employeeId } = useParams();
  const { toast } = useToast();
  const user = useAppStore((s) => s.user);
  const storeEmployees = useAppStore((s) => s.employees);
  const storeProjects = useAppStore((s) => s.projects);
  const tasks = useAppStore((s) => s.tasks);
  const payments = useAppStore((s) => s.payments);
  const recordEmployeeSalaryExpense = useAppStore((s) => s.recordEmployeeSalaryExpense);
  const updatePayment = useAppStore((s) => s.updatePayment);
  const remapPaymentId = useAppStore((s) => s.remapPaymentId);
  const updateEmployee = useAppStore((s) => s.updateEmployee);

  const dbMode = isSupabaseConfigured && Boolean(user?.id);
  const [dbEmployee, setDbEmployee] = useState<Employee | null | undefined>(undefined);
  const [dbProjects, setDbProjects] = useState<Project[] | undefined>(undefined);
  const [dbPayments, setDbPayments] = useState<Payment[] | undefined>(undefined);
  const [dbTasks, setDbTasks] = useState<Task[] | undefined>(undefined);
  const [paymentsListVersion, setPaymentsListVersion] = useState(0);

  useEffect(() => {
    if (!dbMode || !employeeId || !user?.id) {
      setDbEmployee(undefined);
      setDbProjects(undefined);
      setDbPayments(undefined);
      setDbTasks(undefined);
      return;
    }
    let cancelled = false;
    (async () => {
      const emp = await fetchEmployeeByIdOrRef(employeeId);
      const resolved =
        emp ??
        useAppStore.getState().employees.find(
          (e) => e.id === employeeId || e.employeeReferenceId === employeeId,
        );
      const assigneeId = resolved?.id;
      const [projs, pays, tasksForEmp] = await Promise.all([
        fetchProjectsByProfileId(user.id),
        fetchEmployeeExpensePaymentsByProfileId(user.id),
        assigneeId ? fetchTasksByAssigneeAndProfileId(user.id, assigneeId) : Promise.resolve([] as Task[]),
      ]);
      if (!cancelled) {
        setDbEmployee(emp);
        setDbProjects(projs);
        setDbPayments(pays);
        setDbTasks(tasksForEmp);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [dbMode, employeeId, user?.id, paymentsListVersion]);

  const projects = useMemo(() => {
    if (!dbMode || !user?.id) return storeProjects;
    if (dbProjects === undefined) return storeProjects;
    const remote = dbProjects;
    const remoteIds = new Set(remote.map((p) => p.id));
    const pendingLocal = storeProjects.filter((p) => p.ownerId === user.id && !remoteIds.has(p.id));
    return [...remote, ...pendingLocal];
  }, [dbMode, user?.id, dbProjects, storeProjects]);

  const employee = useMemo(() => {
    if (!employeeId) return undefined;
    if (dbMode && dbEmployee !== undefined) {
      return dbEmployee ?? storeEmployees.find((e) => e.id === employeeId);
    }
    return storeEmployees.find((e) => e.id === employeeId);
  }, [employeeId, dbMode, dbEmployee, storeEmployees]);

  const detailLoading = dbMode && dbEmployee === undefined;

  const employeeStatus = employee?.status;
  const [payMonth, setPayMonth] = useState(() => monthKey(isoToday()));
  const [payAmount, setPayAmount] = useState<number>(() => employee?.salary ?? 0);
  const [payDate, setPayDate] = useState(() => isoToday());
  const [evidenceOpen, setEvidenceOpen] = useState(false);
  // Kept for backward compatibility; evidence is attached at creation time (paid only).
  const [evidenceTarget, setEvidenceTarget] = useState<Payment | null>(null);
  const [evidenceFile, setEvidenceFile] = useState<ProjectAttachment | null>(null);
  const [viewEvidence, setViewEvidence] = useState<ProjectAttachment | null>(null);

  const assignedProjects = useMemo(() => {
    if (!employee) return [];
    return projects.filter((p) => employee.assignedProjectIds.includes(p.id));
  }, [employee, projects]);

  const mergedTasks = useMemo(() => {
    if (!employee) return [] as Task[];
    if (!dbMode) return tasks.filter((t) => t.assigneeId === employee.id);
    if (dbTasks === undefined) return tasks.filter((t) => t.assigneeId === employee.id);
    const remoteIds = new Set(dbTasks.map((t) => t.id));
    const localOnly = tasks.filter(
      (t) => t.assigneeId === employee.id && !remoteIds.has(t.id),
    );
    return [...dbTasks, ...localOnly];
  }, [employee, dbMode, dbTasks, tasks]);

  const taskStats = useMemo(() => {
    if (!employee) return { done: 0, ongoing: 0, blocked: 0, todo: 0 };
    const my = mergedTasks;
    return {
      done: my.filter((t) => t.status === "done").length,
      ongoing: my.filter((t) => t.status === "in-progress").length,
      blocked: my.filter((t) => t.status === "blocked").length,
      todo: my.filter((t) => t.status === "todo").length,
    };
  }, [employee, mergedTasks]);

  const projectStats = useMemo(() => {
    const s = { active: 0, completed: 0, hold: 0, overdue: 0 };
    for (const p of assignedProjects) {
      s[p.status] += 1 as never;
    }
    return s;
  }, [assignedProjects]);

  const mergedPayments = useMemo(() => {
    if (!dbMode || dbPayments === undefined) return payments;
    const remoteIds = new Set(dbPayments.map((p) => p.id));
    const localOnly = payments.filter(
      (p) => p.employeeId && p.type === "expense" && !remoteIds.has(p.id),
    );
    return [...dbPayments, ...localOnly];
  }, [dbMode, dbPayments, payments]);

  const salaryPayments = useMemo(() => {
    if (!employee) return [] as Payment[];
    return mergedPayments
      .filter((p) => p.employeeId === employee.id && p.type === "expense")
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [employee, mergedPayments]);

  const todayIso = useMemo(() => isoToday(), []);

  const scheduleRows = useMemo(() => {
    if (!employee) return [] as SalaryRow[];
    const salary = employee.salary ?? 0;
    const startMonth = monthKey(employee.joinedAt || todayIso);
    const currentMonth = monthKey(todayIso);
    // show last 6 months + next 3 months relative to current
    const from = addMonths(currentMonth, -6);
    const to = addMonths(currentMonth, 3);

    // map month -> paid payment (if any)
    const paidMap = new Map<string, Payment>();
    for (const p of salaryPayments) {
      if (!isPaidPayment(p)) continue;
      const mk = extractMonth(p.description) || monthKey(p.date);
      if (!paidMap.has(mk)) paidMap.set(mk, p);
    }

    const rows: SalaryRow[] = [];
    // ensure range doesn't go before joined month
    const rangeStart = monthCompare(from, startMonth) < 0 ? startMonth : from;
    for (let m = rangeStart; monthCompare(m, to) <= 0; m = addMonths(m, 1)) {
      const due = endOfMonthIso(m);
      const paid = paidMap.get(m);
      if (paid) {
        rows.push({ kind: "paid", payment: paid, month: m, dueDate: due });
      } else if (salary > 0) {
        const status: "pending" | "overdue" = due < todayIso ? "overdue" : "pending";
        rows.push({ kind: "expected", month: m, dueDate: due, amount: salary, status });
      }
    }
    // newest first
    return rows.sort((a, b) => b.month.localeCompare(a.month));
  }, [employee, salaryPayments, todayIso]);

  const statusCounts = useMemo(() => {
    const c = { paid: 0, pending: 0, overdue: 0, cancelled: 0 };
    for (const r of scheduleRows) {
      if (r.kind === "paid") c.paid += 1;
      else if (r.status === "overdue") c.overdue += 1;
      else c.pending += 1;
    }
    return c;
  }, [scheduleRows]);

  const paidForMonth = useMemo(() => {
    if (!employee) return false;
    return salaryPayments.some((p) => isPaidPayment(p) && p.description?.includes(`Month: ${payMonth}`));
  }, [employee, payMonth, salaryPayments]);

  const patchEmployee = async (updates: Partial<Employee>): Promise<boolean> => {
    if (!employee) return false;
    const prev = { ...employee };
    updateEmployee(employee.id, updates);
    if (!dbMode) return true;
    const res = await updateEmployeeInDb(employee.id, updates);
    if (!res.ok) {
      updateEmployee(employee.id, prev);
      toast({ title: "Couldn't save to database", description: res.message, variant: "destructive" });
      return false;
    }
    setDbEmployee((d) => (d && d.id === employee.id ? { ...d, ...updates } : d));
    return true;
  };

  if (detailLoading) {
    return (
      <div className="px-6 lg:px-8 py-16 max-w-[1200px] mx-auto text-center text-muted-foreground text-sm">
        Loading employee…
      </div>
    );
  }

  if (!employee) {
    return (
      <div className="px-6 lg:px-8 py-8 max-w-[1200px] mx-auto space-y-6">
        <Card className="border-border/50">
          <CardContent className="p-6">
            <p className="text-sm text-muted-foreground">Employee not found.</p>
            <div className="mt-4">
              <Link to="/app/employees">
                <Button variant="outline">Back to Team</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const initials = employee.name
    .split(" ")
    .map((w) => w[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  // Pay salary actions are handled from each row (Pay / Add slip).

  async function fileToAttachment(file: File): Promise<ProjectAttachment> {
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("Failed to read file"));
      reader.readAsDataURL(file);
    });
    return { name: file.name, mimeType: file.type || "application/octet-stream", size: file.size, dataUrl };
  }

  // `payMonth`, `payAmount`, `payDate` are set from the table row actions.

  const confirmEvidence = async () => {
    if (!employee) return;
    if (!evidenceFile) {
      toast({ title: "Upload evidence", description: "Attach receipt/screenshot/PDF before marking as paid.", variant: "destructive" });
      return;
    }
    if (evidenceTarget) {
      if (evidenceTarget.evidence) {
        toast({ title: "Evidence already attached", variant: "destructive" });
        setEvidenceOpen(false);
        return;
      }
      updatePayment(evidenceTarget.id, { evidence: evidenceFile });
      if (dbMode && user?.id) {
        const res = await updatePaymentInDb(evidenceTarget.id, { evidence: evidenceFile });
        if (!res.ok) {
          toast({ title: "Saved locally — cloud sync failed", description: res.message, variant: "destructive" });
        } else {
          setPaymentsListVersion((v) => v + 1);
          toast({ title: "Evidence saved", description: "Slip uploaded and locked." });
        }
      } else {
        toast({ title: "Evidence saved", description: "Slip uploaded and locked." });
      }
    } else {
      const projectId = employee.assignedProjectIds[0] ?? useAppStore.getState().projects[0]?.id;
      if (!projectId) {
        toast({
          title: "No project linked",
          description: "Assign this employee to a project, or create a project under Projects first.",
          variant: "destructive",
        });
        return;
      }
      const { id: payId } = recordEmployeeSalaryExpense({
        projectId,
        employeeId: employee.id,
        month: payMonth,
        title: `Salary — ${employee.name}`,
        description: `Monthly salary payment. ${payrollMonthTag(payMonth)}`,
        amount: payAmount,
        status: "paid",
        date: payDate,
        evidence: evidenceFile,
      });
      if (dbMode && user?.id) {
        const row = useAppStore.getState().payments.find((p) => p.id === payId);
        if (row) {
          const res = await insertPaymentInDb(row, user.id);
          if (!res.ok) {
            toast({ title: "Saved locally — cloud sync failed", description: res.message, variant: "destructive" });
          } else {
            let finalId = payId;
            if (res.appliedId) {
              remapPaymentId(payId, res.appliedId);
              finalId = res.appliedId;
            }
            if (res.appliedPaymentReferenceId) {
              updatePayment(finalId, { paymentReferenceId: res.appliedPaymentReferenceId });
            }
            setPaymentsListVersion((v) => v + 1);
            toast({ title: "Payment recorded", description: "Evidence saved and locked." });
          }
        }
      } else {
        toast({ title: "Payment recorded", description: "Evidence saved and locked." });
      }
    }
    setEvidenceOpen(false);
    setEvidenceTarget(null);
    setEvidenceFile(null);
  };

  return (
    <div className="px-6 lg:px-8 py-8 max-w-[1200px] mx-auto space-y-6">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-2">
          <Link to="/app/employees" className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Team
          </Link>
          <div className="flex items-center gap-3">
            {employee.avatarUrl && (employee.avatarUrl.startsWith("data:") || /^https?:\/\//i.test(employee.avatarUrl)) ? (
              <img
                src={employee.avatarUrl}
                alt=""
                className="h-10 w-10 rounded-full border border-border object-cover"
              />
            ) : (
              <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10 text-primary font-semibold">
                {initials}
              </div>
            )}
            <div>
              <h1 className="font-heading text-heading-lg">{employee.name}</h1>
              <p className="text-sm text-muted-foreground">{employee.role} · {employee.department}</p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 justify-end">
          <StatusPill status={employee.status} />
          {employeeStatus === "hold" ? (
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5"
              onClick={async () => {
                if (await patchEmployee({ status: "free" })) {
                  toast({ title: "Released", description: `${employee.name} is now Free.` });
                }
              }}
            >
              Release
            </Button>
          ) : employeeStatus === "free" ? (
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5"
              onClick={async () => {
                if (await patchEmployee({ status: "hold" })) {
                  toast({ title: "On hold", description: `${employee.name} is now on Hold.` });
                }
              }}
            >
              Hold
            </Button>
          ) : (
            <Button
              size="sm"
              variant="outline"
              className="h-8 gap-1.5"
              onClick={async () => {
                if (await patchEmployee({ status: "free" })) {
                  toast({ title: "Set Free", description: `${employee.name} is now Free.` });
                }
              }}
            >
              Set Free
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[
          { label: "Assigned projects", value: assignedProjects.length, icon: Briefcase },
          { label: "Tasks done", value: taskStats.done, icon: CheckSquare },
          { label: "Active projects", value: projectStats.active, icon: Calendar },
          { label: "On hold projects", value: projectStats.hold, icon: PauseCircle },
        ].map((k) => (
          <Card key={k.label} className="border-border/50">
            <CardContent className="p-4 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <k.icon className="h-5 w-5" />
              </div>
              <div>
                <p className="text-2xl font-bold">{k.value}</p>
                <p className="text-xs text-muted-foreground">{k.label}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <Tabs defaultValue="profile">
        <div className="flex items-center justify-between gap-3">
          <TabsList className="w-full sm:w-auto">
            <TabsTrigger value="profile">Profile</TabsTrigger>
            <TabsTrigger value="work">Work</TabsTrigger>
            <TabsTrigger value="payments">Payments</TabsTrigger>
          </TabsList>
        </div>

        <TabsContent value="profile">
          <Card className="border-border/50">
            <CardContent className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-semibold">Personal details</h2>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8"
                  onClick={async () => {
                    const salary = prompt("Monthly salary", String(employee.salary ?? 0));
                    if (salary == null) return;
                    const n = Number(salary);
                    if (!Number.isFinite(n) || n < 0) {
                      toast({ title: "Invalid salary", variant: "destructive" });
                      return;
                    }
                    if (await patchEmployee({ salary: n })) {
                      setPayAmount(n);
                      toast({ title: "Salary updated" });
                    }
                  }}
                >
                  Edit salary
                </Button>
              </div>
              <Separator className="bg-border/60" />
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1">
                  <p className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">Primary mobile</p>
                  <p className="text-sm font-medium flex items-center gap-2"><Phone className="h-3.5 w-3.5 text-muted-foreground" />{employee.phone || "—"}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">Secondary mobile</p>
                  <p className="text-sm font-medium flex items-center gap-2"><Phone className="h-3.5 w-3.5 text-muted-foreground" />{employee.phoneAlt || "—"}</p>
                </div>
                <div className="space-y-1 sm:col-span-2">
                  <p className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">Address</p>
                  <p className="text-sm font-medium break-words">{employee.address || "—"}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">Joined</p>
                  <p className="text-sm font-medium">{employee.joinedAt}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">Monthly salary</p>
                  <p className={cn("text-sm font-semibold tabular-nums", (employee.salary ?? 0) > 0 ? "text-foreground" : "text-muted-foreground")}>
                    {typeof employee.salary === "number" ? fmtMoneyLkr(employee.salary) : "—"}
                  </p>
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <p className="text-[11px] uppercase tracking-[0.14em] text-muted-foreground">ID / license document</p>
                  {employee.idDocument?.name ? (
                    <div className="space-y-2">
                      <p className="text-sm font-medium">{employee.idDocument.name}</p>
                      {employee.idDocument.dataUrl?.startsWith("http") ? (
                        <div className="flex flex-wrap items-center gap-3">
                          {employee.idDocument.mimeType?.startsWith("image/") ? (
                            <a
                              href={employee.idDocument.dataUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="block overflow-hidden rounded-md border border-border"
                            >
                              <img
                                src={employee.idDocument.dataUrl}
                                alt={employee.idDocument.name}
                                className="max-h-40 max-w-full object-contain"
                              />
                            </a>
                          ) : null}
                          <Button variant="outline" size="sm" className="h-8" asChild>
                            <a href={employee.idDocument.dataUrl} target="_blank" rel="noopener noreferrer">
                              Open file
                            </a>
                          </Button>
                        </div>
                      ) : employee.idDocument.dataUrl?.startsWith("data:") && employee.idDocument.mimeType?.startsWith("image/") ? (
                        <img
                          src={employee.idDocument.dataUrl}
                          alt={employee.idDocument.name}
                          className="max-h-40 rounded-md border border-border object-contain"
                        />
                      ) : employee.idDocument.dataUrl?.startsWith("data:") ? (
                        <Button variant="outline" size="sm" className="h-8" onClick={() => downloadAttachment(employee.idDocument!)}>
                          Download copy
                        </Button>
                      ) : (
                        <p className="text-[11px] text-muted-foreground">No preview available.</p>
                      )}
                      <p className="text-[11px] text-muted-foreground">Upload or replace from the Team page.</p>
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground">—</p>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="work">
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="border-border/50">
              <CardContent className="p-5 space-y-3">
                <h2 className="text-sm font-semibold">Project history</h2>
                <Separator className="bg-border/60" />
                <div className="grid gap-3 sm:grid-cols-2 text-sm">
                  {[
                    { label: "Active", value: projectStats.active },
                    { label: "On hold", value: projectStats.hold },
                    { label: "Completed", value: projectStats.completed },
                    { label: "Overdue", value: projectStats.overdue },
                  ].map((x) => (
                    <div key={x.label} className="rounded-lg border border-border/60 bg-muted/20 px-3 py-2.5">
                      <p className="text-[11px] text-muted-foreground">{x.label}</p>
                      <p className="text-lg font-semibold tabular-nums">{x.value}</p>
                    </div>
                  ))}
                </div>
                <div className="pt-2 space-y-2">
                  {assignedProjects.slice(0, 6).map((p) => (
                    <Link key={p.id} to={`/app/projects/${p.id}`} className="block rounded-lg border border-border/60 bg-card/60 px-3 py-2 hover:bg-muted/30 transition-colors">
                      <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">{p.name}</p>
                          <p className="text-[11px] text-muted-foreground tabular-nums">{p.id} · {p.startDate} → {p.endDate}</p>
                        </div>
                        <Badge variant="secondary" className="font-normal">{p.status}</Badge>
                      </div>
                    </Link>
                  ))}
                  {assignedProjects.length === 0 && <p className="text-sm text-muted-foreground">No assigned projects.</p>}
                </div>
              </CardContent>
            </Card>

            <Card className="border-border/50">
              <CardContent className="p-5 space-y-3">
                <h2 className="text-sm font-semibold">Task history</h2>
                <Separator className="bg-border/60" />
                <div className="grid gap-3 sm:grid-cols-2 text-sm">
                  {[
                    { label: "Done", value: taskStats.done },
                    { label: "In progress", value: taskStats.ongoing },
                    { label: "Blocked", value: taskStats.blocked },
                    { label: "To do", value: taskStats.todo },
                  ].map((x) => (
                    <div key={x.label} className="rounded-lg border border-border/60 bg-muted/20 px-3 py-2.5">
                      <p className="text-[11px] text-muted-foreground">{x.label}</p>
                      <p className="text-lg font-semibold tabular-nums">{x.value}</p>
                    </div>
                  ))}
                </div>
                <p className="text-[11px] text-muted-foreground pt-1">
                  Tasks are counted when the task assignee is this employee. Assign tasks inside each project.
                </p>
                {mergedTasks.length > 0 ? (
                  <div className="pt-3 space-y-2">
                    <p className="text-xs font-medium text-foreground">Recent tasks</p>
                    <div className="space-y-1.5">
                      {mergedTasks.slice(0, 8).map((t) => {
                        const projName = projects.find((p) => p.id === t.projectId)?.name ?? t.projectId;
                        return (
                          <Link
                            key={t.id}
                            to={`/app/projects/${t.projectId}`}
                            className="flex items-start justify-between gap-3 rounded-lg border border-border/60 bg-muted/15 px-3 py-2 text-sm hover:bg-muted/35 transition-colors"
                          >
                            <span className="min-w-0 font-medium leading-snug">{t.title}</span>
                            <span className="shrink-0 flex flex-col items-end gap-0.5 text-[11px] text-muted-foreground">
                              <Badge variant="outline" className="font-normal text-[10px] h-5 px-1.5">
                                {t.status}
                              </Badge>
                              <span className="tabular-nums">{projName}</span>
                            </span>
                          </Link>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground pt-3">No tasks assigned to this employee yet.</p>
                )}
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="payments">
          <Card className="border-border/50">
            <CardContent className="p-5 space-y-4">
              <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <h2 className="text-sm font-semibold">Payment history</h2>
                  <p className="text-xs text-muted-foreground">Salary payments are recorded as expenses linked to this employee.</p>
                </div>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                  { label: "Paid", value: statusCounts.paid, cls: "text-foreground" },
                  { label: "Pending", value: statusCounts.pending, cls: "text-foreground" },
                  { label: "Overdue", value: statusCounts.overdue, cls: "text-destructive" },
                  { label: "Cancelled", value: statusCounts.cancelled, cls: "text-muted-foreground" },
                ].map((x) => (
                  <div key={x.label} className="rounded-lg border border-border/60 bg-muted/20 px-3 py-2">
                    <p className="text-[10px] uppercase tracking-[0.14em] text-muted-foreground">{x.label}</p>
                    <p className={cn("text-lg font-semibold tabular-nums", x.cls)}>{x.value}</p>
                  </div>
                ))}
              </div>
              <Separator className="bg-border/60" />
              {scheduleRows.length === 0 ? (
                <div className="rounded-lg border border-border/60 bg-muted/20 p-4 text-sm text-muted-foreground">
                  Set a monthly salary to generate the payment schedule.
                </div>
              ) : (
                <div className="rounded-lg border border-border/60 overflow-hidden">
                  <Table>
                    <TableHeader>
                      <TableRow className="hover:bg-transparent">
                        <TableHead className="font-mono text-xs">Payment ID</TableHead>
                        <TableHead>Date</TableHead>
                        <TableHead>Month</TableHead>
                        <TableHead className="hidden md:table-cell">Title</TableHead>
                        <TableHead className="text-right">Amount (LKR)</TableHead>
                        <TableHead className="hidden sm:table-cell">Status</TableHead>
                        <TableHead className="hidden lg:table-cell">Evidence</TableHead>
                        <TableHead className="text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {scheduleRows.slice(0, 50).map((r) => {
                        const overdue = r.kind === "expected" && r.status === "overdue";
                        const status = r.kind === "paid" ? "paid" : r.status;
                        const evidence = r.kind === "paid" ? r.payment.evidence : null;
                        const missingEvidence = r.kind === "paid" && missingEvidenceWarning(r.payment);
                        const paymentIdLabel =
                          r.kind === "paid"
                            ? r.payment.paymentReferenceId?.trim() || r.payment.id
                            : "—";
                        return (
                          <TableRow key={`${r.kind}-${r.month}`} className={cn(overdue && "bg-destructive/5")}>
                            <TableCell className="font-mono text-xs text-muted-foreground tabular-nums">
                              {paymentIdLabel}
                            </TableCell>
                            <TableCell className="tabular-nums">{r.dueDate}</TableCell>
                            <TableCell>
                              <div className="leading-tight">
                                <p className="text-sm font-medium">{formatMonthLabel(r.month)}</p>
                                <p className="text-[11px] text-muted-foreground font-mono tabular-nums">{r.month}</p>
                              </div>
                            </TableCell>
                            <TableCell className="hidden md:table-cell">
                              <div className="min-w-0">
                                <p className="font-medium truncate">
                                  {r.kind === "paid" ? r.payment.title : `Salary — ${employee.name}`}
                                </p>
                                <p className="text-[11px] text-muted-foreground truncate">
                                  {r.kind === "paid" ? r.payment.description || "—" : `Expected monthly salary. Month: ${r.month}`}
                                </p>
                              </div>
                            </TableCell>
                            <TableCell className="text-right font-semibold tabular-nums">
                              {fmtMoneyLkr(r.kind === "paid" ? r.payment.amount : r.amount)}
                            </TableCell>
                            <TableCell className="hidden sm:table-cell">
                              <Badge variant="secondary" className={cn("font-normal", status === "overdue" && "text-destructive")}>
                                {status}
                              </Badge>
                            </TableCell>
                            <TableCell className="hidden lg:table-cell">
                              {evidence ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  variant="outline"
                                  className="h-8"
                                  onClick={() => setViewEvidence(evidence)}
                                >
                                  View
                                </Button>
                              ) : missingEvidence ? (
                                <span className="inline-flex items-center gap-1 text-xs text-destructive">
                                  <AlertTriangle className="h-3.5 w-3.5" />
                                  Missing
                                </span>
                              ) : (
                                <span className="text-xs text-muted-foreground">—</span>
                              )}
                            </TableCell>
                            <TableCell className="text-right">
                              {status === "paid" ? (
                                missingEvidence ? (
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    className="h-8"
                                    onClick={() => {
                                      // allow adding evidence later for paid-without-evidence (bulk import)
                                      setEvidenceTarget(r.payment);
                                      setPayMonth(r.month);
                                      setPayAmount(r.payment.amount);
                                      setPayDate(r.payment.date);
                                      setEvidenceOpen(true);
                                    }}
                                  >
                                    Add slip
                                  </Button>
                                ) : (
                                  <span className="text-xs text-muted-foreground">Locked</span>
                                )
                              ) : employee.salary && employee.salary > 0 ? (
                                <Button
                                  type="button"
                                  size="sm"
                                  className="h-8"
                                  onClick={() => {
                                    setPayMonth(r.month);
                                    setPayAmount(employee.salary ?? 0);
                                    setPayDate(isoToday());
                                    setEvidenceTarget(null);
                                    setEvidenceOpen(true);
                                  }}
                                >
                                  Pay
                                </Button>
                              ) : (
                                <span className="text-xs text-muted-foreground">—</span>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>

      <Dialog open={evidenceOpen} onOpenChange={setEvidenceOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Add payment evidence</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <div className="rounded-lg border border-border/60 bg-muted/20 p-3 text-sm">
              <p className="font-medium truncate">Salary — {employee.name}</p>
              <p className="text-xs text-muted-foreground truncate">Month: {payMonth}</p>
              <p className="text-xs text-muted-foreground tabular-nums mt-1">Payment date: {payDate || "—"}</p>
              <p className="text-xs text-muted-foreground tabular-nums mt-1">Amount: {fmtMoneyLkr(payAmount || 0)}</p>
            </div>
            <div className="space-y-1.5">
              <Label>Evidence (receipt / screenshot / PDF)</Label>
              <div className="rounded-lg border border-border bg-card p-3">
                {evidenceFile ? (
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{evidenceFile.name}</p>
                      <p className="text-xs text-muted-foreground truncate">{evidenceFile.mimeType}</p>
                    </div>
                    <span className="text-xs text-muted-foreground">Will be locked</span>
                  </div>
                ) : (
                  <label className="flex cursor-pointer items-center justify-between gap-3">
                    <span className="text-sm text-muted-foreground">Choose file</span>
                    <span className="inline-flex items-center gap-2 rounded-md border border-border bg-background px-3 py-1.5 text-xs">
                      Upload
                    </span>
                    <input
                      type="file"
                      className="hidden"
                      accept="image/*,application/pdf"
                      onChange={async (e) => {
                        const f = e.target.files?.[0];
                        if (!f) return;
                        try {
                          setEvidenceFile(await fileToAttachment(f));
                        } catch {
                          toast({ title: "Couldn't read file", variant: "destructive" });
                        }
                      }}
                    />
                  </label>
                )}
              </div>
              <p className="text-[11px] text-muted-foreground">
                Once saved, evidence cannot be edited or deleted (locked for audit).
              </p>
            </div>
          </div>
          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={() => setEvidenceOpen(false)}>
              Cancel
            </Button>
            <Button type="button" className="bg-gradient-primary text-primary-foreground hover:opacity-90" onClick={confirmEvidence}>
              Save & mark paid
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!viewEvidence} onOpenChange={(o) => (!o ? setViewEvidence(null) : null)}>
        <DialogContent className="sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle>Payment evidence</DialogTitle>
          </DialogHeader>
          {viewEvidence ? (
            <div className="rounded-lg border border-border bg-muted/10 overflow-hidden">
              {viewEvidence.mimeType.includes("pdf") ? (
                <iframe title="Evidence PDF" src={viewEvidence.dataUrl} className="w-full h-[70vh]" />
              ) : (
                <img src={viewEvidence.dataUrl} alt={viewEvidence.name} className="w-full max-h-[70vh] object-contain bg-background" />
              )}
            </div>
          ) : null}
          <DialogFooter className="gap-2 sm:gap-0">
            {viewEvidence && (
              <Button type="button" variant="outline" className="gap-1.5" onClick={() => downloadAttachment(viewEvidence)}>
                <Download className="h-3.5 w-3.5" />
                Download
              </Button>
            )}
            <Button type="button" variant="outline" onClick={() => setViewEvidence(null)}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

