import { PlantMark, type PlantName } from "@papertwig/ui/marks";
import { cn } from "cn";
import type * as React from "react";

// Empty state (DESIGN.md, Dashboard): explain, show the tool's plant, offer one action.
// Sits in the tool's faint wash, so put it inside the tool's data-tool.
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
        "grid justify-items-center gap-3 rounded-xl border border-dashed border-input bg-card px-6 py-10 text-center",
        className,
      )}
    >
      {plant ? <PlantMark plant={plant} size={96} /> : null}
      <h2 className="font-display text-lg font-bold">{title}</h2>
      {description ? <p className="max-w-xs text-sm text-muted-foreground">{description}</p> : null}
      {action ? <div className="mt-1">{action}</div> : null}
    </div>
  );
}

export { EmptyState };
