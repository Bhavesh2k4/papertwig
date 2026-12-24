import { PlantMark, type PlantName } from "@papertwig/ui/marks";
import { cn } from "cn";
import type * as React from "react";

// Empty state (DESIGN.md, Dashboard): explain, show the tool's plant, offer one action.
function EmptyState({
  plant,
  title,
  description,
  action,
  className,
}: {
  plant?: PlantName;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      data-slot="empty-state"
      className={cn(
        "grid justify-items-center gap-3 rounded-xl border border-border bg-card px-6 py-10 text-center",
        className,
      )}
    >
      {plant ? <PlantMark plant={plant} size={96} /> : null}
      <h2 className="font-display text-2xl leading-tight font-[750] tracking-[-0.03em]">{title}</h2>
      {description ? <p className="max-w-xs text-sm text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}

export { EmptyState };
