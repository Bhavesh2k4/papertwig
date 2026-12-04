import { cn } from "cn";
import type * as React from "react";

// Dashboard page title (quiet volume): one h1, an optional line of description and an
// optional action, which should be the page's one main action.
function PageHeader({
  title,
  description,
  action,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <header
      data-slot="page-header"
      className={cn("flex flex-wrap items-end justify-between gap-4", className)}
    >
      <div className="grid min-w-0 gap-1">
        <h1 className="font-display text-title font-extrabold break-words">{title}</h1>
        {description ? (
          <p className="max-w-prose text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
    </header>
  );
}

export { PageHeader };
