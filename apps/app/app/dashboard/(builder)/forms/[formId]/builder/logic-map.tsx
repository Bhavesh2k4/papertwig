"use client";

import type { FormDefinition } from "@papertwig/core";
import { TYPE_NAMES } from "@papertwig/core/form-edit";
import { type GraphEdge, logicGraph } from "@papertwig/core/form-graph";
import { groupLabel } from "@papertwig/core/form-logic-text";
import { Button } from "@papertwig/ui/components/button";
import { cn } from "@papertwig/ui/lib/utils";
import { CheckIcon, EyeOffIcon, MaximizeIcon, MinusIcon, PlusIcon } from "lucide-react";
import type * as React from "react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { layoutMap, type MapPath } from "./logic-layout";
import { Tile } from "./narrow-build";

// The form's logic as a map (owner's Logic mockups): questions in a column on a dotted
// canvas, grey arrows to the next question, blue curved jumps on the right with what they
// check, and dashed red jumps on the left that go backwards and are ignored. Drawn with
// plain HTML and SVG: the cards are buttons that pick the question; the arrows are a
// picture (the List view says the same in words). Zoom scales it; dragging pans it.

const ZOOM = { min: 0.4, max: 1.5, step: 0.1 } as const;
const clamp = (z: number) => Math.min(ZOOM.max, Math.max(ZOOM.min, Math.round(z * 100) / 100));

const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** What a line says: what the jump checks, "ignored", or nothing for the next step. */
function edgeLabels(draft: FormDefinition) {
  const byId = new Map(draft.questions.map((q) => [`q:${q.id}`, q]));
  return (e: GraphEdge) => {
    if (e.kind === "next") return e.label;
    if (e.ignored) return "ignored";
    const q = byId.get(e.from);
    const rule = e.rule === undefined ? undefined : q?.rules?.[e.rule];
    if (!q || !rule) return "";
    if (!rule.when)
      return (q.rules ?? []).some((r) => r.when && r.jump) ? "All other cases" : "Always";
    return short(groupLabel(draft, rule.when, q.id), 24);
  };
}

