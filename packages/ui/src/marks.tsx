import { cn } from "cn";
import type * as React from "react";
import { WORDMARK_GLYPHS, WORDMARK_LEAF, WORDMARK_VIEWBOX } from "./wordmark.ts";

// Papertwig logo (wordmark and Sprout) and the three plant marks, one per tool (owner's
// designs, docs/design/). Plant marks are line drawings for the top bar, tool tiles, empty
// states and tool placeholders. Their colours are fixed artwork colours (theme.css).

export type PlantName = "pitcher" | "acorn" | "dandelion";
export type ToolName = "forms" | "feedback" | "testimonials";

export const plantOfTool: Record<ToolName, PlantName> = {
  forms: "pitcher",
  feedback: "acorn",
  testimonials: "dandelion",
};

type Labelled = { title?: string; className?: string };

// The SVG itself is always hidden. With a title, the wrapper is an image named by it;
// without one, the whole mark is decorative.
function Frame({
  title,
  className,
  style,
  children,
}: Labelled & { style?: React.CSSProperties; children: React.ReactNode }) {
  const frame = cn("inline-flex shrink-0 items-center justify-center", className);
  if (title) {
    return (
      <span role="img" aria-label={title} className={frame} style={style}>
        {children}
      </span>
    );
  }
  return (
    <span aria-hidden="true" className={frame} style={style}>
      {children}
    </span>
  );
}

// Drawn on a 24px grid. `w` scales every line: 1 for small marks, less for large drawings.
type Shapes = (props: { w: number }) => React.JSX.Element;

const PitcherShapes: Shapes = ({ w }) => (
  <>
    <g stroke="var(--plant-leaf)">
      <path d="M5.6 9.4 C5.6 11.2 7 12.2 6.6 14 C5.2 16 5.1 18.6 6.6 20 C8.2 21.4 11.8 21.4 13.6 19.6 C15 18.2 14.8 15.8 13.8 14.2 C12.9 12.6 14.2 11 14.4 9.4" />
      <path d="M4 5.1 C5.8 3.3 9.6 3.2 11.4 4.9 C9.3 6.2 6 6.3 4 5.1 Z" />
      <path d="M11.4 4.9 C12.4 5.2 12.9 6.1 12.9 7.2" />
      <path d="M13.6 7.4 C13.8 5.4 15 3.8 16.2 4.1 C17.2 4.4 17 5.6 16.1 5.6" />
      <path d="M14.2 19.4 C15.6 17.8 16.4 16.2 16.8 14.4" />
      <path d="M16.6 16.6 C16.4 14.2 17.8 12.6 20.2 12.4 C20.4 14.8 19 16.4 16.6 16.6 Z" />
    </g>
    <g stroke="var(--plant-clay)">
      <ellipse cx="10" cy="9.2" rx="4.4" ry="1.9" />
      <path d="M7.6 9.6 C8.6 8.6 10.6 8.3 12.2 8.8" strokeWidth={1.2 * w} />
      <path d="M7.8 15.4 C7.4 16.8 7.6 18 8.3 18.8" />
    </g>
  </>
);

const AcornShapes: Shapes = ({ w }) => (
  <>
    <g stroke="var(--plant-acorn)">
      <path d="M11.6 6.6 C11.6 5.2 11.1 4.1 10.3 3.3" />
      <path d="M5.2 11.2 C5.2 8.4 8.2 6.6 12 6.6 C15.8 6.6 18.8 8.4 18.8 11.2 C18.8 11.9 18.3 12.2 17.6 12.2 L6.4 12.2 C5.7 12.2 5.2 11.9 5.2 11.2 Z" />
      <path d="M6.6 12.2 C6.6 16.2 8.6 19 11 20.2 Q12 20.9 13 20.2 C15.4 19 17.4 16.2 17.4 12.2" />
    </g>
    <g stroke="var(--plant-acorn-light)">
      <path d="M12 5.4 C12.6 3.9 14 3.1 15.8 3.3 C15.3 4.9 13.9 5.6 12 5.4 Z" />
      <path
        d="M8 8.6 L10.8 12 M12 7.2 L15.6 12 M16 8.6 L13.2 12 M12 7.2 L8.4 12"
        strokeWidth={1.1 * w}
      />
      <path d="M9 14 C9 15.6 9.4 16.8 10.2 17.7" />
    </g>
  </>
);

// Eight forked seed spokes around a small centre; none points where the stem leaves.
const seedSpokes = [-90, -45, 0, 40, 78, 145, 180, -135]
  .map((deg) => {
    const p = (r: number, a: number) =>
      `${(11.2 + r * Math.cos(a)).toFixed(2)} ${(8.4 + r * Math.sin(a)).toFixed(2)}`;
    const a = (deg * Math.PI) / 180;
    const fork = (40 * Math.PI) / 180;
    const tip = p(6, a);
    return `M${p(1.5, a)} L${tip} M${tip} l${(1.3 * Math.cos(a - fork)).toFixed(2)} ${(1.3 * Math.sin(a - fork)).toFixed(2)} M${tip} l${(1.3 * Math.cos(a + fork)).toFixed(2)} ${(1.3 * Math.sin(a + fork)).toFixed(2)}`;
  })
  .join(" ");

