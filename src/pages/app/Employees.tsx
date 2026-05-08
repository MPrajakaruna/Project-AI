import { useState, useMemo, useEffect } from "react";
import { useLocation } from "react-router-dom";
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
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  Plus,
  Search,
  MoreHorizontal,
  Pencil,
  Trash2,
  Users,
  UserPlus,
  FolderPlus,
  X,
  Briefcase,
  Mail,
  Phone,
  User,
  CreditCard,
  AlertTriangle,
  PauseCircle,
} from "lucide-react";
import type { Employee, Project, ProjectAttachment } from "@/types";
import { Link } from "react-router-dom";
import {
  fetchEmployeesByProfileId,
  fetchProjectsByProfileId,
  insertEmployeeInDb,
  updateEmployeeInDb,
  deleteEmployeeInDb,
} from "@/lib/project-detail-db";
import {
  uploadEmployeeAvatar,
  uploadEmployeeIdAttachment,
  uploadEmployeeIdFromDataUrl,
} from "@/lib/storage/uploadEmployeeFile";
import { isSupabaseConfigured } from "@/lib/supabase";

const employeeSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(100),
  email: z.string().trim().email("Invalid email").max(255),
  phone: z.string().trim().min(5, "Primary mobile is required").max(30),
  phoneAlt: z
    .string()
    .trim()
    .max(30)
    .optional()
    .or(z.literal("")),
  address: z.string().trim().max(500).optional().or(z.literal("")),
  role: z.string().trim().min(2, "Role is required").max(100),
  department: z.string().trim().min(2, "Department is required").max(100),
  salary: z.coerce.number().min(0).optional(),
});

type EmployeeFormData = z.infer<typeof employeeSchema>;

