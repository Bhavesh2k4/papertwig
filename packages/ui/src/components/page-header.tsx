import { cn } from "cn";
import type * as React from "react";

// App page title (quiet volume, 24px on phones, 30px from md): one h1, an optional line of description and an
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
        <h1 className="font-display text-2xl font-extrabold tracking-[-0.035em] break-words md:text-title">
          {title}
        </h1>
        {description ? (
          <p className="max-w-prose text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {action ? <div className="flex shrink-0 items-center gap-2">{action}</div> : null}
    </header>
  );
}

export { PageHeader };
