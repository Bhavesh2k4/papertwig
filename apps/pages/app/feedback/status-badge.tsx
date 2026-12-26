import { type IdeaStatus, STATUS_LABELS } from "@papertwig/core/feedback";

// Where an idea stands on the board (Phase 7 slice 5). Open ideas get no badge: that is the
// usual state. A shipped idea takes no votes, so its count shows as text instead of a Vote
// button.

export const CHIP =
  "inline-flex items-center rounded-sm bg-muted px-1.5 py-0.5 text-xs font-medium text-foreground";

export function StatusBadge({ status }: { status: IdeaStatus }) {
  if (status === "open") return null;
  return (
    <span className={CHIP} data-testid="idea-status">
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