export default function Employees() {
  const location = useLocation();
  const user = useAppStore((s) => s.user);
  const storeEmployees = useAppStore((s) => s.employees);
  const storeProjects = useAppStore((s) => s.projects);
  const payments = useAppStore((s) => s.payments);
  const addEmployee = useAppStore((s) => s.addEmployee);
  const updateEmployee = useAppStore((s) => s.updateEmployee);
  const remapEmployeeId = useAppStore((s) => s.remapEmployeeId);
  const deleteEmployee = useAppStore((s) => s.deleteEmployee);
  const assignEmployeeToProject = useAppStore((s) => s.assignEmployeeToProject);
  const removeEmployeeFromProject = useAppStore((s) => s.removeEmployeeFromProject);

  const [dbEmployees, setDbEmployees] = useState<Employee[] | undefined>(undefined);
  const [dbProjects, setDbProjects] = useState<Project[] | undefined>(undefined);
  const pendingSyncEmployeeIds = useAppStore((s) => s.pendingSyncEmployeeIds);
  const registerPendingSyncEmployee = useAppStore((s) => s.registerPendingSyncEmployee);
  const unregisterPendingSyncEmployee = useAppStore((s) => s.unregisterPendingSyncEmployee);
  const [listVersion, setListVersion] = useState(0);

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
    if (dbEmployees === undefined) return [];
    const remote = dbEmployees;
    const remoteIds = new Set(remote.map((e) => e.id));
    const pending = storeEmployees.filter(
      (e) => pendingSyncEmployeeIds.includes(e.id) && !remoteIds.has(e.id),
    );
    return [...remote, ...pending];
  }, [dbMode, user?.id, dbEmployees, storeEmployees, pendingSyncEmployeeIds]);

  useEffect(() => {
    if (!dbMode || !user?.id) {
      setDbEmployees(undefined);
      setDbProjects(undefined);
      return;
    }
    let cancelled = false;
    Promise.all([fetchEmployeesByProfileId(user.id), fetchProjectsByProfileId(user.id)]).then(([emps, projs]) => {
      if (!cancelled) {
        setDbEmployees(emps);
        setDbProjects(projs);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [dbMode, user?.id, location.pathname, listVersion]);

  const listLoading = dbMode && (dbEmployees === undefined || dbProjects === undefined);

  const { toast } = useToast();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [deptFilter, setDeptFilter] = useState<string>("all");
  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] = useState<Employee | null>(null);
  const [assignDialogOpen, setAssignDialogOpen] = useState(false);
  const [assigningEmployee, setAssigningEmployee] = useState<Employee | null>(null);
  const [idDoc, setIdDoc] = useState<ProjectAttachment | null>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [idLicenseFile, setIdLicenseFile] = useState<File | null>(null);

  const avatarPreviewUrl = useMemo(
    () => (avatarFile ? URL.createObjectURL(avatarFile) : null),
    [avatarFile],
  );
  const idLicensePreviewUrl = useMemo(
    () => (idLicenseFile ? URL.createObjectURL(idLicenseFile) : null),
    [idLicenseFile],
  );
  useEffect(() => {
    return () => {
      if (avatarPreviewUrl) URL.revokeObjectURL(avatarPreviewUrl);
    };
  }, [avatarPreviewUrl]);
  useEffect(() => {
    return () => {
      if (idLicensePreviewUrl) URL.revokeObjectURL(idLicensePreviewUrl);
    };
  }, [idLicensePreviewUrl]);

  const paidMissingEvidence = useMemo(
    () => payments.filter((p) => p.employeeId && p.status === "paid" && !p.evidence).length,
    [payments],
  );

  const form = useForm<EmployeeFormData>({
    resolver: zodResolver(employeeSchema),
    defaultValues: { name: "", email: "", phone: "", phoneAlt: "", address: "", role: "", department: "", salary: 0 },
  });

  const departments = useMemo(() => [...new Set(employees.map((e) => e.department))], [employees]);

  const filtered = useMemo(() => {
    return employees.filter((e) => {
      const matchesSearch = e.name.toLowerCase().includes(search.toLowerCase()) || e.email.toLowerCase().includes(search.toLowerCase()) || e.role.toLowerCase().includes(search.toLowerCase());
      const matchesStatus = statusFilter === "all" || e.status === statusFilter;
      const matchesDept = deptFilter === "all" || e.department === deptFilter;
      return matchesSearch && matchesStatus && matchesDept;
    });
  }, [employees, search, statusFilter, deptFilter]);

  const stats = useMemo(
    () => ({
      total: employees.length,
      active: employees.filter((e) => e.status === "active").length,
      free: employees.filter((e) => e.status === "free").length,
      hold: employees.filter((e) => e.status === "hold").length,
    }),
    [employees],
  );

  function openCreate() {
    setEditingEmployee(null);
    setIdDoc(null);
    setAvatarFile(null);
    setIdLicenseFile(null);
    form.reset({ name: "", email: "", phone: "", phoneAlt: "", address: "", role: "", department: "", salary: 0 });
    setDialogOpen(true);
  }

  function openEdit(emp: Employee) {
    setEditingEmployee(emp);
    setIdDoc(emp.idDocument ?? null);
    setAvatarFile(null);
    setIdLicenseFile(null);
    form.reset({
      name: emp.name,
      email: emp.email,
      phone: emp.phone,
      phoneAlt: emp.phoneAlt || "",
      address: emp.address || "",
      role: emp.role,
      department: emp.department,
      salary: emp.salary || 0,
    });
    setDialogOpen(true);
  }

  const MAX_EMPLOYEE_FILE_BYTES = 5 * 1024 * 1024;

  async function readFileAsDataUrl(file: File): Promise<string> {
    return await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("Failed to read file"));
      reader.readAsDataURL(file);
    });
  }

  async function fileToAttachment(file: File): Promise<ProjectAttachment> {
    const dataUrl = await readFileAsDataUrl(file);
    return { name: file.name, mimeType: file.type || "application/octet-stream", size: file.size, dataUrl };
  }

  async function buildStoragePatchForEmployee(employeeId: string): Promise<
    { ok: true; patch: Partial<Employee> } | { ok: false; message: string }
  > {
    const patch: Partial<Employee> = {};
    if (!dbMode) {
      if (idDoc) patch.idDocument = idDoc;
      if (avatarFile) {
        try {
          patch.avatarUrl = await readFileAsDataUrl(avatarFile);
        } catch {
          return { ok: false, message: "Couldn't read profile photo." };
        }
      }
      return { ok: true, patch };
    }
    if (!user?.id) return { ok: true, patch: {} };
    if (avatarFile) {
      const r = await uploadEmployeeAvatar(user.id, employeeId, avatarFile);
      if (!r.ok) return { ok: false, message: r.message };
      patch.avatarUrl = r.publicUrl;
    }
    if (idLicenseFile) {
      const r = await uploadEmployeeIdAttachment(user.id, employeeId, idLicenseFile);
      if (!r.ok) return { ok: false, message: r.message };
      patch.idDocument = {
        name: idLicenseFile.name,
        mimeType: idLicenseFile.type || "application/octet-stream",
        size: idLicenseFile.size,
        dataUrl: r.publicUrl,
      };
    } else if (idDoc?.dataUrl?.startsWith("data:")) {
      const r = await uploadEmployeeIdFromDataUrl(user.id, employeeId, idDoc.name, idDoc.mimeType, idDoc.dataUrl);
      if (!r.ok) return { ok: false, message: r.message };
      patch.idDocument = { ...idDoc, dataUrl: r.publicUrl };
    } else if (idDoc) {
      patch.idDocument = idDoc;
    }
    return { ok: true, patch };
  }

  async function onSubmit(data: EmployeeFormData) {
    const payload = {
      name: data.name,
      email: data.email,
      phone: data.phone,
      phoneAlt: data.phoneAlt?.trim() || undefined,
      address: data.address?.trim() || undefined,
      role: data.role,
      department: data.department,
      salary: data.salary,
      idDocument: idDoc,
    } satisfies Partial<Employee>;

    if (editingEmployee) {
      const snapshot = { ...editingEmployee };
      const storage = await buildStoragePatchForEmployee(editingEmployee.id);
      if (!storage.ok) {
        toast({ title: "Couldn't upload files", description: storage.message, variant: "destructive" });
        return;
      }
      const merged = { ...payload, ...storage.patch, status: editingEmployee.status };
      updateEmployee(editingEmployee.id, merged);
      if (dbMode && user?.id) {
        const res = await updateEmployeeInDb(editingEmployee.id, merged);
        if (!res.ok) {
          updateEmployee(editingEmployee.id, snapshot);
          toast({ title: "Couldn't save to database", description: res.message, variant: "destructive" });
          return;
        }
        setListVersion((v) => v + 1);
      }
      toast({ title: "Employee updated", description: `${data.name} has been updated.` });
    } else {
      if (dbMode && dbEmployees === undefined) {
        toast({
          title: "Still loading your team",
          description: "Wait until the employee list finishes loading, then try again.",
          variant: "destructive",
        });
        return;
      }
      const localIdDocument = dbMode ? null : (idDoc ?? null);
      let localAvatar: string | undefined;
      if (!dbMode && avatarFile) {
        try {
          localAvatar = await readFileAsDataUrl(avatarFile);
        } catch {
          toast({ title: "Couldn't read profile photo", variant: "destructive" });
          return;
        }
      }

      const id = addEmployee(
        {
          name: payload.name!,
          email: payload.email!,
          phone: payload.phone!,
          phoneAlt: payload.phoneAlt,
          address: payload.address,
          idDocument: localIdDocument,
          role: payload.role!,
          department: payload.department!,
          status: "free",
          salary: payload.salary,
          joinedAt: new Date().toISOString().split("T")[0],
          assignedProjectIds: [],
          ...(localAvatar ? { avatarUrl: localAvatar } : {}),
        },
        dbMode ? { existingEmployeesForNextRef: dbEmployees ?? [] } : undefined,
      );

      let registeredToast = true;
      if (dbMode && user?.id) {
        registerPendingSyncEmployee(id);
        const created = useAppStore.getState().employees.find((e) => e.id === id);
        if (created) {
          const res = await insertEmployeeInDb(created, user.id);
          if (!res.ok) {
            registeredToast = false;
            toast({
              title: "Saved locally — cloud sync failed",
              description: res.message,
              variant: "destructive",
            });
          } else {
            const finalId = res.appliedId ?? id;
            if (res.appliedId) remapEmployeeId(id, res.appliedId);
            if (res.appliedEmployeeReferenceId) {
              updateEmployee(finalId, { employeeReferenceId: res.appliedEmployeeReferenceId });
            }
            unregisterPendingSyncEmployee(id);

            const storage = await buildStoragePatchForEmployee(finalId);
            if (!storage.ok) {
              toast({
                title: "Employee saved — file upload failed",
                description: storage.message,
                variant: "destructive",
              });
            } else if (Object.keys(storage.patch).length > 0) {
              updateEmployee(finalId, storage.patch);
              const dbUp = await updateEmployeeInDb(finalId, storage.patch);
              if (!dbUp.ok) {
                toast({
                  title: "Files saved locally — cloud update failed",
                  description: dbUp.message,
                  variant: "destructive",
                });
              }
            }
            setListVersion((v) => v + 1);
          }
        }
      }
      if (registeredToast) {
        toast({
          title: "Employee registered",
          description: `${data.name} has been added as Free until assigned to a project.`,
        });
      }
    }
    setDialogOpen(false);
    form.reset({ name: "", email: "", phone: "", phoneAlt: "", address: "", role: "", department: "", salary: 0 });
    setIdDoc(null);
    setAvatarFile(null);
    setIdLicenseFile(null);
  }

  async function handleDelete(emp: Employee) {
    if (dbMode && user?.id) {
      const res = await deleteEmployeeInDb(emp.id);
      if (!res.ok) {
        toast({ title: "Couldn't delete from database", description: res.message, variant: "destructive" });
        return;
      }
    }
    deleteEmployee(emp.id);
    unregisterPendingSyncEmployee(emp.id);
    setListVersion((v) => v + 1);
    toast({ title: "Employee removed", description: `${emp.name} has been deleted.`, variant: "destructive" });
  }

  async function setHoldStatus(emp: Employee, next: Employee["status"]) {
    const prev = emp.status;
    updateEmployee(emp.id, { status: next });
    if (dbMode && user?.id) {
      const res = await updateEmployeeInDb(emp.id, { status: next });
      if (!res.ok) {
        updateEmployee(emp.id, { status: prev });
        toast({ title: "Couldn't save status", description: res.message, variant: "destructive" });
        return;
      }
      setListVersion((v) => v + 1);
    }
    toast({
      title: next === "hold" ? "Employee on hold" : next === "free" ? "Employee released" : "Status updated",
      description: `${emp.name} is now ${next}.`,
    });
  }

  function putOnHold(emp: Employee) {
    if (emp.status !== "free") {
      toast({ title: "Only Free employees can be held", description: "Set status to Free first.", variant: "destructive" });
      return;
    }
    setHoldStatus(emp, "hold");
  }

  function openAssign(emp: Employee) {
    setAssigningEmployee(emp);
    setAssignDialogOpen(true);
  }


  return (
    <div className="px-6 lg:px-8 py-8 space-y-6 max-w-[1200px] mx-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <p className="text-xs uppercase tracking-[0.14em] text-muted-foreground mb-2">Operations</p>
          <h1 className="font-heading text-heading-lg">Team</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Manage members and their project assignments.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Link to="/app/employee-payments">
            <Button variant="outline" size="sm" className="gap-1.5">
              <CreditCard className="h-3.5 w-3.5" />
              Payments
            {paidMissingEvidence > 0 && (
              <span className="ml-1 inline-flex items-center gap-1 rounded-md bg-destructive/10 px-2 py-0.5 text-[10px] font-medium text-destructive">
                <AlertTriangle className="h-3 w-3" />
                {paidMissingEvidence}
              </span>
            )}
            </Button>
          </Link>
          <Button onClick={openCreate} size="sm" className="gap-1.5">
            <UserPlus className="h-3.5 w-3.5" />
            Add member
          </Button>
        </div>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
        {[
          { label: "Total", value: stats.total, icon: Users },
          { label: "Active", value: stats.active, icon: Briefcase },
          { label: "Free", value: stats.free, icon: Users },
          { label: "Hold", value: stats.hold, icon: Users },
        ].map((stat) => (
          <Card key={stat.label} className="border-border/50">
            <CardContent className="p-4 flex items-center gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
                <stat.icon className="h-5 w-5 text-primary" />
              </div>
              <div>
                <p className="text-2xl font-bold">{listLoading ? "—" : stat.value}</p>
                <p className="text-xs text-muted-foreground">{stat.label}</p>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Search employees..." value={search} onChange={(e) => setSearch(e.target.value)} className="pl-9" />
        </div>
        <Select value={statusFilter} onValueChange={setStatusFilter}>
          <SelectTrigger className="w-full sm:w-[150px]"><SelectValue placeholder="Status" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Status</SelectItem>
            <SelectItem value="active">Active</SelectItem>
            <SelectItem value="free">Free</SelectItem>
            <SelectItem value="hold">Hold</SelectItem>
          </SelectContent>
        </Select>
        <Select value={deptFilter} onValueChange={setDeptFilter}>
          <SelectTrigger className="w-full sm:w-[160px]"><SelectValue placeholder="Department" /></SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Departments</SelectItem>
            {departments.map((d) => (
              <SelectItem key={d} value={d}>{d}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {/* Table */}
      <Card className="border-border/50 overflow-hidden">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead>Employee</TableHead>
              <TableHead className="hidden md:table-cell">Role</TableHead>
              <TableHead className="hidden lg:table-cell">Department</TableHead>
              <TableHead>Status</TableHead>
              <TableHead className="hidden sm:table-cell">Projects</TableHead>
              <TableHead className="w-10" />
            </TableRow>
          </TableHeader>
          <TableBody>
            <AnimatePresence>
              {listLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="py-12 text-center text-sm text-muted-foreground">
                    Loading team…
                  </TableCell>
                </TableRow>
              ) : (
              filtered.map((emp) => (
                <motion.tr
                  key={emp.id}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  className="border-b transition-colors hover:bg-muted/50"
                >
                  <TableCell>
                    <div className="flex items-center gap-3">
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary font-semibold text-sm">
                        {emp.name.split(" ").map((n) => n[0]).join("").slice(0, 2)}
                      </div>
                      <div className="min-w-0">
                        <Link to={`/app/employees/${emp.id}`} className="font-medium truncate hover:underline">
                          {emp.name}
                        </Link>
                        <div className="flex items-center gap-2 text-xs text-muted-foreground">
                          <Mail className="h-3 w-3" />
                          <span className="truncate">{emp.email}</span>
                        </div>
                      </div>
                    </div>
                  </TableCell>
                  <TableCell className="hidden md:table-cell text-sm text-muted-foreground">{emp.role}</TableCell>
                  <TableCell className="hidden lg:table-cell">
                    <Badge variant="secondary" className="font-normal">{emp.department}</Badge>
                  </TableCell>
                  <TableCell><StatusPill status={emp.status} /></TableCell>
                  <TableCell className="hidden sm:table-cell">
                    <div className="flex items-center gap-1">
                      <span className="text-sm font-medium">{emp.assignedProjectIds.length}</span>
                      <span className="text-xs text-muted-foreground">assigned</span>
                    </div>
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-8 w-8">
                          <MoreHorizontal className="h-4 w-4" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem asChild>
                          <Link to={`/app/employees/${emp.id}`} className="flex items-center">
                            <User className="h-4 w-4 mr-2" /> View profile
                          </Link>
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => openEdit(emp)}>
                          <Pencil className="h-4 w-4 mr-2" /> Edit
                        </DropdownMenuItem>
                        <DropdownMenuItem onClick={() => openAssign(emp)}>
                          <FolderPlus className="h-4 w-4 mr-2" /> Assign Projects
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        {emp.status === "hold" ? (
                          <DropdownMenuItem onClick={() => setHoldStatus(emp, "free")}>
                            <Briefcase className="h-4 w-4 mr-2" /> Release (set Free)
                          </DropdownMenuItem>
                        ) : (
                          <DropdownMenuItem onClick={() => putOnHold(emp)}>
                            <PauseCircle className="h-4 w-4 mr-2" /> Put on hold
                          </DropdownMenuItem>
                        )}
                        {emp.status !== "active" && (
                          <DropdownMenuItem onClick={() => setHoldStatus(emp, "active")}>
                            <User className="h-4 w-4 mr-2" /> Set Active
                          </DropdownMenuItem>
                        )}
                        {emp.status === "active" && (
                          <DropdownMenuItem onClick={() => setHoldStatus(emp, "free")}>
                            <Briefcase className="h-4 w-4 mr-2" /> Set Free
                          </DropdownMenuItem>
                        )}
                        <DropdownMenuSeparator />
                        <DropdownMenuItem className="text-destructive" onClick={() => handleDelete(emp)}>
                          <Trash2 className="h-4 w-4 mr-2" /> Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </motion.tr>
              )))}
            </AnimatePresence>
            {!listLoading && filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={6} className="text-center py-12">
                  <Users className="h-10 w-10 mx-auto text-muted-foreground/40 mb-3" />
                  <p className="text-sm text-muted-foreground">No employees found</p>
                  <Button variant="link" size="sm" onClick={openCreate} className="mt-1">
                    Add your first employee
                  </Button>
                </TableCell>
              </TableRow>
            )}
          </TableBody>
        </Table>
      </Card>

      {/* Create/Edit Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="w-[calc(100vw-1.5rem)] sm:max-w-lg max-h-[calc(100vh-1.5rem)] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{editingEmployee ? "Edit Employee" : "Register Employee"}</DialogTitle>
          </DialogHeader>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label>Full Name</Label>
                <Input {...form.register("name")} placeholder="John Doe" />
                {form.formState.errors.name && <p className="text-xs text-destructive">{form.formState.errors.name.message}</p>}
              </div>
              <div className="space-y-2">
                <Label>Email</Label>
                <Input {...form.register("email")} type="email" placeholder="john@company.com" />
                {form.formState.errors.email && <p className="text-xs text-destructive">{form.formState.errors.email.message}</p>}
              </div>
              <div className="space-y-2">
                <Label>Mobile (primary)</Label>
                <Input {...form.register("phone")} placeholder="Primary phone" />
                {form.formState.errors.phone && <p className="text-xs text-destructive">{form.formState.errors.phone.message}</p>}
              </div>
              <div className="space-y-2">
                <Label>Mobile (secondary)</Label>
                <Input {...form.register("phoneAlt")} placeholder="Alternate phone (optional)" />
                {form.formState.errors.phoneAlt && <p className="text-xs text-destructive">{form.formState.errors.phoneAlt.message}</p>}
              </div>
              <div className="space-y-2">
                <Label>Role</Label>
                <Input {...form.register("role")} placeholder="Frontend Developer" />
                {form.formState.errors.role && <p className="text-xs text-destructive">{form.formState.errors.role.message}</p>}
              </div>
              <div className="space-y-2">
                <Label>Department</Label>
                <Input {...form.register("department")} placeholder="Engineering" />
                {form.formState.errors.department && <p className="text-xs text-destructive">{form.formState.errors.department.message}</p>}
              </div>
              {!editingEmployee ? (
                <div className="space-y-2 sm:col-span-2 rounded-lg border border-border/60 bg-muted/30 px-3 py-2.5">
                  <p className="text-xs text-muted-foreground leading-relaxed">
                    New employees start as <span className="font-medium text-foreground">Free</span>. Status becomes{" "}
                    <span className="font-medium text-foreground">Active</span> when you assign them to a project.
                  </p>
                </div>
              ) : null}
              <div className="space-y-2 sm:col-span-2">
                <Label>Monthly salary</Label>
                <Input {...form.register("salary")} type="number" placeholder="65000" />
                <p className="text-[11px] text-muted-foreground">Used for monthly payments on the employee profile.</p>
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label>Address</Label>
                <Textarea {...form.register("address")} placeholder="Street, city, state, ZIP" className="min-h-[90px]" />
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label>Profile photo</Label>
                <div className="flex flex-wrap items-center gap-4 rounded-lg border border-border bg-card p-3">
                  {avatarPreviewUrl || (editingEmployee?.avatarUrl && !avatarFile) ? (
                    <img
                      src={avatarPreviewUrl ?? editingEmployee?.avatarUrl}
                      alt=""
                      className="h-16 w-16 rounded-full object-cover border border-border"
                    />
                  ) : (
                    <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-full border border-dashed border-border bg-muted/50 text-muted-foreground">
                      <User className="h-7 w-7" />
                    </div>
                  )}
                  <div className="flex min-w-0 flex-1 flex-col gap-2">
                    <label className="inline-flex w-fit cursor-pointer">
                      <span className="inline-flex items-center gap-2 rounded-md border border-border bg-background px-3 py-1.5 text-xs">
                        Choose image
                      </span>
                      <input
                        type="file"
                        className="hidden"
                        accept="image/*"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = "";
                          if (!f) return;
                          if (!f.type.startsWith("image/")) {
                            toast({ title: "Use an image file", variant: "destructive" });
                            return;
                          }
                          if (f.size > 5 * 1024 * 1024) {
                            toast({
                              title: "Image too large",
                              description: "Max size is 5 MB.",
                              variant: "destructive",
                            });
                            return;
                          }
                          setAvatarFile(f);
                        }}
                      />
                    </label>
                    {avatarFile ? (
                      <Button type="button" variant="ghost" size="sm" className="h-8 self-start px-0" onClick={() => setAvatarFile(null)}>
                        Remove new photo
                      </Button>
                    ) : null}
                  </div>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  Optional. {dbMode ? "Uploaded to your team file bucket when you save." : "Stored in the app with this employee."}
                </p>
              </div>
              <div className="space-y-2 sm:col-span-2">
                <Label>ID / License copy (attach)</Label>
                <div className="rounded-lg border border-border bg-card p-3">
                  {idLicenseFile ? (
                    <div className="space-y-2">
                      {idLicensePreviewUrl ? (
                        <img
                          src={idLicensePreviewUrl}
                          alt=""
                          className="max-h-40 rounded-md border border-border object-contain"
                        />
                      ) : null}
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">{idLicenseFile.name}</p>
                          <p className="text-xs text-muted-foreground truncate">{idLicenseFile.type || "file"}</p>
                        </div>
                        <Button type="button" size="sm" variant="outline" className="h-8 shrink-0" onClick={() => setIdLicenseFile(null)}>
                          Remove
                        </Button>
                      </div>
                    </div>
                  ) : idDoc ? (
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium truncate">{idDoc.name}</p>
                        <p className="text-xs text-muted-foreground truncate">{idDoc.mimeType}</p>
                        {idDoc.dataUrl?.startsWith("http") ? (
                          <p className="text-[11px] text-muted-foreground mt-1">Saved copy — attach a new file to replace.</p>
                        ) : null}
                      </div>
                      <Button type="button" size="sm" variant="outline" className="h-8 shrink-0" onClick={() => setIdDoc(null)}>
                        Remove
                      </Button>
                    </div>
                  ) : (
                    <label className="flex cursor-pointer items-center justify-between gap-3">
                      <span className="text-sm text-muted-foreground">Upload an image or PDF (max 5 MB)</span>
                      <span className="inline-flex items-center gap-2 rounded-md border border-border bg-background px-3 py-1.5 text-xs">
                        Choose file
                      </span>
                      <input
                        type="file"
                        className="hidden"
                        accept="image/*,application/pdf"
                        onChange={async (e) => {
                          const f = e.target.files?.[0];
                          e.target.value = "";
                          if (!f) return;
                          if (f.size > 5 * 1024 * 1024) {
                            toast({
                              title: "File too large",
                              description: "Max size is 5 MB.",
                              variant: "destructive",
                            });
                            return;
                          }
                          if (dbMode) {
                            setIdLicenseFile(f);
                            setIdDoc(null);
                          } else {
                            try {
                              setIdDoc(await fileToAttachment(f));
                            } catch {
                              toast({ title: "Couldn't read file", variant: "destructive" });
                            }
                          }
                        }}
                      />
                    </label>
                  )}
                </div>
              </div>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setDialogOpen(false);
                  setIdDoc(null);
                  setAvatarFile(null);
                  setIdLicenseFile(null);
                }}
              >
                Cancel
              </Button>
              <Button type="submit">{editingEmployee ? "Save Changes" : "Register"}</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Assign Projects Dialog */}
      <Dialog open={assignDialogOpen} onOpenChange={setAssignDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Assign Projects — {assigningEmployee?.name}</DialogTitle>
          </DialogHeader>
          {assigningEmployee && (
            <div className="space-y-3 max-h-80 overflow-y-auto">
              {projects.map((project) => {
                const isAssigned = assigningEmployee.assignedProjectIds.includes(project.id);
                return (
                  <div key={project.id} className="flex items-center justify-between rounded-lg border border-border p-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium truncate">{project.name}</p>
                      <p className="text-xs text-muted-foreground capitalize">{project.status}</p>
                    </div>
                    {isAssigned ? (
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1 text-destructive border-destructive/30 hover:bg-destructive/10"
                        onClick={async () => {
                          removeEmployeeFromProject(assigningEmployee.id, project.id);
                          const next = useAppStore.getState().employees.find((e) => e.id === assigningEmployee.id);
                          if (next) setAssigningEmployee(next);
                          if (dbMode && user?.id && next) {
                            const res = await updateEmployeeInDb(next.id, {
                              assignedProjectIds: next.assignedProjectIds,
                              status: next.status,
                            });
                            if (!res.ok) {
                              toast({
                                title: "Couldn't save assignment",
                                description: res.message,
                                variant: "destructive",
                              });
                              return;
                            }
                            setListVersion((v) => v + 1);
                          }
                          toast({ title: "Removed", description: `Removed from ${project.name}` });
                        }}
                      >
                        <X className="h-3 w-3" /> Remove
                      </Button>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        className="gap-1"
                        onClick={async () => {
                          assignEmployeeToProject(assigningEmployee.id, project.id);
                          const next = useAppStore.getState().employees.find((e) => e.id === assigningEmployee.id);
                          if (next) setAssigningEmployee(next);
                          if (dbMode && user?.id && next) {
                            const res = await updateEmployeeInDb(next.id, {
                              assignedProjectIds: next.assignedProjectIds,
                              status: next.status,
                            });
                            if (!res.ok) {
                              toast({
                                title: "Couldn't save assignment",
                                description: res.message,
                                variant: "destructive",
                              });
                              return;
                            }
                            setListVersion((v) => v + 1);
                          }
                          toast({ title: "Assigned", description: `Assigned to ${project.name}` });
                        }}
                      >
                        <Plus className="h-3 w-3" /> Assign
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </DialogContent>
      </Dialog>

    </div>
  );
}