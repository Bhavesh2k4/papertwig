import type { Friend, WaitlistRow } from "@papertwig/db/waitlist-owner";
import type { ReactNode } from "react";
import { LocalTime } from "../../../../local-time";
import { RemoveEntry } from "./remove-entry";

const STATE: Readonly<Record<Exclude<Friend["state"], "counted">, string>> = {
  to_confirm: "To confirm",
  refused: "Doesn't count",
};

// One person, opened: when they joined, who invited them, who they invited, and Remove.
export function Person({
  row,
  formId,
  owner,
  page,
  q,
  invitedBy,
}: {
  row: WaitlistRow;
  formId: string;
  owner: boolean;
  page: number;
  /** The search the list is showing. */
  q: string;
  /** Who invited them, when that opens them. */
  invitedBy?: ReactNode;
}) {
  const more = row.invited - row.friends.length;
  return (
    <div className="grid gap-4 text-[0.8125rem]">
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-5 gap-y-2">
        <dt className="text-muted-foreground">Joined</dt>
        <dd>
          <LocalTime at={row.joinedAt} show="dateTime" />
        </dd>
        {row.referredBy ? (
          <>
            <dt className="text-muted-foreground">Invited by</dt>
            <dd className="min-w-0 truncate">{invitedBy ?? row.referredBy}</dd>
          </>
        ) : null}
        {row.invited > 0 ? (
          <>
            <dt className="text-muted-foreground">Invited</dt>
            <dd className="min-w-0">
              <ul className="grid gap-1.5">
                {row.friends.map((f) => (
                  <li key={f.email} className="flex min-w-0 items-baseline gap-2">
                    <span className="truncate">{f.email}</span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular-nums">
                      {f.state === "counted" ? (f.place ? `#${f.place}` : "") : STATE[f.state]}
                    </span>
                  </li>
                ))}
                {more > 0 ? <li className="text-muted-foreground">and {more} more</li> : null}
              </ul>
            </dd>
          </>
        ) : null}
      </dl>
      {owner ? (
        <div>
          <RemoveEntry
            formId={formId}
            entryId={row.id}
            email={row.email}
            friends={row}
            page={page}
            q={q}
          />
        </div>
      ) : null}
    </div>
  );
}
