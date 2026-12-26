"use client";

import { initialsOf, type TestimonialAction } from "@papertwig/core/testimonial";
import type { OwnerTestimonial } from "@papertwig/db/testimonial";
import { Button } from "@papertwig/ui/components/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@papertwig/ui/components/dropdown-menu";
import { cn } from "@papertwig/ui/lib/utils";
import { EllipsisIcon, StarIcon } from "lucide-react";
import Link from "next/link";

// The pieces a card and a row of the list share.

/** What can be done with one testimonial, from testimonial-board.tsx. */
export type Doing = {
  pending: boolean;
  canDelete: boolean;
  ticked: ReadonlySet<string>;
  tick: (id: string, on: boolean) => void;
  act: (action: TestimonialAction, ids: readonly string[]) => void;
  editTags: (t: OwnerTestimonial) => void;
  /** Asks first. */
  remove: (t: OwnerTestimonial) => void;
  tagHref: (tag: string) => string;
};
type Props = { t: OwnerTestimonial; doing: Doing };

export function Tick({ t, doing, className }: Props & { className?: string }) {
  return (
    <input
      type="checkbox"
      aria-label={`Select the testimonial of ${t.authorName}`}
      checked={doing.ticked.has(t.id)}
      onChange={(e) => doing.tick(t.id, e.currentTarget.checked)}
      className={cn("size-4 shrink-0 accent-primary", className)}
    />
  );
}

export function Stars({ rating }: { rating: number | null }) {
  if (rating === null) return null;
  return (
    <span className="flex shrink-0 gap-0.5" role="img" aria-label={`${rating} of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <StarIcon
          key={n}
          aria-hidden
          className={cn("size-3.5", n <= rating ? "fill-current text-foreground" : "text-border")}
        />
      ))}
    </span>
  );
}

export function Face({ t, small = false }: { t: OwnerTestimonial; small?: boolean }) {
  const size = small ? "size-6 text-[0.625rem]" : "size-9 text-[0.8125rem]";
  return t.hasAvatar ? (
    // The app never serves files: this redirects to a short-lived link on the pages host.
    <img
      src={`/dashboard/avatars/${t.id}`}
      alt=""
      className={cn("shrink-0 rounded-full bg-muted object-cover", size)}
    />
  ) : (
    <span
      aria-hidden
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full bg-tool-soft font-semibold text-tool-ink",
        size,
      )}
    >
      {initialsOf(t.authorName)}
    </span>
  );
}

export function Tags({ t, doing }: Props) {
  if (t.tags.length === 0) return null;
  return (
    <ul aria-label="Tags" className="m-0 flex list-none flex-wrap gap-1.5 p-0">
      {t.tags.map((tag) => (
        <li key={tag}>
          <Link
            href={doing.tagHref(tag)}
            aria-label={`Show testimonials tagged ${tag}`}
            className="block rounded-sm bg-muted px-1.5 py-0.5 text-xs break-all text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            {tag}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** Approve (unless approved) and Reject (unless rejected). */
export function Decide({ t, doing }: Props) {
  const button = (action: "approve" | "reject", label: string) => (
    <Button
      size="sm"
      variant={action === "approve" ? "default" : "outline"}
      disabled={doing.pending}
      aria-label={`${label} the testimonial of ${t.authorName}`}
      onClick={() => doing.act(action, [t.id])}
    >
      {label}
    </Button>
  );
  return (
    <>
      {t.status === "approved" ? null : button("approve", "Approve")}
      {t.status === "rejected" ? null : button("reject", "Reject")}
    </>
  );
}

/** The ⋯ menu. Delete is the owner's; the action checks again. */
export function More({ t, doing }: Props) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        render={
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label={`More for the testimonial of ${t.authorName}`}
          />
        }
      >
        <EllipsisIcon aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onClick={() => doing.editTags(t)}>Edit tags</DropdownMenuItem>
        {doing.canDelete ? (
          <DropdownMenuItem variant="destructive" onClick={() => doing.remove(t)}>
            Delete
          </DropdownMenuItem>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
