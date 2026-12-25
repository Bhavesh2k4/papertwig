import type { FormDefinition } from "@papertwig/core";
import { END, endKey, type Line, type Reach } from "@papertwig/core/form-reach";

// Where the Logic tab's map puts each card and line (owner's pick, 2026-12-25). Questions
// everyone gets run down the left, like a main road; ones only some people get stand to the
// side. A line is drawn straight down where nothing is in its way, between the two columns
// where something is, and along the outside to an ending.

export const CARD = 264;
const BETWEEN = 176;
const EDGE = 34;
const HEIGHT = 46;
const APART = 34;

export type Spot = { key: string; side: boolean; x: number; y: number; height: number };
export type Path = {
  line: Line;
  d: string;
  /** Where its label goes; `beside` puts the label to the right of the point. */
  label: { x: number; y: number; beside: boolean };
};

export function layoutMap(def: FormDefinition, lines: Line[], { seen }: Reach) {
  const at = new Map(def.questions.map((q, i) => [q.id, i]));
  const count = def.questions.length;
  const place = (id: string) => at.get(id) ?? count;
  const cards = [
    ...def.questions.map((q, i) => ({
      key: q.id,
      side:
        !seen.has(q.id) ||
        q.showIf !== undefined ||
        lines.some((l) => l.used && at.has(l.to) && place(l.from) < i && place(l.to) > i),
    })),
    ...(def.endings?.length ? def.endings.map((e) => endKey(e.id)) : [END]).map((key) => ({
      key,
      side: false,
    })),
  ];
  const order = new Map(cards.map((c, i) => [c.key, { ...c, i }]));
  /** Nothing stands between the two cards in their own column. */
  const straight = (l: Line) => {
    const a = order.get(l.from);
    const b = order.get(l.to);
    if (!a || !b || a.side !== b.side) return false;
    return !cards.slice(a.i + 1, b.i).some((c) => c.side === a.side);
  };
  const outside = (l: Line) => !at.has(l.to) && !straight(l);
  // Lines between the columns, by the card they touch: each gets a point of its own.
  const between = lines.filter((l) => !straight(l) && !outside(l));
  const into = (key: string) => between.filter((l) => l.to === key);
  const outOf = (key: string) => between.filter((l) => l.from === key);

  const spots = new Map<string, Spot>();
  let y = 16;
  cards.forEach(({ key, side }, i) => {
    const height = Math.max(HEIGHT, 22 * (into(key).length + outOf(key).length) + 6);
    if (i === count) y += 14;
    spots.set(key, { key, side, x: EDGE + (side ? CARD + BETWEEN : 0), y, height });
    const labelled = lines.some((l) => l.from === key && straight(l) && l.label);
    y += height + (i >= count ? 30 : labelled ? APART + 6 : APART - 10);
  });

  // Lines that run beside each other keep apart: each takes the first free track.
  const tracks: { from: number; to: number; track: number; lane: string }[] = [];
  const track = (a: number, b: number, lane: string) => {
    const [from, to] = [Math.min(a, b), Math.max(a, b)];
    let n = 0;
    while (tracks.some((t) => t.lane === lane && t.track === n && t.from < to && t.to > from)) n++;
    tracks.push({ from, to, track: n, lane });
    return n;
  };
  const point = (s: Spot, n: number) => {
    const all = into(s.key).length + outOf(s.key).length;
    return s.y + s.height / 2 + (n - (all - 1) / 2) * 22;
  };

  const paths = lines.flatMap((line): Path[] => {
    const a = spots.get(line.from);
    const b = spots.get(line.to);
    if (!a || !b) return [];
    const bottom = a.y + a.height;
    if (straight(line)) {
      const x = a.x + 32;
      const next = (order.get(line.from)?.i ?? 0) + 1 === order.get(line.to)?.i;
      const label = { x, y: (bottom + (next ? b.y : bottom + APART + 6)) / 2, beside: true };
      return [{ line, d: `M${x} ${bottom}V${b.y - 2}`, label }];
    }
    if (outside(line)) {
      const [y1, y2] = [a.y + a.height / 2, b.y + b.height / 2];
      const n = track(y1, y2, a.side ? "right" : "left");
      if (a.side) {
        const x = a.x + CARD + 14 + n * 9;
        const d = bend(a.x + CARD, y1, x, y2, b.x + CARD + 2);
        return [{ line, d, label: { x, y: bottom + 14, beside: false } }];
      }
      const d = bend(a.x, y1, EDGE - 12 - n * 8, y2, b.x - 2);
      return [{ line, d, label: { x: b.x - 8, y: b.y - 13, beside: true } }];
    }
    // Lines in come first on a card's side, lines out after them.
    const y1 = point(a, into(line.from).length + outOf(line.from).indexOf(line));
    const y2 = point(b, into(line.to).indexOf(line));
    const n = track(y1, y2, "between") % 5;
    const end = b.side ? b.x - 2 : b.x + CARD + 2;
    const x = EDGE + CARD + (b.side ? 18 + n * 10 : BETWEEN - 18 - n * 10);
    const d = bend(a.side ? a.x : a.x + CARD, y1, x, y2, end);
    return [{ line, d, label: { x: (x + end) / 2, y: y2, beside: false } }];
  });
  return {
    spots: [...spots.values()],
    paths,
    width: EDGE * 2 + CARD * 2 + BETWEEN,
    height: y + 24,
  };
}

/** Across, down and across again, with round corners. */
function bend(x1: number, y1: number, x: number, y2: number, x2: number): string {
  const r = Math.min(9, Math.abs(y2 - y1) / 2);
  const out = Math.sign(x - x1) || 1;
  const back = Math.sign(x2 - x) || 1;
  const down = Math.sign(y2 - y1) || 1;
  return (
    `M${x1} ${y1}H${x - out * r}Q${x} ${y1} ${x} ${y1 + down * r}` +
    `V${y2 - down * r}Q${x} ${y2} ${x + back * r} ${y2}H${x2}`
  );
}
