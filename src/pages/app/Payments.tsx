import { useState, useMemo } from "react";
import { useAppStore } from "@/store/useAppStore";
import { motion, AnimatePresence } from "framer-motion";
import { StatusPill } from "@/components/common/StatusPill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { Card, CardContent } from "@/components/ui/card";
import { DatePicker } from "@/components/ui/date-picker";
import { useToast } from "@/hooks/use-toast";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Plus,
  Search,
  MoreHorizontal,
  Pencil,
  Trash2,
  DollarSign,
  TrendingUp,
  TrendingDown,
  Receipt,
  ArrowUpRight,
  ArrowDownLeft,
} from "lucide-react";
import type { Payment } from "@/types";

const paymentSchema = z.object({
  title: z.string().trim().min(2, "Title is required").max(200),
  description: z.string().trim().max(500).optional(),
  amount: z.coerce.number().positive("Amount must be positive"),
  type: z.enum(["income", "expense", "invoice", "refund"]),
  status: z.enum(["pending", "paid", "overdue", "cancelled"]),
  projectId: z.string().min(1, "Project is required"),
  employeeId: z.string().optional(),
  date: z.string().min(1, "Date is required"),
});

type PaymentFormData = z.infer<typeof paymentSchema>;

function formatCurrency(amount: number) {
  return new Intl.NumberFormat("en-LK", { style: "currency", currency: "LKR", maximumFractionDigits: 2 }).format(amount);
}

