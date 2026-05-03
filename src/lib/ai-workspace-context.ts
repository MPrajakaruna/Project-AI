import type { Employee, Project } from "@/types";

/** Compact workspace snapshot for the conversational assistant (must stay within token limits). */
export function buildWorkspaceContextForAssistant(
  projects: Project[],
  employees: Employee[],
  todayIso: string,
): string {
  const lines: string[] = [
    `Today's date (ISO): ${todayIso}`,
    "",
    "=== PROJECTS (use only these; never invent projects) ===",
  ];
  for (const p of projects.slice(0, 80)) {
    lines.push(
      [
        `• "${p.name}"`,
        `  id: ${p.id}`,
        `  status: ${p.status}`,
        `  progress: ${p.progress}%`,
        `  client: ${p.customerName?.trim() || "—"}`,
        `  total price: ${p.projectPrice != null ? p.projectPrice : "—"}`,
        `  advance paid: ${p.advancePaymentAmount != null ? p.advancePaymentAmount : "—"}`,
        `  start: ${p.startDate || "—"}`,
        `  deadline: ${p.endDate || "—"}`,
        `  description: ${(p.description || "").slice(0, 200)}${(p.description || "").length > 200 ? "…" : ""}`,
      ].join("\n"),
    );
  }
  lines.push("", "=== TEAM (names only; do not invent people) ===");
  for (const e of employees.slice(0, 100)) {
    lines.push(`• ${e.name}${e.role ? ` — ${e.role}` : ""}`);
  }
  return lines.join("\n");
}
