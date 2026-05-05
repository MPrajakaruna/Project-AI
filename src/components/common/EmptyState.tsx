import { type ReactNode } from "react";

interface EmptyStateProps {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}

export function EmptyState({ icon, title, description, action }: EmptyStateProps) {
  return (
    <div className="flex flex-col items-center justify-center py-20 px-4 text-center">
      <div className="flex h-14 w-14 items-center justify-center rounded-2xl border border-border bg-card text-muted-foreground mb-5 shadow-soft">
        {icon}
      </div>
      <h3 className="text-heading-sm mb-1.5 text-foreground">{title}</h3>
      <p className="text-body-sm text-muted-foreground max-w-sm mb-6">{description}</p>
      {action}
    </div>
  );
}