const DandelionShapes: Shapes = ({ w }) => (
  <>
    <g stroke="var(--plant-dandelion)">
      <circle cx="11.2" cy="8.4" r="1.5" />
      <path d={seedSpokes} strokeWidth={1.3 * w} />
    </g>
    <g stroke="var(--plant-leaf)">
      <path d="M10.4 9.8 C9.4 13.2 9 17.2 9.6 21" />
      <path d="M9.8 20.6 L11.2 17.6 L12.2 18.5 L13.2 16.6 L14.3 17.4 L15.4 15.6 L17.8 15.2 L16.9 17.4 L15.6 17.5 L15.1 18.9 L13.5 18.9 L12.7 20 Z" />
    </g>
  </>
);

const shapes: Record<PlantName, Shapes> = {
  pitcher: PitcherShapes,
  acorn: AcornShapes,
  dandelion: DandelionShapes,
};

// Each tool's pale tint, for the round badge behind the mark.
const badgeFill: Record<PlantName, string> = {
  pitcher: "bg-blue-100",
  acorn: "bg-yellow-100",
  dandelion: "bg-pink-100",
};

export function PlantMark({
  plant,
  size = 24,
  badge = false,
  title,
  className,
}: Labelled & { plant: PlantName; size?: number; badge?: boolean }) {
  const Shapes = shapes[plant];
  const inner = badge ? Math.round(size * 0.7) : size;
  // Lines scale with the mark up to 48px (about 3px wide there), then stay about 3px, so
  // large drawings (empty states, placeholders) keep a fine line.
  const w = Math.min(1, 48 / inner);
  return (
    <Frame
      title={title}
      className={cn(
        badge && "rounded-full border-2 border-foreground",
        badge && badgeFill[plant],
        className,
      )}
      style={{ width: size, height: size }}
    >
      <svg
        width={inner}
        height={inner}
        viewBox="0 0 24 24"
        fill="none"
        strokeWidth={1.6 * w}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <Shapes w={w} />
      </svg>
    </Frame>
  );
}

// Sprout: the i from the wordmark with two leaves, on an ink tile (owner's design,
// docs/design/brand/icon-sprout.svg). App icon, collapsed sidebar, favicon.
export function LogoMark({ size = 32, title, className }: Labelled & { size?: number }) {
  return (
    <Frame title={title} className={className} style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
        <rect width="64" height="64" rx="14" className="fill-foreground" />
        <g className="fill-background">
          <rect x="26" y="30" width="11" height="24" rx="2" />
          <path d="M33.50,31.26 Q49.24,22.93 46.50,8.74 Q32.84,13.47 33.50,31.26 Z" />
          <path d="M28.23,30.70 Q27.04,19.12 17.77,17.30 Q17.29,26.74 28.23,30.70 Z" />
        </g>
      </svg>
    </Frame>
  );
}

// The lowercase wordmark, in ink (or the current text colour with tone="current", for
// the cream version on ink). `size` is its height. Wrap it in a link labelled
// "Papertwig home", or pass a title when it stands alone.
export function Logo({
  size = 28,
  title,
  tone = "ink",
  className,
}: Labelled & { size?: number; tone?: "ink" | "current" }) {
  return (
    <Frame title={title} className={className} style={{ height: size }}>
      <svg
        height={size}
        viewBox={WORDMARK_VIEWBOX}
        aria-hidden="true"
        className={cn("block w-auto", tone === "ink" ? "fill-foreground" : "fill-current")}
      >
        {WORDMARK_GLYPHS.map((glyph) => (
          <path key={glyph.x} d={glyph.d} transform={`translate(${glyph.x} 0) scale(0.12 -0.12)`} />
        ))}
        <path d={WORDMARK_LEAF} />
      </svg>
    </Frame>
  );
}

// Eight round petals about a centre: a flower that reads as a settings cog.
const cogPetals = `M${Array.from({ length: 8 }, (_, i) => {
  const a = ((i * 45 - 67.5) * Math.PI) / 180;
  return `${(12 + 7 * Math.cos(a)).toFixed(2)} ${(12 + 7 * Math.sin(a)).toFixed(2)}`;
}).join(
  " A2.8 2.8 0 0 1 ",
)} A2.8 2.8 0 0 1 ${(12 + 7 * Math.cos((-67.5 * Math.PI) / 180)).toFixed(2)} ${(12 + 7 * Math.sin((-67.5 * Math.PI) / 180)).toFixed(2)} Z`;

/** Settings' mark, drawn like the plants, for beside them in a row. Always decorative. */
export function SettingsMark({ size = 24, className }: { size?: number; className?: string }) {
  return (
    <Frame className={className} style={{ width: size, height: size }}>
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        strokeWidth={1.6}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d={cogPetals} stroke="var(--plant-clay)" />
        <circle cx="12" cy="12" r="2.8" stroke="var(--plant-leaf)" />
      </svg>
    </Frame>
  );
}
