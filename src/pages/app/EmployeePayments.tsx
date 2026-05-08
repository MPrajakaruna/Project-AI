import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import * as XLSX from "xlsx";
import { useAppStore } from "@/store/useAppStore";
import {
  fetchEmployeeExpensePaymentsByProfileId,
  fetchEmployeesByProfileId,
  insertPaymentInDb,
  updatePaymentInDb,
} from "@/lib/project-detail-db";
import { isSupabaseConfigured } from "@/lib/supabase";
import type { Employee } from "@/types";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import { AlertTriangle, ArrowLeft, CreditCard, Search, Upload } from "lucide-react";
import type { Payment } from "@/types";
import { payrollMonthTag } from "@/lib/employee-salary-payment";

const moneyLkr = new Intl.NumberFormat("en-LK", {
  style: "currency",
  currency: "LKR",
  maximumFractionDigits: 2,
});

function fmtMoneyLkr(n: number) {
  return moneyLkr.format(n);
}

// Month column removed by request.

function isMissingEvidence(p: Payment) {
  return p.employeeId && p.status === "paid" && !p.evidence;
}

export default function EmployeePayments() {
  const location = useLocation();
  const { toast } = useToast();
  const user = useAppStore((s) => s.user);
  const storeEmployees = useAppStore((s) => s.employees);
  const pendingSyncEmployeeIds = useAppStore((s) => s.pendingSyncEmployeeIds);
  const payments = useAppStore((s) => s.payments);
  const recordEmployeeSalaryExpense = useAppStore((s) => s.recordEmployeeSalaryExpense);
  const updatePayment = useAppStore((s) => s.updatePayment);
  const remapPaymentId = useAppStore((s) => s.remapPaymentId);

  const dbMode = isSupabaseConfigured && Boolean(user?.id);
  const [dbEmployees, setDbEmployees] = useState<Employee[] | undefined>(undefined);
  const [dbPayments, setDbPayments] = useState<Payment[] | undefined>(undefined);
  const [listVersion, setListVersion] = useState(0);

  useEffect(() => {
    if (!dbMode || !user?.id) {
      setDbEmployees(undefined);
      setDbPayments(undefined);
      return;
    }
    let cancelled = false;
    Promise.all([fetchEmployeesByProfileId(user.id), fetchEmployeeExpensePaymentsByProfileId(user.id)]).then(
      ([emps, pays]) => {
        if (!cancelled) {
          setDbEmployees(emps);
          setDbPayments(pays);
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [dbMode, user?.id, location.pathname, listVersion]);

  /** Resolve names for any employee id appearing on payroll rows (DB + local store). */
  const paymentEmployeeIds = useMemo(() => {
    const s = new Set<string>();
    for (const p of payments) {
      if (p.type === "expense" && p.employeeId) s.add(p.employeeId);
    }
    if (dbPayments) {
      for (const p of dbPayments) {
        if (p.type === "expense" && p.employeeId) s.add(p.employeeId);
      }
    }
    return s;
  }, [payments, dbPayments]);

  /**
   * Team roster + pending sync + anyone referenced by a payroll payment (so DB-only hires still resolve names when possible).
   */
  const employees = useMemo(() => {
    if (!dbMode || !user?.id) return storeEmployees;
    if (dbEmployees === undefined) return storeEmployees;
    const remoteIds = new Set(dbEmployees.map((e) => e.id));
    const pending = storeEmployees.filter(
      (e) => pendingSyncEmployeeIds.includes(e.id) && !remoteIds.has(e.id),
    );
    const base = [...dbEmployees, ...pending];
    const baseIds = new Set(base.map((e) => e.id));
    const extrasForPayments = storeEmployees.filter(
      (e) => paymentEmployeeIds.has(e.id) && !baseIds.has(e.id),
    );
    return [...base, ...extrasForPayments];
  }, [dbMode, user?.id, dbEmployees, storeEmployees, pendingSyncEmployeeIds, paymentEmployeeIds]);

  const listLoading = dbMode && (dbEmployees === undefined || dbPayments === undefined);

  const mergedPayments = useMemo(() => {
    if (!dbMode || !user?.id) return payments;
    if (dbPayments === undefined) return payments;
    const remoteIds = new Set(dbPayments.map((p) => p.id));
    const localOnly = payments.filter(
      (p) => p.employeeId && p.type === "expense" && !remoteIds.has(p.id),
    );
    const merged = [...dbPayments, ...localOnly];
    const byId = new Map<string, Payment>();
    for (const p of merged) {
      byId.set(p.id, p);
    }
    return [...byId.values()];
  }, [dbMode, user?.id, dbPayments, payments]);

  const [search, setSearch] = useState("");
  const [bulkImporting, setBulkImporting] = useState(false);
  const [bulkWarnings, setBulkWarnings] = useState<string[]>([]);

  const employeePayments = useMemo(() => {
    return mergedPayments
      .filter((p) => p.employeeId && p.type === "expense")
      .sort((a, b) => b.date.localeCompare(a.date));
  }, [mergedPayments]);

  const missingEvidenceCount = useMemo(
    () => employeePayments.filter((p) => isMissingEvidence(p)).length,
    [employeePayments],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return employeePayments;
    return employeePayments.filter((p) => {
      const emp = employees.find((e) => e.id === p.employeeId);
      return (
        p.title.toLowerCase().includes(q) ||
        (p.description || "").toLowerCase().includes(q) ||
        (p.paymentReferenceId || "").toLowerCase().includes(q) ||
        (emp?.name || "").toLowerCase().includes(q) ||
        (emp?.employeeReferenceId || "").toLowerCase().includes(q)
      );
    });
  }, [employeePayments, employees, search]);

  const baseOrigin = typeof window !== "undefined" ? window.location.origin : "";

  async function parsePayrollWorkbook(file: File) {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: "array" });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
    return rows;
  }

  const handleBulkUpload = async (file: File) => {
    if (dbMode && (dbEmployees === undefined || dbPayments === undefined)) {
      toast({
        title: "Still loading",
        description: "Wait until payroll data finishes loading from the database, then try again.",
        variant: "destructive",
      });
      return;
    }
    setBulkImporting(true);
    setBulkWarnings([]);
    try {
      const rows = await parsePayrollWorkbook(file);
      const warnings: string[] = [];
      let created = 0;
      let updated = 0;
      let dbSynced = 0;

      for (const [i, r] of rows.entries()) {
        const empId = String(r.employeeId || r.employee_id || r.empId || r.emp_id || "").trim();
        const empRef = String(r.employeeReferenceId || r.employee_reference_id || r.empRef || r.emp_ref || "").trim();
        const month = String(r.month || r.Month || "").trim(); // YYYY-MM
        const date = String(r.date || r.Date || "").trim(); // YYYY-MM-DD
        const amountRaw = r.amount ?? r.Amount ?? "";
        const amount = Number(amountRaw);

        if ((!empId && !empRef) || !month || !date || !Number.isFinite(amount) || amount <= 0) {
          warnings.push(`Row ${i + 2}: missing/invalid employee, month, date, or amount`);
          continue;
        }

        const emp = employees.find((e) => e.id === empId) || employees.find((e) => e.employeeReferenceId === empRef);
        if (!emp) {
          warnings.push(`Row ${i + 2}: employee not found (${empId || empRef})`);
          continue;
        }

        const projectId = emp.assignedProjectIds[0] ?? useAppStore.getState().projects[0]?.id;
        if (!projectId) {
          warnings.push(
            `Row ${i + 2}: no project for ledger — assign ${emp.name} to a project or create a project in Projects first.`,
          );
          continue;
        }

        // One expense row per employee per month; re-import updates amount/date in place (same MP id).
        const { id: payId, isUpdate } = recordEmployeeSalaryExpense({
          projectId,
          employeeId: emp.id,
          month,
          title: `Salary — ${emp.name}`,
          description: `Monthly salary payment (bulk import). ${payrollMonthTag(month)}`,
          amount,
          status: "paid",
          date,
          evidence: null,
        });
        if (isUpdate) updated += 1;
        else created += 1;

        if (dbMode && user?.id) {
          const row = useAppStore.getState().payments.find((p) => p.id === payId);
          if (row) {
            if (isUpdate) {
              const res = await updatePaymentInDb(payId, {
                projectId: row.projectId,
                title: row.title,
                description: row.description,
                amount: row.amount,
                status: row.status,
                date: row.date,
                employeeId: row.employeeId,
                evidence: row.evidence,
                type: row.type,
              });
              if (res.ok) dbSynced += 1;
              else warnings.push(`Row ${i + 2}: saved locally — database: ${res.message}`);
            } else {
              const res = await insertPaymentInDb(row, user.id);
              if (res.ok) {
                dbSynced += 1;
                let finalId = payId;
                if (res.appliedId) {
                  remapPaymentId(payId, res.appliedId);
                  finalId = res.appliedId;
                }
                if (res.appliedPaymentReferenceId) {
                  updatePayment(finalId, { paymentReferenceId: res.appliedPaymentReferenceId });
                }
              } else {
                warnings.push(`Row ${i + 2}: saved locally — database: ${res.message}`);
              }
            }
          }
        }
      }

      if (warnings.length) setBulkWarnings(warnings.slice(0, 10));
      if (dbMode && dbSynced > 0) setListVersion((v) => v + 1);
      const parts: string[] = [];
      if (created) parts.push(`${created} created`);
      if (updated) parts.push(`${updated} updated`);
      if (dbMode && dbSynced) parts.push(`${dbSynced} synced to cloud`);
      toast({
        title: "Bulk payroll imported",
        description: `${parts.join(", ") || "No rows"}${warnings.length ? ` · ${warnings.length} warnings` : ""}.`,
      });
    } catch {
      toast({ title: "Couldn't import file", description: "Please upload a valid Excel file (xlsx).", variant: "destructive" });
    } finally {
      setBulkImporting(false);
    }
  };

  return (
    <div className="px-6 lg:px-8 py-8 space-y-6 max-w-[1200px] mx-auto">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="space-y-2">
          <Link to="/app/employees" className="inline-flex items-center gap-2 text-xs text-muted-foreground hover:text-foreground">
            <ArrowLeft className="h-3.5 w-3.5" />
            Back to Team
          </Link>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
              <CreditCard className="h-5 w-5" />
            </div>
            <div>
              <h1 className="font-heading text-heading-lg">Employee payments</h1>
              <p className="text-sm text-muted-foreground">
                Bulk upload payroll and track missing slips.{listLoading ? " Loading…" : ""}
              </p>
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 justify-end">
          {missingEvidenceCount > 0 && (
            <span className="inline-flex items-center gap-2 rounded-lg border border-destructive/25 bg-destructive/5 px-3 py-2 text-xs text-destructive">
              <AlertTriangle className="h-4 w-4" />
              {missingEvidenceCount} paid payments missing evidence
            </span>
          )}
        </div>
      </div>

      <Card className="border-border/50">
        <CardContent className="p-5 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold">Bulk import (Excel)</p>
              <p className="text-xs text-muted-foreground mt-1">
                Upload payroll for multiple employees. Bulk payments are created as <span className="font-medium text-foreground">Paid</span>{" "}
                but <span className="font-medium text-destructive">without evidence</span>. Add slips later from each employee profile.
              </p>
            </div>
            <label className={cn("inline-flex", bulkImporting && "opacity-60 pointer-events-none")}>
              <span className="inline-flex items-center gap-2 rounded-md border border-border bg-background px-3 py-2 text-xs cursor-pointer hover:bg-muted/40">
                <Upload className="h-4 w-4" />
                {bulkImporting ? "Importing…" : "Upload .xlsx"}
              </span>
              <input
                type="file"
                className="hidden"
                accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  if (!f) return;
                  await handleBulkUpload(f);
                }}
              />
            </label>
          </div>
          {bulkWarnings.length > 0 && (
            <div className="rounded-lg border border-destructive/20 bg-destructive/5 p-3 text-xs text-destructive space-y-1">
              <p className="font-medium">Warnings</p>
              {bulkWarnings.map((w, idx) => (
                <p key={idx} className="break-words">{w}</p>
              ))}
            </div>
          )}
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" placeholder="Search by employee, EMP…, MP…, month…" />
          </div>
        </CardContent>
      </Card>

      <Card className="border-border/50 overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Payment ID</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Employee</TableHead>
              <TableHead className="text-right">Amount (LKR)</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Evidence</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {listLoading ? (
              <TableRow>
                <TableCell colSpan={6} className="py-12 text-center text-sm text-muted-foreground">
                  Loading payments from the database…
                </TableCell>
              </TableRow>
            ) : (
              <>
                {filtered.slice(0, 200).map((p) => {
                  const emp = employees.find((e) => e.id === p.employeeId);
                  const missing = isMissingEvidence(p);
                  return (
                    <TableRow
                      key={p.id}
                      className={cn(
                        "cursor-pointer",
                        missing && "bg-destructive/5",
                      )}
                      onClick={() => {
                        if (emp) window.location.assign(`${baseOrigin}/app/employees/${emp.id}`);
                      }}
                    >
                      <TableCell className="font-mono text-xs">{p.paymentReferenceId || "—"}</TableCell>
                      <TableCell className="tabular-nums">{p.date}</TableCell>
                      <TableCell>
                        {emp ? (
                          <Link to={`/app/employees/${emp.id}`} className="font-medium hover:underline">
                            {emp.name}{" "}
                            <span className="text-xs text-muted-foreground font-mono">
                              {emp.employeeReferenceId ? `(${emp.employeeReferenceId})` : ""}
                            </span>
                          </Link>
                        ) : (
                          <span className="text-muted-foreground" title={p.employeeId || undefined}>
                            {p.employeeId ? `Unknown (${p.employeeId})` : "—"}
                          </span>
                        )}
                      </TableCell>
                      <TableCell className="text-right font-semibold tabular-nums">{fmtMoneyLkr(p.amount)}</TableCell>
                      <TableCell>
                        <Badge variant="secondary" className={cn("font-normal", p.status === "overdue" && "text-destructive")}>
                          {p.status}
                        </Badge>
                      </TableCell>
                      <TableCell>
                        {p.evidence ? (
                          <span className="text-xs text-muted-foreground">Attached</span>
                        ) : missing ? (
                          <span className="inline-flex items-center gap-1 text-xs text-destructive">
                            <AlertTriangle className="h-3.5 w-3.5" />
                            Missing
                          </span>
                        ) : (
                          <span className="text-xs text-muted-foreground">—</span>
                        )}
                      </TableCell>
                    </TableRow>
                  );
                })}
                {filtered.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={6} className="py-10 text-center text-sm text-muted-foreground">
                      {search.trim()
                        ? "No payments match your search."
                        : "No employee payroll expenses yet. Import an Excel file or record salary from an employee profile."}
                    </TableCell>
                  </TableRow>
                )}
              </>
            )}
          </TableBody>
        </Table>
      </Card>

      <p className="text-[11px] text-muted-foreground leading-relaxed">
        Bulk imports create paid payroll rows without evidence. Use each employee profile to upload slips and lock them for audit.
      </p>
    </div>
  );
}

