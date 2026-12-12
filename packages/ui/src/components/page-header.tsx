import { cn } from "cn";
import type * as React from "react";

// App page header (quiet volume, 24px on phones, 30px from md): an optional icon, an
// optional h1, an optional note beside it, an optional line of description and an optional
// action, which should be the page's one main action. On phones the action drops under
// the title at full width. Dashboard pages leave out the title: their name heads the top
// bar (DECISIONS 2026-12-12).
function PageHeader({
  title,
  icon,
  note,
  description,
  action,
  className,
}: {
  title?: React.ReactNode;
  icon?: React.ReactNode;
  note?: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <header
      data-slot="page-header"
      className={cn("flex flex-wrap items-center gap-x-3 gap-y-4", className)}
    >
      <div className="grid min-w-0 flex-1 gap-1.5">
        {icon || title || note ? (
          <div className="flex min-w-0 items-center gap-3">
            {icon}
            {title ? (
              <h1 className="font-display text-2xl leading-[1.1] font-extrabold tracking-[-0.035em] break-words md:text-title">
                {title}
              </h1>
            ) : null}
            {note ? (
              <span className="text-[0.8125rem] text-subtle-foreground tabular-nums">{note}</span>
            ) : null}
          </div>
        ) : null}
        {description ? (
          <p className="max-w-prose text-sm text-muted-foreground">{description}</p>
        ) : null}
      </div>
      {action ? (
        <div className="flex shrink-0 items-center gap-2 max-sm:w-full max-sm:*:flex-1">
          {action}
        </div>
      ) : null}
    </header>
  );
}

export { PageHeader };
