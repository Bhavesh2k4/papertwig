"use client";

import type { FormDefinition } from "@papertwig/core";
import { questionName } from "@papertwig/core/form-edit";
import { linesOf, type Reach } from "@papertwig/core/form-reach";
import { cn } from "@papertwig/ui/lib/utils";
import { CalculatorIcon, FlagIcon } from "lucide-react";
import { useId, useMemo } from "react";
import { TypeTile } from "../responses/type-tile";
import { LogicCanvas } from "./logic-canvas";
import { CARD, layoutMap, type Spot } from "./logic-map-layout";
import { neverWhy } from "./logic-rules";

// The whole form as a map (owner's pick, 2026-12-25). Picking a question shows its rules
// beside the map, turns its lines blue and puts the answers on them. Only a question nobody
// can get to is grey.

export function LogicMap({
  draft,
  reach,
  selected,
  broken,
  onSelect,
}: {
  draft: FormDefinition;
  reach: Reach;
  selected: string;
  /** Questions with a rule to fix or finish. */
  broken: ReadonlySet<string>;
  onSelect: (id: string) => void;
}) {
  const tip = useId();
  const map = useMemo(() => layoutMap(draft, linesOf(draft, reach), reach), [draft, reach]);
  const mine = map.paths.filter((p) => p.line.from === selected);
  const rest = map.paths.filter((p) => p.line.from !== selected);
  const ends = new Map((draft.endings ?? []).map((e) => [`e:${e.id}`, e.title]));

  const box = ({ x, y, height }: Spot) => ({ left: x, top: y, width: CARD, height });
  const card = (dead: boolean) =>
    cn(
      "absolute flex items-center gap-2.5 rounded-sm border border-border px-2.5 text-left text-sm font-medium",
      dead ? "bg-muted text-muted-foreground" : "bg-card",
    );

  return (
    <LogicCanvas width={map.width} height={map.height}>
      <svg
        aria-hidden
        width={map.width}
        height={map.height}
        className="pointer-events-none absolute inset-0"
      >
        <defs>
          {["on", "off"].map((k) => (
            <marker
              key={k}
              id={`${tip}${k}`}
              viewBox="0 0 10 10"
              refX="9"
              refY="5"
              markerWidth="7"
              markerHeight="7"
              orient="auto"
            >
              <path
                d="M0 0 10 5 0 10z"
                className={k === "on" ? "fill-tool" : "fill-subtle-foreground"}
              />
            </marker>
          ))}
        </defs>
        {[...rest, ...mine].map(({ line, d }) => {
          const on = line.from === selected;
          return (
            <path
              key={`${line.from}>${line.to}`}
              d={d}
              markerEnd={`url(#${tip}${on ? "on" : "off"})`}
              strokeWidth={on ? 2.2 : 1.4}
              className={cn(
                "fill-none",
                on ? "stroke-tool" : "stroke-subtle-foreground",
                !line.used && "opacity-30",
              )}
            />
          );
        })}
      </svg>
      {map.spots.map((s) => {
        const i = draft.questions.findIndex((x) => x.id === s.key);
        const q = draft.questions[i];
        const dead = !reach.seen.has(s.key);
        if (!q)
          return (
            <div key={s.key} style={box(s)} className={card(dead)}>
              <span className="grid size-6 shrink-0 place-items-center rounded-[4px] bg-qtype-other">
                <FlagIcon aria-hidden className="size-3.5" />
              </span>
              <span className="grid min-w-0">
                <span className="truncate">{ends.get(s.key) || "The end"}</span>
                {dead ? <span className="text-xs font-normal">Nobody gets here</span> : null}
              </span>
            </div>
          );
        const note = dead
          ? "Nobody gets here"
          : broken.has(q.id)
            ? "Has a rule to fix"
            : q.rules?.some((_, r) => neverWhy(reach, q, r))
              ? "A rule never happens"
              : null;
        return (
          <button
            key={s.key}
            type="button"
            style={box(s)}
            aria-pressed={s.key === selected}
            title={questionName(q)}
            onClick={() => onSelect(q.id)}
            className={cn(
              card(dead),
              "outline-none hover:border-tool focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-tool aria-pressed:ring-1 aria-pressed:ring-tool",
            )}
          >
            <TypeTile type={q.type} className={dead ? "opacity-50 grayscale" : ""} />
            <span className="grid min-w-0 flex-1">
              <span className="truncate">
                {i + 1}. {questionName(q)}
              </span>
              {note ? <span className="text-xs font-normal text-destructive">{note}</span> : null}
            </span>
            {q.rules?.some((r) => r.set?.length) ? (
              <>
                <CalculatorIcon aria-hidden className="size-3.5 shrink-0 text-muted-foreground" />
                <span className="sr-only">Changes a variable</span>
              </>
            ) : null}
          </button>
        );
      })}
      {mine.map(({ line, label }) =>
        line.label ? (
          <span
            key={line.to}
            title={line.label}
            style={{ left: label.x, top: label.y }}
            className={cn(
              "absolute max-w-32 -translate-y-1/2 truncate rounded-sm border border-tool bg-card px-1.5 text-xs leading-[18px] font-medium",
              label.beside ? "translate-x-2" : "-translate-x-1/2",
            )}
          >
            {line.label}
          </span>
        ) : null,
      )}
    </LogicCanvas>
  );
}
