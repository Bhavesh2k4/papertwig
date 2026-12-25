"use client";

import type { WaitlistRow } from "@papertwig/db/waitlist-owner";
import { cn } from "@papertwig/ui/lib/utils";
import { UsersIcon } from "lucide-react";
import { useState } from "react";
import { LocalTime } from "../../../../local-time";
import { Person } from "./person";

// The line (owner's pick, 2026-12-25), with the person picked beside it; under them when there is
// no room.
export function People({
  rows,
  formId,
  owner,
  page,
  q,
}: {
  rows: readonly WaitlistRow[];
  formId: string;
  owner: boolean;
  page: number;
  q: string;
}) {
  const [picked, setPicked] = useState(rows[0]?.id);
  const row = rows.find((r) => r.id === picked) ?? rows[0];
  if (!row) return null;
  const inviter = rows.find((r) => r.email === row.referredBy);
  const person = (
    <Person
      row={row}
      formId={formId}
      owner={owner}
      page={page}
      q={q}
      invitedBy={
        inviter ? (
          <button
            type="button"
            onClick={() => setPicked(inviter.id)}
            className="max-w-full truncate rounded-sm underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            {inviter.email}
          </button>
        ) : undefined
      }
    />
  );
  const firstWaiting = rows.find((r) => !r.verifiedAt)?.id;
  return (
    <div className="grid lg:grid-cols-[minmax(0,1fr)_360px]">
      <ol className="min-w-0 border-border lg:border-r">
        {rows.map((r) => (
          <li key={r.id} className="border-divider not-last:border-b">
            {r.id === firstWaiting ? (
              <h3 className="border-b border-border bg-background px-[18px] py-2 text-xs text-muted-foreground">
                To confirm
              </h3>
            ) : null}
            <button
              type="button"
              aria-pressed={r.id === row.id}
              onClick={() => setPicked(r.id)}
              className={cn(
                "flex min-h-14 w-full items-center gap-4 px-[18px] py-2 text-left text-sm outline-none hover:bg-background focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
                r.id === row.id && "bg-accent hover:bg-accent",
              )}
            >
              <Place n={r.position} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{r.email}</span>
                <span className="block truncate text-xs text-muted-foreground">
                  <LocalTime at={r.joinedAt} show="day" />
                  {r.referredBy ? ` · via ${r.referredBy}` : ""}
                </span>
              </span>
              {r.counted > 0 ? (
                <span className="flex shrink-0 items-center gap-1.5 text-[0.8125rem] tabular-nums">
                  <UsersIcon aria-hidden className="size-3.5 text-subtle-foreground" />
                  {r.counted}
                  <span className="sr-only">{r.counted === 1 ? "friend" : "friends"}</span>
                </span>
              ) : null}
            </button>
            {r.id === row.id ? (
              <div className="bg-background py-4 pr-[18px] pl-[62px] lg:hidden">{person}</div>
            ) : null}
          </li>
        ))}
      </ol>
      <section aria-label={row.email} className="bg-background p-6 max-lg:hidden">
        <div className="sticky top-6 grid gap-5">
          <h3 className="flex min-w-0 items-baseline gap-2.5 text-base font-semibold">
            {row.position ? (
              <span className="text-muted-foreground tabular-nums">#{row.position}</span>
            ) : null}
            <span className="truncate">{row.email}</span>
          </h3>
          {person}
        </div>
      </section>
    </div>
  );
}

/** The place, or a dash until there is one. */
function Place({ n }: { n: number | null }) {
  return n === null ? (
    <span className="w-7 shrink-0 text-subtle-foreground">
      <span aria-hidden>–</span>
      <span className="sr-only">No place yet</span>
    </span>
  ) : (
    <span className="min-w-7 shrink-0 font-semibold tabular-nums">{n}</span>
  );
}
