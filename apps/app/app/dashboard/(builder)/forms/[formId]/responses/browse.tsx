"use client";

import type { InboxLayout, InboxView, ResponseAction } from "@papertwig/core/inbox";
import { Button } from "@papertwig/ui/components/button";
import { Sheet, SheetContent, SheetTitle } from "@papertwig/ui/components/sheet";
import { cn } from "@papertwig/ui/lib/utils";
import { XIcon } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useActionState, useState, useTransition } from "react";
import { LocalTime } from "../../../../local-time";
import { responsesAction } from "./actions";
import { ColumnsMenu, useHiddenColumns } from "./columns-menu";
import { ActingContext, ResponseActions } from "./response-actions";
import { type Column, ResponsesTable } from "./responses-table";
import { initialResponsesState } from "./state";

export type Row = {
  id: string;
  at: Date;
  who: string;
  next: string | null;
  href: string;
  /** Each column's answer, for the table. */
  cells: string[];
};

const STRIP =
  "flex min-h-14 flex-wrap items-center gap-x-4 gap-y-2.5 border-b border-border bg-background px-[18px] py-2.5";
const TALL = "max(30rem,calc(100dvh-14.5rem))";

// The Responses tab's frame (owner's pick, 2026-12-25): the people with the one being read
// beside them, or a table with every question as a column. Ticking some swaps the strip on top
// for what can be done with them. On a phone the list and the one being read take turns.
export function Browse({
  formId,
  view,
  as,
  rows,
  columns,
  canDelete,
  openId,
  chosen,
  closeHref,
  folders,
  tools,
  opened,
  empty,
  pager,
}: {
  formId: string;
  view: InboxView;
  as: InboxLayout;
  rows: Row[];
  columns: Column[];
  canDelete: boolean;
  openId: string | null;
  /** They opened it; not the first one, shown until they do. */
  chosen: boolean;
  closeHref: string;
  folders: ReactNode;
  tools: ReactNode;
  opened: ReactNode;
  /** In place of the rows when there are none. */
  empty: ReactNode;
  pager: ReactNode;
}) {
  const router = useRouter();
  const [state, action, pending] = useActionState(responsesAction, initialResponsesState);
  const [, start] = useTransition();
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const [hidden, setHidden] = useHiddenColumns(formId);
  // Rows that left (deleted, moved) leave their ticks behind.
  const picked = rows.filter((r) => ticked.has(r.id)).map((r) => r.id);
  const tick = (id: string, on: boolean) => {
    const now = new Set(ticked);
    if (on) now.add(id);
    else now.delete(id);
    setTicked(now);
  };
  const act = (what: ResponseAction, ids: readonly string[]) => {
    const data = new FormData();
    data.set("formId", formId);
    data.set("action", what);
    for (const id of ids) data.append("ids", id);
    start(() => action(data));
  };
  const table = as === "table";
  const reading = !table && chosen && rows.length > 0;
  const failed = state.status === "error" && !pending;
  const note =
    pending || state.status !== "idle" ? (
      <p
        role={failed ? "alert" : "status"}
        className={cn(
          "border-b border-border px-[18px] py-2.5 text-[0.8125rem]",
          failed && "font-medium text-destructive",
        )}
      >
        {pending ? "Working…" : state.status === "idle" ? null : state.message}
      </p>
    ) : null;
  return (
    <ActingContext value={{ view, canDelete, pending, act }}>
      <div className="overflow-hidden rounded-sm border border-border bg-card">
        {picked.length > 0 ? (
          <section
            aria-label="Selected responses"
            className={cn(STRIP, reading && "max-lg:hidden")}
          >
            <p className="text-sm font-medium tabular-nums">{picked.length} selected</p>
            <ResponseActions ids={picked} />
            {table || picked.length === rows.length ? null : (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setTicked(new Set(rows.map((r) => r.id)))}
              >
                Select all {rows.length}
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="ml-auto"
              onClick={() => setTicked(new Set())}
            >
              <XIcon aria-hidden /> Clear
            </Button>
          </section>
        ) : (
          <div className={cn(STRIP, reading && "max-lg:hidden")}>
            {folders}
            {table && rows.length > 0 ? (
              <ColumnsMenu columns={columns} hidden={hidden} onChange={setHidden} />
            ) : null}
            {tools}
          </div>
        )}
        {table && chosen ? null : note}
        {rows.length === 0 ? (
          empty
        ) : table ? (
          <ResponsesTable
            label={view === "spam" ? "Spam" : "Responses"}
            rows={rows}
            columns={columns}
            hidden={hidden}
            ticked={ticked}
            tick={tick}
            tickAll={(on) => setTicked(new Set(on ? rows.map((r) => r.id) : []))}
            maxHeight={TALL}
          />
        ) : (
          <div
            className="grid lg:h-(--tall) lg:grid-cols-[340px_minmax(0,1fr)]"
            style={{ "--tall": TALL } as React.CSSProperties}
          >
            <ol
              aria-label={view === "spam" ? "Spam" : "Responses"}
              className={cn(
                "min-w-0 border-border lg:overflow-y-auto lg:border-r",
                reading && "max-lg:hidden",
              )}
            >
              {rows.map((r) => (
                <li
                  key={r.id}
                  className={cn(
                    "flex items-start gap-3 border-b border-divider pl-[18px] hover:bg-background",
                    r.id === openId && "lg:bg-accent lg:hover:bg-accent",
                  )}
                >
                  <input
                    type="checkbox"
                    aria-label={`Select ${r.who}`}
                    checked={ticked.has(r.id)}
                    onChange={(e) => tick(r.id, e.currentTarget.checked)}
                    className="mt-3.5 size-4 shrink-0 accent-primary"
                  />
                  <Link
                    href={r.href}
                    scroll={false}
                    aria-current={r.id === openId ? "true" : undefined}
                    className="min-w-0 flex-1 py-2.5 pr-[18px] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
                  >
                    <span className="flex items-baseline gap-2">
                      <span className="truncate text-sm font-medium">{r.who}</span>
                      <span className="ml-auto shrink-0 text-xs text-muted-foreground">
                        <LocalTime at={r.at} show="day" />
                      </span>
                    </span>
                    <span className="block min-h-5 truncate text-[0.8125rem] text-muted-foreground">
                      {r.next}
                    </span>
                  </Link>
                </li>
              ))}
            </ol>
            <section
              key={openId}
              aria-label="Response"
              className={cn(
                "min-w-0 p-[18px] lg:overflow-y-auto lg:p-6",
                !reading && "max-lg:hidden",
              )}
            >
              {opened}
            </section>
          </div>
        )}
        {rows.length > 0 ? <div className={cn(reading && "max-lg:hidden")}>{pager}</div> : null}
      </div>
      {table ? (
        <Sheet
          open={chosen}
          onOpenChange={(on) => {
            if (!on) router.push(closeHref, { scroll: false });
          }}
        >
          <SheetContent className="overflow-y-auto p-6 data-[side=right]:w-full data-[side=right]:sm:max-w-lg">
            <SheetTitle className="sr-only">Response</SheetTitle>
            {note}
            {opened}
          </SheetContent>
        </Sheet>
      ) : null}
    </ActingContext>
  );
}
