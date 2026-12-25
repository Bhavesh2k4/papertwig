"use client";

import type { Question } from "@papertwig/core";
import { cn } from "@papertwig/ui/lib/utils";
import Link from "next/link";
import { LocalTime } from "../../../../local-time";
import type { Row } from "./browse";
import { TypeTile } from "./type-tile";

export type Column = { id: string; name: string; type: Question["type"] };

const PINNED = "sticky left-0 border-r border-r-border px-[18px]";

// Every question of the live version as a column, scrolling sideways past the person.
export function ResponsesTable({
  label,
  rows,
  columns,
  hidden,
  ticked,
  tick,
  tickAll,
  maxHeight,
}: {
  label: string;
  rows: readonly Row[];
  columns: readonly Column[];
  hidden: readonly string[];
  ticked: ReadonlySet<string>;
  tick: (id: string, on: boolean) => void;
  tickAll: (on: boolean) => void;
  maxHeight: string;
}) {
  const shown = columns.map((c, i) => ({ ...c, i })).filter((c) => !hidden.includes(c.id));
  return (
    <div className="overflow-auto" style={{ maxHeight }}>
      <table
        aria-label={label}
        className="min-w-full border-separate border-spacing-0 text-left text-[0.8125rem]"
      >
        <thead>
          <tr>
            <th
              scope="col"
              className={cn(
                PINNED,
                "top-0 z-20 border-b border-b-border bg-background py-2.5 font-medium",
              )}
            >
              <span className="flex items-center gap-3">
                <input
                  type="checkbox"
                  aria-label="Select all on this page"
                  checked={rows.every((r) => ticked.has(r.id))}
                  onChange={(e) => tickAll(e.currentTarget.checked)}
                  className="size-4 accent-primary"
                />
                Person
              </span>
            </th>
            {shown.map((c) => (
              <th
                key={c.id}
                scope="col"
                title={c.name}
                className="sticky top-0 z-10 border-b border-border bg-background px-3.5 py-2.5 font-medium"
              >
                <span className="flex max-w-56 min-w-32 items-center gap-2">
                  <TypeTile type={c.type} className="size-5" />
                  <span className="truncate">{c.name}</span>
                </span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="group">
              <th
                scope="row"
                className={cn(
                  PINNED,
                  "z-10 border-b border-b-divider bg-card font-normal group-hover:bg-background",
                )}
              >
                <span className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    aria-label={`Select ${r.who}`}
                    checked={ticked.has(r.id)}
                    onChange={(e) => tick(r.id, e.currentTarget.checked)}
                    className="size-4 shrink-0 accent-primary"
                  />
                  <Link
                    href={r.href}
                    scroll={false}
                    className="grid w-28 rounded-sm py-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring sm:w-56"
                  >
                    <span title={r.who} className="truncate text-sm font-medium">
                      {r.who}
                    </span>
                    <span className="truncate text-xs text-muted-foreground">
                      <LocalTime at={r.at} show="until" />
                    </span>
                  </Link>
                </span>
              </th>
              {shown.map((c) => (
                <td key={c.id} className="border-b border-divider px-3.5 group-hover:bg-background">
                  <span title={r.cells[c.i]} className="block max-w-56 truncate">
                    {r.cells[c.i] || <span className="text-subtle-foreground">–</span>}
                  </span>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
