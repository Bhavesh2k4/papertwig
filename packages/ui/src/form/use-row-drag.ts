"use client";

import { type PointerEvent, useRef, useState } from "react";

type Row = { top: number; height: number };
type Drag = { from: number; to: number; by: number; rows: Row[]; gap: number };

/** The place a row lands in: the one whose middle is nearest to its own, moved `by` pixels. */
export function landsAt(rows: readonly Row[], from: number, by: number): number {
  const middle = (r: Row) => r.top + r.height / 2;
  const own = rows[from];
  if (!own) return from;
  let to = from;
  let least = Number.POSITIVE_INFINITY;
  rows.forEach((r, i) => {
    const away = Math.abs(middle(r) - (middle(own) + by));
    if (away < least) {
      least = away;
      to = i;
    }
  });
  return to;
}

/** The place row `i` has while the row at `from` is held over `to`. */
export function placeOf(i: number, from: number, to: number): number {
  if (i === from) return to;
  if (from < i && i <= to) return i - 1;
  if (to <= i && i < from) return i + 1;
  return i;
}

/**
 * Drags the rows of a list with a mouse, pen or finger. A finger drags only by the part marked
 * `data-grip`, so the rest of the row still scrolls the page. Nothing changes until it is dropped.
 */
export function useRowDrag(onDrop: (from: number, to: number) => void) {
  const list = useRef<HTMLOListElement>(null);
  const start = useRef<{ y: number; list: number } | null>(null);
  const [held, setHeld] = useState<Drag | null>(null);
  const stop = () => {
    start.current = null;
    setHeld(null);
  };
  const handlers = (i: number) => ({
    onPointerDown: (e: PointerEvent<HTMLLIElement>) => {
      const on = e.target as Element;
      if (e.button !== 0 || on.closest("button")) return;
      if (e.pointerType === "touch" && !on.closest("[data-grip]")) return;
      const box = list.current?.getBoundingClientRect();
      if (!box) return;
      const rows = Array.from(list.current?.children ?? [], (li) => {
        const r = li.getBoundingClientRect();
        return { top: r.top - box.top, height: r.height };
      });
      const [a, b] = rows;
      e.currentTarget.setPointerCapture(e.pointerId);
      start.current = { y: e.clientY, list: box.top };
      setHeld({ from: i, to: i, by: 0, rows, gap: a && b ? b.top - a.top - a.height : 0 });
    },
    onPointerMove: (e: PointerEvent<HTMLLIElement>) => {
      const at = start.current;
      const top = list.current?.getBoundingClientRect().top;
      if (!at || top === undefined) return;
      // The page may scroll under a held row.
      const by = e.clientY - at.y + at.list - top;
      setHeld((h) => h && { ...h, by, to: landsAt(h.rows, h.from, by) });
    },
    onPointerUp: () => {
      if (held && held.to !== held.from) onDrop(held.from, held.to);
      stop();
    },
    onPointerCancel: stop,
  });
  const drag = held && {
    from: held.from,
    place: (i: number) => placeOf(i, held.from, held.to),
    shift: (i: number) => {
      if (i === held.from) return held.by;
      const step = (held.rows[held.from]?.height ?? 0) + held.gap;
      return (placeOf(i, held.from, held.to) - i) * step;
    },
  };
  return { list, drag, handlers };
}
