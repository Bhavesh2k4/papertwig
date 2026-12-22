import { type IdeaStatus, STATUS_LABELS } from "@papertwig/core/feedback";

// Where an idea stands on the board (Phase 7 slice 5), and the board's tabs. Open ideas get
// no badge: that is the usual state. A shipped idea takes no votes, so its count shows as
// text instead of a Vote button.

export function StatusBadge({ status }: { status: IdeaStatus }) {
  if (status === "open") return null;
  return (
    <span
      className="inline-flex items-center rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-foreground"
      data-testid="idea-status"
    >
      {STATUS_LABELS[status]}
    </span>
  );
}

export function ShippedVotes({ votes }: { votes: number }) {
  return (
    <p className="text-sm text-muted-foreground" data-testid="shipped-votes">
      Shipped · {votes} {votes === 1 ? "vote" : "votes"}
    </p>
  );
}

/** "Ideas · Roadmap · Changelog" at the top of the board's pages. */
export function BoardTabs({ current }: { current: "ideas" | "roadmap" | "changelog" }) {
  const tabs = [
    { key: "ideas", href: "/feedback", label: "Ideas" },
    { key: "roadmap", href: "/roadmap", label: "Roadmap" },
    { key: "changelog", href: "/changelog", label: "Changelog" },
  ] as const;
  return (
    <nav aria-label="Board" className="flex gap-1 text-sm">
      {tabs.map((t) => (
        <a
          key={t.key}
          href={t.href}
          aria-current={current === t.key ? "page" : undefined}
          className="inline-flex min-h-11 items-center rounded-lg px-3 font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:bg-muted aria-[current=page]:text-foreground"
        >
          {t.label}
        </a>
      ))}
    </nav>
  );
}
