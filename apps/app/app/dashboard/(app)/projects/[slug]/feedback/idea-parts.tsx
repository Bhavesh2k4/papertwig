import { type IdeaFilters, ideasHref } from "@papertwig/core/idea-board";
import { cn } from "@papertwig/ui/lib/utils";
import { MessageSquareIcon } from "lucide-react";
import Link from "next/link";

// The small parts an idea shows on the board's cards and in the lists.

const FOCUS = "rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring";

export const votesText = (n: number) =>
  `${n.toLocaleString("en-US")} ${n === 1 ? "vote" : "votes"}`;

/** The idea's tag; pressing it lists only that tag, and pressing it again all of them. */
export function IdeaTag({
  base,
  filters,
  tag,
}: {
  base: string;
  filters: IdeaFilters;
  tag: { id: string; name: string };
}) {
  const on = filters.tag === tag.id;
  return (
    <Link
      href={ideasHref(base, { ...filters, page: undefined, tag: on ? undefined : tag.id })}
      scroll={false}
      draggable={false}
      title={on ? "Show every tag" : `Show only ${tag.name}`}
      className={cn(
        FOCUS,
        "max-w-full truncate bg-muted px-1.5 py-0.5 text-xs text-foreground hover:bg-border",
      )}
    >
      {tag.name}
    </Link>
  );
}

/** How many comments the board shows, and how many were reported. */
export function IdeaComments({
  href,
  comments,
  reported,
}: {
  /** The idea's page. */
  href: string;
  comments: number;
  reported: number;
}) {
  return (
    <>
      {reported > 0 ? (
        <Link
          href={`${href}#comments-heading`}
          draggable={false}
          data-testid="idea-reported"
          className={cn(FOCUS, "font-medium text-destructive underline-offset-4 hover:underline")}
        >
          {reported} reported
        </Link>
      ) : null}
      {comments > 0 ? (
        <span className="inline-flex items-center gap-1 tabular-nums">
          <MessageSquareIcon aria-hidden className="size-3.5" />
          {comments}
          <span className="sr-only">{comments === 1 ? " comment" : " comments"}</span>
        </span>
      ) : null}
    </>
  );
}
