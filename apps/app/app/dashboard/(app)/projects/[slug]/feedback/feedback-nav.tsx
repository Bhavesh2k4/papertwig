import type { IdeaGroup } from "@papertwig/core/idea-board";
import { cn } from "@papertwig/ui/lib/utils";
import Link from "next/link";
import type { ReactNode } from "react";

// Feedback's one bar (owner, 2026-12-26: one, not three stacked): its sections as words over
// a line, and at the end the search and tags of the ideas.

export function FeedbackNav({
  base,
  current,
  counts,
  children,
}: {
  base: string;
  current: "ideas" | "waiting" | "collect" | "page" | "changelog" | "settings";
  counts: Record<IdeaGroup, number>;
  children?: ReactNode;
}) {
  const tabs = [
    { key: "ideas", label: "Ideas", href: base, n: counts.public },
    { key: "waiting", label: "Waiting", href: `${base}?show=pending`, n: counts.pending },
    { key: "collect", label: "Collect", href: `${base}?tab=collect` },
    { key: "page", label: "Page", href: `${base}?tab=page` },
    { key: "changelog", label: "Changelog", href: `${base}?tab=changelog` },
    { key: "settings", label: "Settings", href: `${base}?tab=settings` },
  ] as const;
  return (
    <div className="flex items-end border-b border-border max-md:flex-wrap-reverse">
      <nav
        aria-label="Feedback sections"
        className="flex min-w-0 gap-6 max-md:w-full max-md:overflow-x-auto"
      >
        {tabs.map((t) => (
          <Link
            key={t.key}
            href={t.href}
            aria-current={current === t.key ? "page" : undefined}
            className={cn(
              "flex shrink-0 items-center gap-1.5 border-b-2 border-transparent pb-2.5 text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset pointer-coarse:pt-2.5",
              current === t.key && "border-foreground font-semibold text-foreground",
            )}
          >
            {t.label}
            {"n" in t ? (
              <span className="font-normal text-subtle-foreground tabular-nums">
                {t.n.toLocaleString("en-US")}
              </span>
            ) : null}
          </Link>
        ))}
      </nav>
      {children ? (
        <div className="ml-auto flex items-center max-md:mb-3 max-md:w-full max-md:border-b max-md:border-border">
          {children}
        </div>
      ) : null}
    </div>
  );
}
