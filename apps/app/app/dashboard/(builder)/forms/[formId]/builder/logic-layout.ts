import type { GraphEdge, LogicGraph } from "@papertwig/core/form-graph";

// Where the Logic map draws everything (owner's Logic mockups): questions in one column,
// endings in a row under them, the next step straight down the middle, jumps as curves on
// the right, and jumps that go backwards (ignored) as dashed curves on the left. Curves
// whose spans overlap get different widths, so they and their labels stay apart.

export const NODE = { w: 280, h: 46, step: 82 } as const;
export const END = { w: 200, gap: 40 } as const;
const MARGIN = 32;
const LABEL_H = 22;

type Pt = { x: number; y: number };
export type MapBox = { id: string; x: number; y: number; w: number; h: number };
export type MapLabel = { text: string; x: number; y: number; w: number };
export type MapPath = { id: string; d: string; tone: "next" | "jump" | "back"; label?: MapLabel };
export type MapLayout = { width: number; height: number; nodes: MapBox[]; paths: MapPath[] };

/** A label's width at 11.5px semibold, near enough to size its pill. */
export const labelWidth = (text: string) => Math.ceil(text.length * 6.6) + 18;

type Arc = { e: GraphEdge; lo: number; hi: number; level: number };

/** Gives each arc the lowest level that no overlapping, already placed arc has. */
function assignLevels(arcs: Arc[]): void {
  const placed: Arc[] = [];
  const sorted = [...arcs].sort((a, b) => a.hi - a.lo - (b.hi - b.lo) || a.lo - b.lo);
  for (const arc of sorted) {
    const used = new Set(
      placed.filter((p) => p.lo <= arc.hi && arc.lo <= p.hi).map((p) => p.level),
    );
    while (used.has(arc.level)) arc.level++;
    placed.push(arc);
  }
}

/**
 * How far out each arc goes: its level's base, but far enough that the label halfway along
 * clears the cards (the middle of these curves is 3/4 of the way out), and always further
 * out than the level inside it.
 */
function offsets(
  arcs: Arc[],
  base: number,
  step: number,
  widthOf: (e: GraphEdge) => number,
): Map<string, number> {
  const need = new Map<number, number>();
  for (const a of arcs) {
    const w = widthOf(a.e);
    need.set(a.level, Math.max(need.get(a.level) ?? 0, w ? (10 + w / 2) / 0.75 : 0));
  }
  const off: number[] = [];
  const top = Math.max(-1, ...arcs.map((a) => a.level));
  for (let l = 0; l <= top; l++)
    off[l] = Math.max(base + step * l, need.get(l) ?? 0, l > 0 ? (off[l - 1] ?? 0) + step : 0);
  return new Map(arcs.map((a) => [a.e.id, off[a.level] ?? base]));
}

/** The point halfway along a cubic curve, or a line. */
function middle(pts: Pt[]): Pt {
  const [a, b, c, d] = pts as [Pt, Pt, Pt?, Pt?];
  if (!c || !d) return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  return { x: (a.x + 3 * b.x + 3 * c.x + d.x) / 8, y: (a.y + 3 * b.y + 3 * c.y + d.y) / 8 };
}

/** Points along a curve, to find how far it reaches. */
function samples(pts: Pt[]): Pt[] {
  const [a, b, c, d] = pts as [Pt, Pt, Pt?, Pt?];
  if (!c || !d) return pts;
  const out: Pt[] = [];
  for (let t = 0; t <= 1.0001; t += 0.05) {
    const u = 1 - t;
    out.push({
      x: u * u * u * a.x + 3 * u * u * t * b.x + 3 * u * t * t * c.x + t * t * t * d.x,
      y: u * u * u * a.y + 3 * u * u * t * b.y + 3 * u * t * t * c.y + t * t * t * d.y,
    });
  }
  return out;
}