export function LogicMap({
  draft,
  selected,
  onSelect,
  header,
}: {
  draft: FormDefinition;
  selected: string;
  onSelect: (id: string) => void;
  /** The Map/List switch and the warning, on the left of the zoom controls. */
  header: React.ReactNode;
}) {
  const graph = useMemo(() => logicGraph(draft), [draft]);
  const layout = useMemo(() => layoutMap(graph, edgeLabels(draft)), [graph, draft]);
  const scroller = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState<number | null>(null);
  const z = zoom ?? 1;

  const fit = () => {
    const el = scroller.current;
    if (!el) return;
    const w = (el.clientWidth - 16) / layout.width;
    const h = (el.clientHeight - 16) / layout.height;
    setZoom(clamp(Math.min(1, w, h)));
  };
  // First view: as wide as fits, never above 100%, and on a phone never so small that the
  // cards cannot be read (the map then pans).
  // biome-ignore lint/correctness/useExhaustiveDependencies: only once, when the map first opens
  useLayoutEffect(() => {
    const el = scroller.current;
    if (zoom === null && el)
      setZoom(clamp(Math.min(1, Math.max(0.7, (el.clientWidth - 16) / layout.width))));
  }, []);

  // Bring the picked question into view when it is picked elsewhere (the list on the left).
  useEffect(
    () => reveal(scroller.current, `[data-node="${CSS.escape(`q:${selected}`)}"]`),
    [selected],
  );

  // Drag the canvas to pan; a press on a card still picks it.
  const drag = useRef<{ x: number; y: number; left: number; top: number } | null>(null);
  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = scroller.current;
    if (!el || e.button !== 0 || (e.target as HTMLElement).closest("button")) return;
    drag.current = { x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop };
    el.setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const el = scroller.current;
    const d = drag.current;
    if (!el || !d) return;
    el.scrollLeft = d.left - (e.clientX - d.x);
    el.scrollTop = d.top - (e.clientY - d.y);
  };
  const endDrag = () => {
    drag.current = null;
  };

  const byNode = new Map(graph.nodes.map((n) => [n.id, n]));
  const questions = new Map(draft.questions.map((q, i) => [`q:${q.id}`, { q, i }]));
  const endings = new Map((draft.endings ?? []).map((e) => [`e:${e.id}`, e]));

  return (
    <div className="flex h-full min-h-0 flex-col" data-tool="forms">
      <div className="flex min-h-12 shrink-0 flex-wrap items-center gap-2.5 px-4 py-2 xl:py-0">
        {header}
        <div className="ml-auto flex shrink-0 items-center gap-0.5 rounded-[9px] border border-border bg-card p-[3px]">
          <ZoomButton
            label="Zoom out"
            disabled={z <= ZOOM.min}
            onClick={() => setZoom(clamp(z - ZOOM.step))}
          >
            <MinusIcon aria-hidden />
          </ZoomButton>
          <output
            aria-label="Zoom"
            className="w-10 text-center text-xs font-semibold text-muted-foreground tabular-nums"
          >
            {Math.round(z * 100)}%
          </output>
          <ZoomButton
            label="Zoom in"
            disabled={z >= ZOOM.max}
            onClick={() => setZoom(clamp(z + ZOOM.step))}
          >
            <PlusIcon aria-hidden />
          </ZoomButton>
          <ZoomButton label="Fit the map in view" onClick={fit}>
            <MaximizeIcon aria-hidden />
          </ZoomButton>
        </div>
      </div>
      <div className="relative min-h-0 flex-1">
        <div
          ref={scroller}
          className="absolute inset-0 cursor-grab overflow-auto bg-canvas [background-image:radial-gradient(circle,color-mix(in_oklab,var(--input)_38%,transparent)_1px,transparent_1.5px)] [background-size:20px_20px] active:cursor-grabbing"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={endDrag}
          onPointerCancel={endDrag}
        >
          <p className="sr-only">
            Each card picks its question. The List view describes the same paths in words.
          </p>
          <div
            className="relative mx-auto"
            style={{ width: layout.width * z, height: layout.height * z }}
          >
            <div
              className="absolute top-0 left-0 origin-top-left"
              style={{ width: layout.width, height: layout.height, transform: `scale(${z})` }}
            >
              <Lines paths={layout.paths} width={layout.width} height={layout.height} />
              {layout.paths.map((p) =>
                p.label ? (
                  <span
                    key={p.id}
                    aria-hidden
                    className={cn(
                      "absolute flex h-[22px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-md border bg-card px-2 text-[0.71875rem] font-semibold whitespace-nowrap",
                      p.tone === "jump" && "border-tool/35 text-tool-ink",
                      p.tone === "back" && "border-destructive/35 text-destructive",
                      p.tone === "next" && "border-border text-muted-foreground",
                    )}
                    style={{ left: p.label.x, top: p.label.y, minWidth: p.label.w }}
                  >
                    {p.label.text}
                  </span>
                ) : null,
              )}
              {layout.nodes.map((b) => {
                const style = { left: b.x, top: b.y, width: b.w, height: b.h };
                const found = questions.get(b.id);
                if (found) {
                  const { q, i } = found;
                  const here = q.id === selected;
                  const count = q.rules?.length ?? 0;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      data-node={b.id}
                      aria-pressed={here}
                      aria-label={`Question ${i + 1}, ${TYPE_NAMES[q.type]}: ${q.label}${count ? `, ${count} ${count === 1 ? "rule" : "rules"}` : ""}${q.showIf ? ", shown only when conditions are met" : ""}`}
                      onClick={() => onSelect(q.id)}
                      className={cn(
                        "absolute flex cursor-pointer items-center gap-2.5 rounded-[10px] border bg-card px-3.5 text-left outline-none hover:shadow-sm focus-visible:ring-3 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas",
                        here ? "border-2 border-foreground px-[13px]" : "border-border",
                      )}
                      style={style}
                    >
                      <span className="w-3 shrink-0 text-xs font-semibold text-subtle-foreground tabular-nums">
                        {i + 1}
                      </span>
                      <Tile item={{ kind: "question", q }} size="sm" />
                      <span
                        className={cn(
                          "min-w-0 flex-1 truncate text-[0.8125rem]",
                          here ? "font-semibold" : "font-medium",
                        )}
                      >
                        {q.label || "Untitled"}
                      </span>
                      {q.showIf ? (
                        <EyeOffIcon
                          aria-hidden
                          className="size-3.5 shrink-0 text-subtle-foreground"
                        />
                      ) : null}
                      {count ? (
                        <span className="inline-flex h-5 min-w-6 shrink-0 items-center justify-center rounded-[5px] bg-tool-soft px-1 text-[0.6875rem] font-bold text-tool-ink">
                          {count}
                        </span>
                      ) : null}
                    </button>
                  );
                }
                const ending = endings.get(b.id);
                const node = byNode.get(b.id);
                const title = ending ? ending.title || "Untitled" : (node?.label ?? "");
                return (
                  <div
                    key={b.id}
                    className="absolute flex items-center gap-2.5 rounded-[10px] border border-live/25 bg-qtype-other/40 px-3 text-[0.8125rem] font-medium"
                    style={style}
                  >
                    <span className="sr-only">{ending ? "Ending: " : "End: "}</span>
                    <span className="grid size-[22px] shrink-0 place-items-center rounded-md bg-qtype-other text-foreground/85">
                      <CheckIcon aria-hidden className="size-[13px]" strokeWidth={2} />
                    </span>
                    <span className="min-w-0 truncate">{title}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
        <Legend />
      </div>
    </div>
  );
}

/**
 * Scrolls `box` (only it, never the page) so the element matching `selector` is in view,
 * centred, when it is not already.
 */
export function reveal(box: HTMLElement | null, selector: string): void {
  const el = box?.querySelector<HTMLElement>(selector);
  if (!box || !el) return;
  const a = box.getBoundingClientRect();
  const b = el.getBoundingClientRect();
  if (b.left < a.left || b.right > a.right)
    box.scrollLeft += b.left - a.left - (a.width - b.width) / 2;
  if (b.top < a.top || b.bottom > a.bottom)
    box.scrollTop += b.top - a.top - (a.height - b.height) / 2;
}

function ZoomButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Button
      variant="ghost"
      size="icon-xs"
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
      className="h-[26px] w-7 text-muted-foreground [&_svg:not([class*='size-'])]:size-3.5"
    >
      {children}
    </Button>
  );
}

