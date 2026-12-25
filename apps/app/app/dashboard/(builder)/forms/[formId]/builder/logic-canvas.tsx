"use client";

import { Button } from "@papertwig/ui/components/button";
import { MinusIcon, PlusIcon, RotateCcwIcon } from "lucide-react";
import type * as React from "react";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

// A surface to move and zoom, for the Logic tab's map (owner, 2026-12-25: "like a canvas").
// Drag or scroll moves it; pinching, or Ctrl or ⌘ with the wheel, zooms where the pointer
// is; the buttons zoom and go back to the start. A press that moves is a drag, not a click.

type View = { x: number; y: number; z: number };
type Size = { width: number; height: number };
type Point = { x: number; y: number };

const ZOOM = { min: 0.25, max: 2, step: 0.25 };
/** This much of the map always stays in sight. */
const KEEP = 80;
const between = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

const sizeOf = (el: HTMLElement | null): Size => ({
  width: el?.clientWidth ?? 0,
  height: el?.clientHeight ?? 0,
});

/** Zooms to `z` so that the spot under `at` stays there. */
function zoomAt(v: View, z: number, at: Point): View {
  const to = between(z, ZOOM.min, ZOOM.max);
  return { x: at.x - ((at.x - v.x) * to) / v.z, y: at.y - ((at.y - v.y) * to) / v.z, z: to };
}

function inSight(v: View, map: Size, box: Size): View {
  return {
    x: between(v.x, KEEP - map.width * v.z, box.width - KEEP),
    y: between(v.y, KEEP - map.height * v.z, box.height - KEEP),
    z: v.z,
  };
}

/** The top of the map, as wide as fits, but never so small that cards cannot be read. */
function startOf(map: Size, box: Size): View {
  const z = between(box.width / map.width, 0.75, 1);
  return { x: Math.max(0, (box.width - map.width * z) / 2), y: 0, z };
}

