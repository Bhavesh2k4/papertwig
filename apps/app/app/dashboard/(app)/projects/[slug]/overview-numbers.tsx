"use client";

import type { Figure } from "@papertwig/core/overview";
import { figureChange } from "@papertwig/core/overview";
import { cn } from "@papertwig/ui/lib/utils";
import { ArrowDownRightIcon, ArrowUpRightIcon, MinusIcon } from "lucide-react";
import { useState } from "react";
import { OverviewChart, type Part } from "./overview-chart";

const number = new Intl.NumberFormat("en-GB");

export type NumbersFigure = Figure & {
  label: string;
  note: string;
  /** A share, not a count: shown with %, and moved by the difference. */
  percent?: boolean;
  /** What it is made of, a line each; each can be shown alone. */
  parts?: Part[];
};

// The project's figures (Phase 10; owner's pick, 2026-12-24). Each is a cell of the frame, as
// the tabs above are, and opens its chart below.
export function OverviewNumbers({
  dates,
  figures,
  initial,
}: {
  dates: string[];
  figures: NumbersFigure[];
  initial: string;
}) {
  const [label, setLabel] = useState(initial);
  const open = figures.find((f) => f.label === label) ?? figures[0];
  return (
    <section
      aria-label="Numbers"
      data-tool="forms"
      className="overflow-hidden rounded-sm border border-border bg-card"
    >
      <div className="grid grid-cols-2 border-b border-border bg-background md:grid-cols-5">
        {figures.map((f) => (
          <button
            key={f.label}
            type="button"
            aria-pressed={f === open}
            onClick={() => setLabel(f.label)}
            className={cn(
              "min-w-0 border-border px-[18px] py-3.5 text-left outline-none hover:bg-card focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset max-md:even:border-l max-md:nth-[n+3]:border-t max-md:last:odd:col-span-2 md:border-l md:first:border-l-0",
              // The open one covers the line below it.
              f === open && "bg-card shadow-[0_1px_0_var(--card)]",
            )}
          >
            <span
              className={cn(
                "block text-[0.8125rem]",
                f === open ? "font-medium text-foreground" : "text-muted-foreground",
              )}
            >
              {f.label}
            </span>
            <span className="mt-1 flex flex-wrap items-baseline gap-x-2">
              <span className="text-2xl leading-tight font-semibold tracking-[-0.02em]">
                {f.now === null ? "—" : `${number.format(f.now)}${f.percent ? "%" : ""}`}
              </span>
              <Change figure={f} />
            </span>
            <span className="mt-1 block text-xs text-subtle-foreground">{f.note}</span>
          </button>
        ))}
      </div>
      {open ? (
        // A new chart for each figure, so a line shown alone does not carry over.
        <OverviewChart key={open.label} dates={dates} figure={open} />
      ) : null}
    </section>
  );
}

/** "↗ 48%": how a figure moved since the period before; for a share, 69% to 72% is 3%. */
function Change({ figure }: { figure: NumbersFigure }) {
  const change = figureChange(figure, figure.percent);
  if (change === null) return null;
  const Icon = change > 0 ? ArrowUpRightIcon : change < 0 ? ArrowDownRightIcon : MinusIcon;
  return (
    <span className="inline-flex items-center gap-0.5 text-xs text-muted-foreground">
      <Icon aria-hidden className={cn("size-3", change > 0 && "text-success")} />
      {number.format(Math.abs(change))}%
      <span className="sr-only">{change < 0 ? " less" : " more"} than the period before</span>
    </span>
  );
}