export function layoutMap(graph: LogicGraph, labelOf: (e: GraphEdge) => string): MapLayout {
  const questions = graph.nodes.filter((n) => n.kind === "question");
  const finish = graph.nodes.filter((n) => n.kind !== "question");
  const last = questions.length - 1;
  const box = new Map<string, MapBox>();
  questions.forEach((n, i) => {
    box.set(n.id, { id: n.id, x: -NODE.w / 2, y: i * NODE.step, w: NODE.w, h: NODE.h });
  });
  const rowY = questions.length ? last * NODE.step + 100 : 0;
  const rowW = finish.length * END.w + Math.max(0, finish.length - 1) * END.gap;
  finish.forEach((n, j) => {
    const x = -rowW / 2 + j * (END.w + END.gap);
    box.set(n.id, { id: n.id, x, y: rowY, w: END.w, h: NODE.h });
  });
  const qIndex = new Map(questions.map((n, i) => [n.id, i]));
  const fIndex = new Map(finish.map((n, j) => [n.id, j]));
  const rowRight = rowW / 2;

  const right: Arc[] = [];
  const left: Arc[] = [];
  for (const e of graph.edges) {
    if (e.kind !== "jump") continue;
    const from = qIndex.get(e.from) ?? 0;
    const to = qIndex.get(e.to);
    if (e.ignored) left.push({ e, lo: to ?? from, hi: from, level: 0 });
    else if (to !== undefined) right.push({ e, lo: from, hi: to, level: 0 });
    else if (from !== last) right.push({ e, lo: from, hi: last + 1, level: 0 });
  }
  assignLevels(right);
  assignLevels(left);
  const level = new Map([...right, ...left].map((a) => [a.e.id, a.level]));
  const widthOf = (e: GraphEdge) => {
    const t = labelOf(e);
    return t ? labelWidth(t) : 0;
  };
  const outRight = offsets(right, 60, 75, widthOf);
  const outLeft = offsets(left, 90, 60, widthOf);

  const drawn: { e: GraphEdge; pts: Pt[]; tone: MapPath["tone"]; text: string }[] = [];
  const fromBottom = new Map<string, number>();
  for (const e of graph.edges) {
    const a = box.get(e.from);
    const b = box.get(e.to);
    if (!a || !b) continue;
    const ay = a.y + a.h / 2;
    const by = b.y + b.h / 2;
    const text = labelOf(e);
    const toEnding = fIndex.has(e.to);
    let pts: Pt[];
    let tone: MapPath["tone"] = "jump";
    if (e.kind === "next") {
      tone = "next";
      pts = toEnding
        ? [
            { x: 0, y: a.y + a.h },
            { x: 0, y: a.y + a.h + 40 },
            { x: b.x + b.w / 2, y: b.y - 30 },
            { x: b.x + b.w / 2, y: b.y },
          ]
        : [
            { x: 0, y: a.y + a.h },
            { x: 0, y: b.y },
          ];
    } else if (e.ignored) {
      tone = "back";
      const off = outLeft.get(e.id) ?? 90;
      const self = e.from === e.to;
      const y0 = self ? ay - 12 : ay;
      const y1 = self ? by + 12 : by;
      pts = [
        { x: a.x, y: y0 },
        { x: a.x - off, y: y0 },
        { x: b.x - off, y: y1 },
        { x: b.x - 4, y: y1 },
      ];
    } else if (toEnding && qIndex.get(e.from) === last) {
      // From the last question: out of its bottom, beside the next step.
      const k = fromBottom.get(e.from) ?? 0;
      fromBottom.set(e.from, k + 1);
      const sx = Math.min(70 + 36 * k, NODE.w / 2 - 12);
      const ex = b.x + b.w / 2 + 20 * (k + 1);
      pts = [
        { x: sx, y: a.y + a.h },
        { x: sx, y: a.y + a.h + 24 },
        { x: ex, y: b.y - 22 },
        { x: ex, y: b.y },
      ];
    } else {
      const off = outRight.get(e.id) ?? 60;
      const x0 = a.x + a.w;
      if (!toEnding) {
        pts = [
          { x: x0, y: ay },
          { x: x0 + off, y: ay },
          { x: x0 + off, y: by },
          { x: b.x + b.w + 4, y: by },
        ];
      } else {
        // Into the right side of the rightmost ending, else down into an ending's top.
        const cx = Math.max(x0 + off, rowRight + 60 + 75 * (level.get(e.id) ?? 0));
        const rightmost = fIndex.get(e.to) === finish.length - 1;
        pts = rightmost
          ? [
              { x: x0, y: ay },
              { x: cx, y: ay },
              { x: cx, y: by },
              { x: b.x + b.w + 4, y: by },
            ]
          : [
              { x: x0, y: ay },
              { x: cx, y: ay },
              { x: b.x + b.w / 2 + 30, y: b.y - 90 },
              { x: b.x + b.w / 2 + 30, y: b.y },
            ];
      }
    }
    drawn.push({ e, pts, tone, text });
  }

  // Labels sit halfway along their curve; a label on a straight next step sits beside it.
  const labels = new Map<string, MapLabel>();
  for (const { e, pts, text } of drawn) {
    if (!text) continue;
    const m = middle(pts);
    const w = labelWidth(text);
    const beside = pts.length === 2;
    labels.set(e.id, { text, w, x: beside ? m.x + 8 + w / 2 : m.x, y: m.y });
  }

  // Fit everything in view, with a margin.
  const xs: number[] = [];
  const ys: number[] = [];
  for (const b of box.values()) {
    xs.push(b.x, b.x + b.w);
    ys.push(b.y, b.y + b.h);
  }
  for (const { pts } of drawn) {
    for (const p of samples(pts)) {
      xs.push(p.x);
      ys.push(p.y);
    }
  }
  for (const l of labels.values()) {
    xs.push(l.x - l.w / 2, l.x + l.w / 2);
    ys.push(l.y - LABEL_H / 2, l.y + LABEL_H / 2);
  }
  const minX = Math.min(...xs) - MARGIN;
  const minY = Math.min(...ys) - MARGIN;
  const width = Math.ceil(Math.max(...xs) - minX + MARGIN);
  const height = Math.ceil(Math.max(...ys) - minY + MARGIN);
  const n = (v: number) => Math.round(v * 10) / 10;
  const at = (p: Pt) => `${n(p.x - minX)},${n(p.y - minY)}`;

  return {
    width,
    height,
    nodes: graph.nodes.flatMap((g) => {
      const b = box.get(g.id);
      return b ? [{ ...b, x: b.x - minX, y: b.y - minY }] : [];
    }),
    paths: drawn.map(({ e, pts, tone }) => {
      const [p0, ...rest] = pts as [Pt, ...Pt[]];
      const d =
        rest.length === 1
          ? `M${at(p0)} L${at(rest[0] as Pt)}`
          : `M${at(p0)} C${rest.map(at).join(" ")}`;
      const l = labels.get(e.id);
      return {
        id: e.id,
        d,
        tone,
        ...(l ? { label: { ...l, x: n(l.x - minX), y: n(l.y - minY) } } : {}),
      };
    }),
  };
}
