import type { Task } from "@/types";

export function hasNonEmptyDate(value: string | undefined): boolean {
  return Boolean(value && String(value).trim());
}

/** Bar start on timeline: explicit start, or due date when start is unset (single-day bar). */
export function ganttBarStartIso(task: Task): string {
  const due = task.dueDate?.trim();
  if (!due) return "";
  const start = task.startDate?.trim();
  return start || due;
}

/** Tasks that can be drawn on the Gantt when only DB due_date is set. */
export function isTaskOnGanttChart(task: Task): boolean {
  return hasNonEmptyDate(task.dueDate);
}
