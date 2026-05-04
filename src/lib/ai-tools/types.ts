/**
 * Unified tool execution contract for AI chat — assistant copy must be grounded here only.
 */
export type AiToolName =
  | "create_project"
  | "add_task"
  | "add_milestone"
  | "add_payment"
  | "update_project_contract"
  | "assign_employee"
  | "unassign_employee"
  | "add_team_member"
  | "generate_gantt"
  | "get_project_overview"
  | "upload_attachment"
  | "none";

export type ToolExecutionState = "pending" | "success" | "failed" | "not_implemented";

export type ToolExecutionData = {
  createdProjectId?: string;
  projectId?: string;
  paymentId?: string;
  taskIds?: string[];
  milestoneIds?: string[];
  gantt?: unknown;
  overview?: unknown;
  storagePath?: string;
  syncedToCloud?: boolean;
  /** Extra dev-oriented payload */
  raw?: unknown;
};

export type ToolExecutionResult = {
  success: boolean;
  data: ToolExecutionData | null;
  error: string | null;
  tool: AiToolName;
  state: ToolExecutionState;
  /** Verified outcome text from the app layer (must match success/error). */
  message: string;
};
