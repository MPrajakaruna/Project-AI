import type { AiCommandIntent } from "@/lib/chat-action-schema";
import type { AiToolName } from "@/lib/ai-tools/types";

/** Maps extraction intent to canonical tool id for logging and UI badges. */
export function intentToToolName(intent: AiCommandIntent): AiToolName {
  switch (intent) {
    case "create_project":
      return "create_project";
    case "add_task":
      return "add_task";
    case "add_milestone":
      return "add_milestone";
    case "add_advance_payment":
      return "add_payment";
    case "add_cost":
      return "update_project_contract";
    case "assign_employee":
      return "assign_employee";
    case "unassign_employee":
      return "unassign_employee";
    case "add_team_member":
      return "add_team_member";
    case "generate_gantt":
      return "generate_gantt";
    case "get_project_overview":
      return "get_project_overview";
    case "upload_attachment":
      return "upload_attachment";
    default:
      return "none";
  }
}