export default function Payments() {
  const { payments, projects, employees, addPayment, updatePayment, deletePayment } = useAppStore();
  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [projectFilter, setProjectFilter] = useState<string>("all");
  const [typeFilter, setTypeFilter] = useState<string>("all");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingPayment, setEditingPayment] = useState<Payment | null>(null);

  const form = useForm<PaymentFormData>({
    resolver: zodResolver(paymentSchema),
    defaultValues: { title: "", description: "", amount: 0, type: "expense", status: "pending", projectId: "", employeeId: "", date: new Date().toISOString().split("T")[0] },
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = payments.filter((p) => {
      const emp = p.employeeId ? employees.find((e) => e.id === p.employeeId) : undefined;
      const matchesSearch =
        !q ||
        p.title.toLowerCase().includes(q) ||
        (p.description || "").toLowerCase().includes(q) ||
        (p.paymentReferenceId || "").toLowerCase().includes(q) ||
        (emp?.name || "").toLowerCase().includes(q) ||
        (emp?.employeeReferenceId || "").toLowerCase().includes(q);
      const matchesProject = projectFilter === "all" || p.projectId === projectFilter;
      const matchesType = typeFilter === "all" || p.type === typeFilter;
      const matchesStatus = statusFilter === "all" || p.status === statusFilter;
      return matchesSearch && matchesProject && matchesType && matchesStatus;
    });
    // recent first: date desc, then createdAt desc, then stable id
    return list.sort((a, b) => {
      const d = (b.date || "").localeCompare(a.date || "");
      if (d !== 0) return d;
      const c = (b.createdAt || "").localeCompare(a.createdAt || "");
      if (c !== 0) return c;
      return b.id.localeCompare(a.id);
    });
  }, [payments, employees, search, projectFilter, typeFilter, statusFilter]);

  const stats = useMemo(() => {
    const totalIncome = payments.filter((p) => p.type === "income").reduce((s, p) => s + p.amount, 0);
    const totalExpense = payments.filter((p) => p.type === "expense").reduce((s, p) => s + p.amount, 0);
    const pending = payments.filter((p) => p.status === "pending").reduce((s, p) => s + p.amount, 0);
    const overdue = payments.filter((p) => p.status === "overdue").length;
    return { totalIncome, totalExpense, pending, overdue };
  }, [payments]);

  function openCreate() {
    setEditingPayment(null);
    form.reset({ title: "", description: "", amount: 0, type: "expense", status: "pending", projectId: "", employeeId: "", date: new Date().toISOString().split("T")[0] });
    setDialogOpen(true);
  }

  function openEdit(pay: Payment) {
    setEditingPayment(pay);
    form.reset({ title: pay.title, description: pay.description || "", amount: pay.amount, type: pay.type, status: pay.status, projectId: pay.projectId, employeeId: pay.employeeId || "", date: pay.date });
    setDialogOpen(true);
  }

  function onSubmit(data: PaymentFormData) {
    const payload = { title: data.title, amount: data.amount, type: data.type, status: data.status, projectId: data.projectId, date: data.date, employeeId: data.employeeId || undefined, description: data.description || undefined };
    if (editingPayment) {
      updatePayment(editingPayment.id, payload);
      toast({ title: "Payment updated", description: `${data.title} has been updated.` });
    } else {
      addPayment(payload);
      toast({ title: "Payment added", description: `${data.title} has been recorded.` });
    }
    setDialogOpen(false);
    form.reset();
  }

  function handleDelete(pay: Payment) {
    deletePayment(pay.id);
    toast({ title: "Payment deleted", description: `${pay.title} has been removed.`, variant: "destructive" });
  }

  function getProjectName(id: string) {
    return projects.find((p) => p.id === id)?.name || "Unknown";
  }

  function getEmployeeName(id?: string) {
    if (!id) return "—";
    return employees.find((e) => e.id === id)?.name || "—";
  }

  const TypeIcon = ({ type }: { type: Payment["type"] }) => {
    switch (type) {
      case "income": return <ArrowDownLeft className="h-4 w-4 text-success" />;
      case "expense": return <ArrowUpRight className="h-4 w-4 text-destructive" />;
      case "invoice": return <Receipt className="h-4 w-4 text-primary" />;
      case "refund": return <ArrowDownLeft className="h-4 w-4 text-warning" />;
    }
  };

  return (
    <div className="px-6 lg:px-8 py-8 space-y-6 max-w-[1200px] mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground mb-2">Operations</p>
          <h1 className="font-heading text-heading-lg">Payments</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Track income, expenses, invoices, and refunds across projects.
          </p>
        </div>
        <Button onClick={openCreate} size="sm" className="gap-1.5">
          <Plus className="h-3.5 w-3.5" />
          Add payment
        </Button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <Card className="border-border/50">
          <CardContent className="p-4 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-success/10">
              <TrendingUp className="h-5 w-5 text-success" />
            </div>
            <div>
              <p className="text-lg font-bold">{formatCurrency(stats.totalIncome)}</p>
              <p className="text-xs text-muted-foreground">Total Income</p>
            </div>
          </CardContent>
        </Card>
        <Card className="border-border/50">
          <CardContent className="p-4 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-destructive/10">
              <TrendingDown className="h-5 w-5 text-destructive" />
            </div>
            <div>
              <p className="text-lg font-bold">{formatCurrency(stats.totalExpense)}</p>
              <p className="text-xs text-muted-foreground">Total Expenses</p>
            </div>
          </CardContent>
        </Card>
        <Card className="border-border/50">
          <CardContent className="p-4 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-warning/10">
              <DollarSign className="h-5 w-5 text-warning" />
            </div>
            <div>
              <p className="text-lg font-bold">{formatCurrency(stats.pending)}</p>
              <p className="text-xs text-muted-foreground">Pending</p>
            </div>
          </CardContent>
        </Card>
        <Card className="border-border/50">
          <CardContent className="p-4 flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-destructive/10">
              <Receipt className="h-5 w-5 text-destructive" />
            </div>
            <div>
              <p className="text-lg font-bold">{stats.overdue}</p>
              <p className="text-xs text-muted-foreground">Overdue</p>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search title, MP…, employee, description…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <Select value={projectFilter} onValueChange={setProjectFilter}>
          <SelectTrigger className="w-full sm:w-[180px]"><SelectValue placeholder="Project" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Projects</SelectItem>
            {projects.map((p) => (
              <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={typeFilter} onValueChange={setTypeFilter}>
          <SelectTrigger className="w-full sm:w-[140px]"><SelectValue placeholder="Type" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Types</SelectItem>
            <SelectItem value="income">Income</SelectItem>
            <SelectItem value="expense">Expense</SelectItem>
            <SelectItem value="invoice">Invoice</SelectItem>
            <SelectItem value="refund">Refund</SelectItem>
          </SelectContent>
        </Select>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-[140px]"><SelectValue placeholder="Status" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Status</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
            <SelectItem value="paid">Paid</SelectItem>
            <SelectItem value="overdue">Overdue</SelectItem>
            <SelectItem value="cancelled">Cancelled</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Table */}
      <Card className="border-border/50 overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Payment</TableHead>
              <TableHead className="hidden md:table-cell">Project</TableHead>
              <TableHead>Amount</TableHead>
              <TableHead className="hidden sm:table-cell">Type</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="hidden lg:table-cell">Date</TableHead>
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            <AnimatePresence>
              {filtered.map((pay) => (
                <motion.tr
                  key={pay.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="border-b transition-colors hover:bg-muted/50"
                >
                  <TableCell>
                    <div className="min-w-0">
                      <p className="font-medium truncate">{pay.title}</p>
                      {(pay.paymentReferenceId || pay.employeeId) && (
                        <p className="text-[11px] text-muted-foreground truncate">
                          {pay.paymentReferenceId && <span className="font-mono">{pay.paymentReferenceId}</span>}
                          {pay.paymentReferenceId && pay.employeeId ? " · " : null}
                          {pay.employeeId ? getEmployeeName(pay.employeeId) : null}
                        </p>
                      )}
                      {pay.description && <p className="text-xs text-muted-foreground truncate">{pay.description}</p>}
                    </div>
                  </TableCell>
                  <TableCell className="hidden md:table-cell text-sm text-muted-foreground">{getProjectName(pay.projectId)}</TableCell>
                  <TableCell>
                    <span className={`font-semibold ${pay.type === "income" || pay.type === "refund" ? "text-success" : "text-foreground"}`}>
                      {pay.type === "income" || pay.type === "refund" ? "+" : "-"}{formatCurrency(pay.amount)}
                    </span>
                  </TableCell>
                  <TableCell className="hidden sm:table-cell">
                    <div className="flex items-center gap-1.5">
                      <TypeIcon type={pay.type} />
                      <span className="text-sm capitalize">{pay.type}</span>
                    </div>
                  </TableCell>
                  <TableCell><StatusPill status={pay.status} /></TableCell>
                  <TableCell className="hidden lg:table-cell text-sm text-muted-foreground">{pay.date}</TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-8 w-8">
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => openEdit(pay)}>
                          <Pencil className="h-4 w-4 mr-2" /> Edit
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem className="text-destructive" onClick={() => handleDelete(pay)}>
                          <Trash2 className="h-4 w-4 mr-2" /> Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </motion.tr>
              ))}
            </AnimatePresence>
            {filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} className="text-center py-12">
                  <DollarSign className="h-10 w-10 mx-auto text-muted-foreground/40 mb-3" />
                  <p className="text-sm text-muted-foreground">No payments found</p>
                  <Button variant="link" size="sm" onClick={openCreate} className="mt-1">
                    Record your first payment
                  </Button>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      {/* Create/Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>{editingPayment ? "Edit Payment" : "Add Payment"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2 sm:col-span-2">
                <Label>Title</Label>
                <Input {...form.register("title")} placeholder="Cloud Hosting Q1" />
                {form.formState.errors.title && <p className="text-xs text-destructive">{form.formState.errors.title.message}</p>}
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label>Description (optional)</Label>
                <Input {...form.register("description")} placeholder="Monthly infrastructure costs" />
              </div>
              <div className="space-y-2">
                <Label>Amount (LKR)</Label>
                <Input {...form.register("amount")} type="number" step="0.01" placeholder="1200.00" />
                {form.formState.errors.amount && <p className="text-xs text-destructive">{form.formState.errors.amount.message}</p>}
              </div>
              <div className="space-y-2">
                <Label>Date</Label>
                <Controller
                  name="date"
                  control={form.control}
                  render={({ field }) => (
                    <DatePicker
                      id={field.name}
                      value={field.value}
                      onChange={field.onChange}
                      placeholder="Pick date"
                      allowClear={false}
                      className="w-full"
                    />
                  )}
                />
                {form.formState.errors.date && <p className="text-xs text-destructive">{form.formState.errors.date.message}</p>}
              </div>
              <div className="space-y-2">
                <Label>Type</Label>
                <Select value={form.watch("type")} onValueChange={(v) => form.setValue("type", v as Payment["type"])}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="income">Income</SelectItem>
                    <SelectItem value="expense">Expense</SelectItem>
                    <SelectItem value="invoice">Invoice</SelectItem>
                    <SelectItem value="refund">Refund</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Status</Label>
                <Select value={form.watch("status")} onValueChange={(v) => form.setValue("status", v as Payment["status"])}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="paid">Paid</SelectItem>
                    <SelectItem value="overdue">Overdue</SelectItem>
                    <SelectItem value="cancelled">Cancelled</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label>Project</Label>
                <Select value={form.watch("projectId")} onValueChange={(v) => form.setValue("projectId", v)}>
                  <SelectTrigger><SelectValue placeholder="Select project" /></SelectTrigger>
                  <SelectContent>
                    {projects.map((p) => (
                      <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {form.formState.errors.projectId && <p className="text-xs text-destructive">{form.formState.errors.projectId.message}</p>}
              </div>
              <div className="space-y-2">
                <Label>Employee (optional)</Label>
                <Select value={form.watch("employeeId") || "none"} onValueChange={(v) => form.setValue("employeeId", v === "none" ? "" : v)}>
                  <SelectTrigger><SelectValue placeholder="None" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    {employees.map((e) => (
                      <SelectItem key={e.id} value={e.id}>{e.name}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setDialogOpen(false)}>Cancel</Button>
              <Button type="submit">{editingPayment ? "Save Changes" : "Add Payment"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}