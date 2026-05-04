import type { Project } from "@/types";

/**
 * Derives the user-facing project status for pills/filters.
 * - `overdue` when the project is not completed/hold and the deadline (`deliveryDate` or `endDate`) is before today.
 */
export function getProjectDisplayStatus(project: Project): Project["status"] {
  if (project.status === "completed" || project.status === "hold") return project.status;

  const due = project.deliveryDate || project.endDate;
  if (due) {
    const dueMs = new Date(`${due}T00:00:00`).getTime();
    const todayMs = new Date(new Date().toISOString().split("T")[0] + "T00:00:00").getTime();
    if (!Number.isNaN(dueMs) && dueMs < todayMs) return "overdue";
  }

  return project.status === "overdue" ? "overdue" : "active";
}