export function LogicCanvas({
  width,
  height,
  children,
}: Size & {
  children: React.ReactNode;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ x: 0, y: 0, z: 1 });
  const move = useCallback(
    (fn: (v: View) => View) =>
      setView((v) => inSight(fn(v), { width, height }, sizeOf(box.current))),
    [width, height],
  );
  const reset = () => setView(startOf({ width, height }, sizeOf(box.current)));

  /** Moves the map just enough to show a card. */
  const show = (el: Element | null | undefined) => {
    const a = box.current?.getBoundingClientRect();
    const b = el?.getBoundingClientRect();
    if (!a || !b) return;
    const by = (from: number, to: number, start: number, end: number) =>
      from < start ? start - from + 24 : to > end ? end - to - 24 : 0;
    const x = by(b.left, b.right, a.left, a.right);
    const y = by(b.top, b.bottom, a.top, a.bottom);
    if (x || y) move((v) => ({ ...v, x: v.x + x, y: v.y + y }));
  };

  // First view: the start, then down to the question picked in Build when it is further on.
  const shown = useRef(false);
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the map opens
  useLayoutEffect(reset, []);
  useEffect(() => {
    if (shown.current) return;
    shown.current = true;
    show(box.current?.querySelector("[aria-pressed=true]"));
  });

  useWheel(box, move);
  const drag = useDrag(move);

  const step = (by: number) => {
    const s = sizeOf(box.current);
    move((v) => zoomAt(v, v.z + by, { x: s.width / 2, y: s.height / 2 }));
  };
  return (
    <div className="relative h-full">
      {/* biome-ignore lint/a11y/noStaticElementInteractions: dragging is extra; the cards are buttons, and focusing one brings it into view */}
      <div
        ref={box}
        {...drag}
        onFocus={(e) => e.target.matches(":focus-visible") && show(e.target)}
        className="absolute inset-0 cursor-grab touch-none overflow-clip select-none active:cursor-grabbing"
      >
        <div
          className="absolute top-0 left-0 origin-top-left"
          style={{
            width,
            height,
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.z})`,
          }}
        >
          {children}
        </div>
      </div>
      <div className="absolute right-4 bottom-4 flex items-center rounded-sm border border-border bg-card p-0.5">
        <CanvasButton
          label="Zoom out"
          disabled={view.z <= ZOOM.min}
          onClick={() => step(-ZOOM.step)}
        >
          <MinusIcon aria-hidden />
        </CanvasButton>
        <output aria-label="Zoom" className="w-11 text-center text-[0.8125rem] tabular-nums">
          {Math.round(view.z * 100)}%
        </output>
        <CanvasButton label="Zoom in" disabled={view.z >= ZOOM.max} onClick={() => step(ZOOM.step)}>
          <PlusIcon aria-hidden />
        </CanvasButton>
        <CanvasButton label="Reset view" onClick={reset}>
          <RotateCcwIcon aria-hidden />
        </CanvasButton>
      </div>
    </div>
  );
}

function CanvasButton({
  label,
  ...props
}: Pick<React.ComponentProps<typeof Button>, "children" | "disabled" | "onClick"> & {
  label: string;
}) {
  return (
    <Button
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      title={label}
      className="pointer-coarse:size-11"
      {...props}
    />
  );
}

type Move = (fn: (v: View) => View) => void;

/** The wheel and a trackpad: two fingers move, a pinch (which comes with Ctrl) zooms. */
function useWheel(box: React.RefObject<HTMLDivElement | null>, move: Move) {
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const at = (e: { clientX: number; clientY: number }) => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const onWheel = (e: WheelEvent) => {
      // Or the browser zooms the page, or goes back a page.
      e.preventDefault();
      const line = e.deltaMode === 1 ? 16 : 1;
      if (e.ctrlKey || e.metaKey) {
        const by = Math.exp(-between(e.deltaY * line, -25, 25) * 0.01);
        const p = at(e);
        move((v) => zoomAt(v, v.z * by, p));
      } else {
        // Shift with a mouse wheel moves sideways.
        const [dx, dy] = e.shiftKey && !e.deltaX ? [e.deltaY, 0] : [e.deltaX, e.deltaY];
        move((v) => ({ ...v, x: v.x - dx * line, y: v.y - dy * line }));
      }
    };
    // React's own wheel listener cannot stop the page.
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [box, move]);
}

/** One pointer drags; two pinch. */
function useDrag(move: Move) {
  const down = useRef(new Map<number, Point>());
  const dragged = useRef(false);
  const start = useRef<Point>({ x: 0, y: 0 });
  const end = (e: React.PointerEvent) => {
    down.current.delete(e.pointerId);
  };
  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (e.button !== 0) return;
      if (down.current.size === 0) {
        dragged.current = false;
        start.current = { x: e.clientX, y: e.clientY };
      }
      down.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => {
      const was = down.current.get(e.pointerId);
      if (!was) return;
      const now = { x: e.clientX, y: e.clientY };
      const far = Math.hypot(now.x - start.current.x, now.y - start.current.y) > 4;
      if (!dragged.current && !far && down.current.size < 2) return;
      dragged.current = true;
      if (!e.currentTarget.hasPointerCapture(e.pointerId))
        e.currentTarget.setPointerCapture(e.pointerId);
      down.current.set(e.pointerId, now);
      const other = [...down.current].find(([id]) => id !== e.pointerId)?.[1];
      if (!other) return move((v) => ({ ...v, x: v.x + now.x - was.x, y: v.y + now.y - was.y }));
      const r = e.currentTarget.getBoundingClientRect();
      const middle = (p: Point) => ({
        x: (p.x + other.x) / 2 - r.left,
        y: (p.y + other.y) / 2 - r.top,
      });
      const [a, b] = [middle(was), middle(now)];
      const by =
        Math.hypot(now.x - other.x, now.y - other.y) /
        Math.max(1, Math.hypot(was.x - other.x, was.y - other.y));
      move((v) => zoomAt({ ...v, x: v.x + b.x - a.x, y: v.y + b.y - a.y }, v.z * by, b));
    },
    onPointerUp: end,
    onPointerCancel: end,
    // The press ended a drag: it does not pick the card it began on.
    onClickCapture: (e: React.MouseEvent) => {
      if (!dragged.current) return;
      dragged.current = false;
      e.stopPropagation();
      e.preventDefault();
    },
  };
}