/** The arrows, as one picture. */
function Lines({ paths, width, height }: { paths: MapPath[]; width: number; height: number }) {
  const marker = (id: string, fill: string) => (
    <marker
      id={id}
      viewBox="0 0 10 10"
      refX="8"
      refY="5"
      markerWidth="7"
      markerHeight="7"
      orient="auto-start-reverse"
    >
      <path d="M0 0 10 5 0 10z" className={fill} />
    </marker>
  );
  return (
    <svg
      aria-hidden
      width={width}
      height={height}
      className="pointer-events-none absolute inset-0 overflow-visible"
    >
      <defs>
        {marker("logic-next", "fill-input/50")}
        {marker("logic-jump", "fill-tool")}
        {marker("logic-back", "fill-destructive")}
      </defs>
      {paths.map((p) => (
        <path
          key={p.id}
          d={p.d}
          fill="none"
          strokeWidth={p.tone === "next" ? 1.6 : p.tone === "jump" ? 1.8 : 1.6}
          strokeDasharray={p.tone === "back" ? "5 4" : undefined}
          markerEnd={`url(#logic-${p.tone})`}
          className={cn(
            p.tone === "next" && "stroke-input/50",
            p.tone === "jump" && "stroke-tool",
            p.tone === "back" && "stroke-destructive",
          )}
        />
      ))}
    </svg>
  );
}

function Legend() {
  const item = (line: string, text: string) => (
    <span className="inline-flex items-center gap-1.5">
      <i aria-hidden className={cn("w-[18px]", line)} />
      {text}
    </span>
  );
  return (
    <div className="pointer-events-none absolute bottom-4 left-4 flex gap-3.5 rounded-lg border border-border bg-card px-2.5 py-1.5 text-[0.71875rem] text-muted-foreground max-sm:hidden">
      {item("h-0.5 bg-input/50", "Next")}
      {item("h-0.5 bg-tool", "Jump")}
      {item("border-t-2 border-dashed border-destructive", "Backwards, ignored")}
    </div>
  );
}
