import { cn } from "@/lib/utils";

/**
 * Calm, restrained status pill.
 * Color is reserved for meaningful states: success / warning / danger / primary.
 * Neutral states use muted tones so dashboards stay quiet.
 */
export function StatusPill({ status, className }: { status: string; className?: string }) {
  const styles: Record<string, string> = {
    // Project / generic
    active: "bg-success/10 text-success ring-1 ring-inset ring-success/25",
    overdue: "bg-destructive/10 text-destructive ring-1 ring-inset ring-destructive/25",
    completed: "bg-primary/10 text-primary ring-1 ring-inset ring-primary/25",
    hold: "bg-warning/10 text-warning ring-1 ring-inset ring-warning/25",
    // Back-compat (older strings)
    "on-hold": "bg-warning/10 text-warning ring-1 ring-inset ring-warning/25",
    planning: "bg-muted text-muted-foreground ring-1 ring-inset ring-border",

    // Tasks
    todo: "bg-muted text-muted-foreground ring-1 ring-inset ring-border",
    "in-progress": "bg-primary/10 text-primary ring-1 ring-inset ring-primary/25",
    done: "bg-success/10 text-success ring-1 ring-inset ring-success/25",
    blocked: "bg-destructive/10 text-destructive ring-1 ring-inset ring-destructive/25",

    // Milestones
    upcoming: "bg-primary/10 text-primary ring-1 ring-inset ring-primary/25",
    // `overdue` styling is shared with projects (same destructive tone)

    // Employees
    free: "bg-muted text-muted-foreground ring-1 ring-inset ring-border",
    // `hold` for employees shares project/task hold styling (defined above)

    // Payments
    pending: "bg-warning/10 text-warning ring-1 ring-inset ring-warning/25",
    paid: "bg-success/10 text-success ring-1 ring-inset ring-success/25",
    cancelled: "bg-muted text-muted-foreground ring-1 ring-inset ring-border",
    income: "bg-success/10 text-success ring-1 ring-inset ring-success/25",
    expense: "bg-muted text-muted-foreground ring-1 ring-inset ring-border",
    invoice: "bg-primary/10 text-primary ring-1 ring-inset ring-primary/25",
    refund: "bg-warning/10 text-warning ring-1 ring-inset ring-warning/25",
  };

  const label =
    status === "on-hold" || status === "hold"
      ? "Hold"
      : status === "completed"
        ? "Completed"
        : status === "overdue"
          ? "Overdue"
          : status === "active"
            ? "Active"
            : status === "free"
              ? "Free"
            : status.replace("-", " ");

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium capitalize tracking-tight",
        styles[status] || "bg-muted text-muted-foreground ring-1 ring-inset ring-border",
        className,
      )}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current opacity-70" />
      {label}
    </span>
  );
}

export function PriorityBadge({ priority, className }: { priority: string; className?: string }) {
  const styles: Record<string, string> = {
    low: "bg-muted text-muted-foreground ring-1 ring-inset ring-border",
    medium: "bg-primary/10 text-primary ring-1 ring-inset ring-primary/25",
    high: "bg-warning/10 text-warning ring-1 ring-inset ring-warning/25",
    urgent: "bg-destructive/10 text-destructive ring-1 ring-inset ring-destructive/25",
  };

  return (
    <span
      className={cn(
        "inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium capitalize",
        styles[priority] || "bg-muted text-muted-foreground ring-1 ring-inset ring-border",
        className,
      )}
    >
      {priority}
    </span>
  );
}
