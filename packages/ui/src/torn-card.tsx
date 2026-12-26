import { cn } from "cn";
import { Fragment, useId } from "react";

// The torn card of the signed-out pages and the 404 (owner's pick, Phase 10): a word pressed
// into the sheet behind, and the white card torn across it. Styles: torn-card.css.

function noise(seed: number, wave: number, length: number) {
  let a = seed;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (((t ^ (t >>> 14)) >>> 0) / 4294967296) * 2 - 1;
  };
  const knots = Array.from({ length: Math.ceil(length / wave) + 2 }, next);
  return (x: number) => {
    const i = Math.floor(x / wave);
    const f = x / wave - i;
    const s = f * f * (3 - 2 * f);
    return (knots[i] ?? 0) * (1 - s) + (knots[i + 1] ?? 0) * s;
  };
}

/**
 * The two edges of one tear: the card's face, and the bare fibres that stick out past it.
 * Bumps of several sizes added up, from fixed seeds, so every visit draws the same edge.
 */
function tear(length: number, seed: number) {
  const wave = (size: number, i: number) => noise(seed * 31 + i, size, length);
  const slow = wave(190, 1);
  const mid = wave(64, 2);
  const small = wave(21, 3);
  const fine = wave(7, 4);
  const hair = wave(2.4, 5);
  const wide = wave(46, 6);
  const ragged = wave(5, 7);
  const face: string[] = [];
  const lip: string[] = [];
  for (let i = 0; i <= length / 2; i++) {
    const x = i * 2;
    const y = 20 + slow(x) * 7 + mid(x) * 4 + small(x) * 2 + fine(x) * 0.8 + hair(x) * 0.35;
    const out = 2.2 + (wide(x) + 1) ** 2 * 1.9 + ragged(x) * 0.9 + hair(x + 1) * 0.5;
    face.push(`${x.toFixed(1)} ${y.toFixed(1)}`);
    lip.push(`${x.toFixed(1)} ${(y - Math.max(out, 0.8)).toFixed(1)}`);
  }
  const path = (points: string[]) => `M${points.join("L")}V60H0Z`;
  return { face: path(face), lip: path(lip) };
}

const WIDTH = 620;
const TEAR = tear(WIDTH, 7);
/** For a sheet as wide as the window: scaled up, the short edge would be cut off. */
const WIDE = 2560;
let wideTear: ReturnType<typeof tear> | undefined;

/** The torn top edge of a sheet, 60px tall. */
export function TornEdge({ className, wide = false }: { className?: string; wide?: boolean }) {
  if (wide) wideTear ??= tear(WIDE, 7);
  const edge = (wide && wideTear) || TEAR;
  return (
    <svg
      className={className}
      viewBox={`0 0 ${wide ? WIDE : WIDTH} 60`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <path d={edge.lip} className="torn-shade" />
      <path d={edge.lip} className="torn-lip" />
      <path d={edge.face} className="torn-crease" />
      <path d={edge.face} className="torn-face" />
    </svg>
  );
}

/** The band across the card's top. `after` takes the word's place once `turned`. */
export function TornBand({
  word,
  after,
  turned = false,
}: {
  word: string;
  after?: string;
  turned?: boolean;
}) {
  const press = useId();
  const style = { filter: `url(#${press})` };
  return (
    <div aria-hidden data-turned={turned ? "" : undefined} className="torn-band">
      <svg width="0" height="0" className="absolute" aria-hidden="true">
        <filter id={press} x="-5%" y="-5%" width="110%" height="110%">
          <feOffset in="SourceAlpha" dy="3" />
          <feGaussianBlur stdDeviation="2" result="soft" />
          <feComposite in="SourceAlpha" in2="soft" operator="out" result="inner" />
          <feFlood floodColor="var(--torn-press)" floodOpacity="0.75" />
          <feComposite in2="inner" operator="in" result="shade" />
          <feOffset in="SourceAlpha" dy="1.2" result="low" />
          <feFlood floodColor="var(--torn-glint)" />
          <feComposite in2="low" operator="in" result="glint" />
          <feMerge>
            <feMergeNode in="glint" />
            <feMergeNode in="SourceGraphic" />
            <feMergeNode in="shade" />
          </feMerge>
        </filter>
      </svg>
      <span className={cn("torn-word", turned && "is-away")} style={style}>
        {word}
      </span>
      {after ? (
        <span className={cn("torn-word", !turned && "is-away")} style={style}>
          {after}
        </span>
      ) : null}
      <TornEdge className="torn-tear" />
    </div>
  );
}

const SIDES = ["left", "right"];
const CORNERS = ["top left", "top right", "bottom left", "bottom right"];

// Thin lines that frame the card and run on to the edges of the window: a small cross where
// they meet, ruler ticks, and two dashed lines further out on each side (owner's picks, Phase
// 10). A short ink dash runs out along them once when the page opens, and again when the card
// before them sends a link. Drawn from the box this sits in, so they follow the card, which
// must come after this in the same box.
export function GuideLines() {
  return (
    <div aria-hidden className="auth-lines pointer-events-none absolute inset-0 -z-10">
      <span className="line-x top" />
      <span className="line-x bottom" />
      {SIDES.map((side) => (
        <Fragment key={side}>
          <span className={`line-y ${side}`} />
          <span className={`line-y outer ${side}`} />
          <span className={`line-y outer far ${side}`} />
        </Fragment>
      ))}
      {CORNERS.map((corner) => (
        <Fragment key={corner}>
          <span className={`ticks ${corner}`} />
          <span className={`cross ${corner}`} />
          <span className={`dash ${corner}`} />
        </Fragment>
      ))}
    </div>
  );
}
