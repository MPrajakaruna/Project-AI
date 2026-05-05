import { cn } from "@/lib/utils";

interface AvatarGroupProps {
  users: { id: string; name: string }[];
  max?: number;
  size?: "sm" | "md";
}

const PALETTE = [
  "bg-[hsl(217_91%_60%/0.15)] text-[hsl(217_91%_70%)]",
  "bg-[hsl(280_85%_65%/0.15)] text-[hsl(280_85%_75%)]",
  "bg-[hsl(160_70%_45%/0.15)] text-[hsl(160_70%_55%)]",
  "bg-[hsl(40_90%_55%/0.15)] text-[hsl(40_90%_65%)]",
  "bg-[hsl(330_75%_60%/0.15)] text-[hsl(330_75%_70%)]",
  "bg-[hsl(195_80%_55%/0.15)] text-[hsl(195_80%_65%)]",
];

export function AvatarGroup({ users, max = 3, size = "sm" }: AvatarGroupProps) {
  const shown = users.slice(0, max);
  const remaining = users.length - max;
  const sizeClass = size === "sm" ? "h-6 w-6 text-[10px]" : "h-8 w-8 text-xs";

  return (
    <div className="flex -space-x-1.5">
      {shown.map((u, i) => (
        <div
          key={u.id}
          className={cn(
            "inline-flex items-center justify-center rounded-full ring-2 ring-background font-semibold",
            sizeClass,
            PALETTE[i % PALETTE.length],
          )}
          title={u.name}
        >
          {u.name.charAt(0)}
        </div>
      ))}
      {remaining > 0 && (
        <div
          className={cn(
            "inline-flex items-center justify-center rounded-full ring-2 ring-background bg-muted text-muted-foreground font-medium",
            sizeClass,
          )}
        >
          +{remaining}
        </div>
      )}
    </div>
  );
}
