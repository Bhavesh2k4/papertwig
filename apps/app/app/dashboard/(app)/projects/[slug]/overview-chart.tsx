"use client";

import { chartTop, type Figure } from "@papertwig/core/overview";
import { cn } from "@papertwig/ui/lib/utils";
import { type KeyboardEvent, type PointerEvent, useState } from "react";
import type { NumbersFigure } from "./overview-numbers";

export type Part = Figure & { name: string; tone: "main" | "second" };

const number = new Intl.NumberFormat("en-GB");
const short = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
const long = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

const stroke = { main: "stroke-tool", second: "stroke-orange-400" };
const fill = { main: "fill-tool", second: "fill-orange-400" };
const swatch = { main: "bg-tool", second: "bg-orange-400" };

type Values = (number | null)[];

// One figure per day as lines, each its own count from zero (never stacked: a signup would
// then lift the Forms line too). One line showing has the same days a period earlier in grey;
// two do not, as it would be unclear whose they are. Hand-drawn SVG: a few shapes need no
// chart library. Pointer, touch and the arrow keys read a day.
export function OverviewChart({ dates, figure }: { dates: string[]; figure: NumbersFigure }) {
  const [alone, setAlone] = useState<string | null>(null);
  const [at, setAt] = useState<number | null>(null);
  const parts: Part[] = figure.parts ?? [{ ...figure, name: figure.label, tone: "main" }];
  const lines = parts.map((p) => ({ ...p, faded: alone !== null && alone !== p.name }));
  const shown: Figure = parts.find((p) => p.name === alone) ?? figure;
  const name = alone ?? figure.label;
  const compared = alone !== null || parts.length === 1;
  // The scale stays put when one line is shown alone, so nothing jumps.
  const top = figure.percent
    ? 100
    : chartTop(Math.max(...parts.flatMap((p) => [...p.days, ...p.previous]).map((v) => v ?? 0)));

  const n = dates.length;
  const x = (i: number) => ((i + 0.5) / n) * 100;
  const y = (v: number) => 100 - (v / top) * 100;
  const text = (v: number | null | undefined) =>
    v === null || v === undefined ? "—" : `${number.format(v)}${figure.percent ? "%" : ""}`;
  const day = (i: number) => new Date(`${dates[i]}T00:00:00Z`);

  const point = (e: PointerEvent<HTMLElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const i = Math.floor(((e.clientX - box.left) / box.width) * n);
    setAt(Math.min(n - 1, Math.max(0, i)));
  };
  const key = (e: KeyboardEvent) => {
    const from = at ?? n - 1;
    const to = {
      ArrowLeft: from - 1,
      ArrowRight: from + 1,
      Home: 0,
      End: n - 1,
    }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    setAt(Math.min(n - 1, Math.max(0, to)));
  };
  // Every day of a week, else five dates; each stands under its own day.
  const ticks =
    n <= 7 ? dates.map((_, i) => i) : [0, 1, 2, 3, 4].map((t) => Math.round((t * (n - 1)) / 4));

  return (
    <>
      <div className="px-[18px] pt-6 pb-4 select-none">
        <div className="flex gap-3">
          <div
            aria-hidden
            className="flex h-44 w-8 flex-col justify-between text-right text-xs leading-none text-subtle-foreground tabular-nums sm:h-60"
          >
            {[top, top / 2, 0].map((t) => (
              <span key={t} className="-my-1.5">
                {text(t)}
              </span>
            ))}
          </div>
          <div
            role="slider"
            tabIndex={0}
            aria-label={`${name} per day`}
            aria-valuemin={0}
            aria-valuemax={n - 1}
            aria-valuenow={at ?? n - 1}
            aria-valuetext={`${long.format(day(at ?? n - 1))}: ${name} ${text(shown.days[at ?? n - 1])}, ${n} days earlier ${text(shown.previous[at ?? n - 1])}`}
            className="relative h-44 min-w-0 flex-1 touch-pan-y rounded-sm focus-control sm:h-60"
            onPointerMove={point}
            onPointerDown={point}
            onPointerLeave={() => setAt(null)}
            onKeyDown={key}
            onBlur={() => setAt(null)}
          >
            {[0, 50, 100].map((t) => (
              <span
                key={t}
                aria-hidden
                className="absolute inset-x-0 h-px bg-divider"
                style={{ top: `${t}%` }}
              />
            ))}
            <svg
              aria-hidden
              viewBox="0 0 100 100"
              preserveAspectRatio="none"
              className="absolute inset-0 size-full overflow-visible"
            >
              {lines.map((l) => (
                <path
                  key={l.name}
                  d={area(l.days, x, y)}
                  className={cn(
                    fill[l.tone],
                    "transition-opacity duration-150",
                    compared && !l.faded ? "opacity-10" : "opacity-0",
                  )}
                />
              ))}
              {compared ? (
                <path
                  d={path(shown.previous, x, y)}
                  className="fill-none stroke-input stroke-[1.5] opacity-55"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              ) : null}
              {lines.map((l) => (
                <path
                  key={l.name}
                  d={path(l.days, x, y)}
                  className={cn(
                    "fill-none stroke-2 transition-opacity duration-150",
                    stroke[l.tone],
                    l.faded && "opacity-20",
                  )}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                  vectorEffect="non-scaling-stroke"
                />
              ))}
            </svg>
            {at !== null ? (
              <>
                <span
                  aria-hidden
                  className="absolute inset-y-0 w-px bg-input"
                  style={{ left: `${x(at)}%` }}
                />
                <div
                  aria-hidden
                  className="pointer-events-none absolute top-1 z-10 grid gap-0.5 rounded-sm border border-border bg-card px-2.5 py-1.5 text-xs whitespace-nowrap shadow-float"
                  style={
                    x(at) > 50
                      ? { right: `calc(${100 - x(at)}% + 10px)` }
                      : { left: `calc(${x(at)}% + 10px)` }
                  }
                >
                  <span className="text-subtle-foreground">{long.format(day(at))}</span>
                  <span>
                    {name} <b className="font-semibold">{text(shown.days[at])}</b>
                  </span>
                  {alone === null && figure.parts
                    ? figure.parts.map((p) => (
                        <span key={p.name} className="flex items-center gap-1.5">
                          <span className={cn("h-0.5 w-3", swatch[p.tone])} />
                          {p.name} <b className="font-semibold">{text(p.days[at])}</b>
                        </span>
                      ))
                    : null}
                  <span className="text-subtle-foreground">
                    {n} days earlier {text(shown.previous[at])}
                  </span>
                </div>
              </>
            ) : null}
          </div>
        </div>
        <div
          aria-hidden
          className="relative mt-3 ml-11 h-4 text-xs text-subtle-foreground max-sm:[&>:nth-child(even)]:hidden"
        >
          {ticks.map((t) => (
            <span
              key={t}
              className="absolute -translate-x-1/2 whitespace-nowrap"
              style={{ left: `${x(t)}%` }}
            >
              {short.format(day(t))}
            </span>
          ))}
        </div>
      </div>
      <div className="flex min-h-10 flex-wrap items-center gap-x-1 border-t border-divider px-2.5 text-xs text-muted-foreground">
        {figure.parts ? (
          <fieldset className="contents">
            <legend className="sr-only">Show one line alone</legend>
            {figure.parts.map((p) => (
              <button
                key={p.name}
                type="button"
                aria-pressed={alone === p.name}
                onClick={() => setAlone(alone === p.name ? null : p.name)}
                className={cn(
                  "inline-flex h-7 items-center gap-1.5 rounded-sm px-2 transition-opacity duration-150 outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-pressed:bg-muted aria-pressed:font-medium aria-pressed:text-foreground pointer-coarse:h-11",
                  alone !== null && alone !== p.name && "[&>i]:opacity-30",
                )}
              >
                <i aria-hidden className={cn("size-2.5 rounded-[2px]", swatch[p.tone])} />
                {p.name}
              </button>
            ))}
          </fieldset>
        ) : (
          <span className="flex items-center gap-1.5 px-2">
            <span aria-hidden className="h-0.5 w-3.5 bg-tool" />
            {name}
          </span>
        )}
        {compared ? (
          <span className="flex items-center gap-1.5 px-2">
            <span aria-hidden className="h-0.5 w-3.5 bg-input/55" />
            {name}, {n} days earlier
          </span>
        ) : null}
      </div>
    </>
  );
}

type Scale = (v: number) => number;

/** The runs of days that have a value: a day without one leaves a gap in the line. */
function runs(values: Values): number[][] {
  const out: number[][] = [];
  values.forEach((v, i) => {
    if (v === null) return;
    const last = out.at(-1);
    if (last && last.at(-1) === i - 1) last.push(i);
    else out.push([i]);
  });
  return out;
}

const at2 = (x: number, y: number) => `${x.toFixed(2)},${y.toFixed(2)}`;

/** One line per run; a day on its own is a dot (a line to itself, with round ends). */
function path(values: Values, x: Scale, y: Scale): string {
  return runs(values)
    .map((run) => {
      const points = run.map((i) => at2(x(i), y(values[i] ?? 0)));
      return `M${(points.length === 1 ? [points[0], points[0]] : points).join("L")}`;
    })
    .join("");
}

/** The wash between a line and zero. */
function area(values: Values, x: Scale, y: Scale): string {
  return runs(values)
    .map((run) => {
      const line = run.map((i) => at2(x(i), y(values[i] ?? 0)));
      return `M${[at2(x(run[0] ?? 0), y(0)), ...line, at2(x(run.at(-1) ?? 0), y(0))].join("L")}Z`;
    })
    .join("");
}
