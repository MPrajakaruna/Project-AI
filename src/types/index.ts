/** Optional workspace / company profile captured at signup. */
export interface UserOrganization {
  name: string;
  establishedYear: string;
  phone: string;
  whatsapp: string;
  address: string;
  /** Public URL of the organisation logo (e.g. Supabase Storage). */
  logoUrl?: string | null;
}

export interface User {
  id: string;
  name: string;
  email: string;
  avatarUrl?: string;
  organization?: UserOrganization;
}

export interface Member {
  id: string;
  userId: string;
  role: "Owner" | "Admin" | "Member";
  joinedAt: string;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  status: "active" | "overdue" | "completed" | "hold";
  progress: number;
  startDate: string;
  endDate: string;
  /**
   * Customer / delivery details (for client projects).
   * Optional so academic/demo projects still work.
   */
  customerName?: string;
  customerMobile?: string;
  deliveryDate?: string;
  /**
   * Payment details.
   */
  /** Total quoted / contract price for the project. */
  projectPrice?: number;
  advancePaymentAmount?: number;
  advancePaymentEvidence?: ProjectAttachment | null;
  /**
   * Optional attachments (proposal / brief / docs).
   */
  proposalDocument?: ProjectAttachment | null;
  /**
   * Optional professional balance receipt issued at project creation.
   */
  digitalReceipt?: DigitalReceipt;
  /**
   * When status is `hold`, captures why and the effective hold date/time (ISO 8601).
   */
  holdReason?: string;
  holdAt?: string;
  ownerId: string;
  memberIds: string[];
  createdAt: string;
  updatedAt: string;
}

/** Snapshot for a minimalist digital balance receipt. */
export interface DigitalReceipt {
  issuerCompanyName: string;
  customerEmail?: string;
  /** YYYY-MM-DD — balance payment due */
  balancePaymentDue: string;
  /** YYYY-MM-DD — project / service delivery deadline */
  projectDeliveryDeadline: string;
  notes?: string;
  /** YYYY-MM-DD — date receipt was issued */
  issuedOn: string;
  snapshot: {
    projectName: string;
    /** Workspace project reference, e.g. PJ0007 (set when receipt is issued). */
    projectReferenceId?: string;
    customerName: string;
    customerMobile: string;
    totalPrice: number;
    advancePaid: number;
    balanceDue: number;
  };
}

export type ProjectAttachment = {
  name: string;
  mimeType: string;
  size: number;
  /**
   * Stored as a data URL for demo/local persistence (no backend).
   * For large files you may want to replace this with server upload.
   */
  dataUrl: string;
};

export interface TaskList {
  id: string;
  projectId: string;
  name: string;
  order: number;
}

export interface Task {
  id: string;
  projectId: string;
  taskListId: string;
  title: string;
  description?: string;
  status: "todo" | "in-progress" | "done" | "blocked";
  priority: "low" | "medium" | "high" | "urgent";
  assigneeId?: string;
  startDate?: string;
  dueDate: string;
  dependencies: string[];
  estimateHours?: number;
  createdAt: string;
  updatedAt: string;
}

export interface Milestone {
  id: string;
  projectId: string;
  title: string;
  dueDate: string;
  status: "upcoming" | "completed" | "overdue";
}

export type ChatToolTrace = {
  tool: string;
  state: "pending" | "success" | "failed" | "not_implemented";
  success: boolean;
  error?: string | null;
};

export interface ChatMessage {
  id: string;
  projectId: string;
  role: "user" | "assistant" | "system";
  content: string;
  actions?: ChatAction[];
  /** Last AI tool run for this assistant message (for badges / auditing). */
  toolTrace?: ChatToolTrace;
  createdAt: string;
}

export interface ChatAction {
  id: string;
  type: "CREATE_TASK" | "UPDATE_TASK" | "ASSIGN_TASK" | "CREATE_MILESTONE";
  payload: Record<string, unknown>;
  applied?: boolean;
}

export interface GanttItem {
  id: string;
  title: string;
  start: string;
  end: string;
  dependencies: string[];
  assigneeId?: string;
  status: Task["status"];
}

export interface Employee {
  id: string;
  /** Human friendly employee ID for payroll/import (e.g., EMP0001). */
  employeeReferenceId?: string;
  name: string;
  email: string;
  phone: string;
  phoneAlt?: string;
  address?: string;
  /** Optional: national ID / license document (image/pdf). */
  idDocument?: ProjectAttachment | null;
  role: string;
  department: string;
  /** Employment availability status for work assignment. */
  status: "active" | "free" | "hold";
  avatarUrl?: string;
  /** Monthly salary (or base pay) used for payroll entries. */
  salary?: number;
  joinedAt: string;
  assignedProjectIds: string[];
}

export interface Payment {
  id: string;
  /** Human friendly payment ID for payroll/import (e.g., MP0001). */
  paymentReferenceId?: string;
  projectId: string;
  title: string;
  description?: string;
  amount: number;
  type: "income" | "expense" | "invoice" | "refund";
  status: "pending" | "paid" | "overdue" | "cancelled";
  date: string;
  employeeId?: string;
  /**
   * Optional immutable evidence (receipt/screenshot/pdf).
   * In UI we allow adding it once, then it becomes read-only.
   */
  evidence?: ProjectAttachment | null;
  createdAt: string;
}
