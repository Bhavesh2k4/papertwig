import { cn } from "cn";
import type * as React from "react";
import { WORDMARK_GLYPHS, WORDMARK_LEAF, WORDMARK_VIEWBOX } from "./wordmark.ts";

// Papertwig logo (wordmark and Sprout) and the three bird marks (owner's designs,
// docs/design/). Bird marks are flat shapes for nav, tool pages and the tool switcher.
// The hand-drawn sketches (bird.tsx) are only for in-app moments such as empty states.

export type BirdMarkName = "magpie" | "owl" | "parrot";
export type ToolName = "forms" | "feedback" | "testimonials";

export const birdOfTool: Record<ToolName, BirdMarkName> = {
  forms: "magpie",
  feedback: "owl",
  testimonials: "parrot",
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

// Light parts that stick out past the ink body get an ink outline, so beaks still read
// on paper and white, not only on the coloured badge.
const outlined = { strokeWidth: 2, strokeLinejoin: "round" } as const;

function MagpieShapes() {
  return (
    <>
      <path d="M3 42 L21 27 L25 34 Z" className="fill-foreground" />
      <circle cx="27" cy="20" r="12" className="fill-foreground" />
      <ellipse cx="25" cy="27" rx="6" ry="4" className="fill-card" />
      <path d="M37 17 L46 20 L37 24 Z" {...outlined} className="fill-card stroke-foreground" />
      <circle cx="30" cy="18" r="2.6" className="fill-card" />
    </>
  );
}

function OwlShapes() {
  return (
    <>
      <path
        d="M9 7 L18 14 L30 14 L39 7 L41 28 C41 38 33 44 24 44 C15 44 7 38 7 28 Z"
        className="fill-foreground"
      />
      <circle cx="17" cy="26" r="6.5" className="fill-yellow-200" />
      <circle cx="31" cy="26" r="6.5" className="fill-yellow-200" />
      <circle cx="17" cy="26" r="2.6" className="fill-foreground" />
      <circle cx="31" cy="26" r="2.6" className="fill-foreground" />
      <path d="M21 32 L24 38 L27 32 Z" className="fill-yellow-200" />
    </>
  );
}

function ParrotShapes() {
  return (
    <>
      <path
        d="M10 40 C6 22 14 8 28 8 C38 8 44 16 42 26 C41 32 36 36 30 36 C28 40 24 42 10 40 Z"
        className="fill-foreground"
      />
      <path d="M26 9 C30 3 36 3 38 6 C34 6 32 8 31 11 Z" className="fill-foreground" />
      <path
        d="M33 17 C42 15 47 22 43 30 C42 26 38 24 33 25 Z"
        {...outlined}
        className="fill-card stroke-foreground"
      />
      <circle cx="27" cy="18" r="3.6" className="fill-background" />
      <circle cx="27.6" cy="18" r="1.6" className="fill-foreground" />
    </>
  );
}

const shapes: Record<BirdMarkName, () => React.JSX.Element> = {
  magpie: MagpieShapes,
  owl: OwlShapes,
  parrot: ParrotShapes,
};

// Each bird's own colour, for the round badge behind the mark.
const badgeFill: Record<BirdMarkName, string> = {
  magpie: "bg-blue-600",
  owl: "bg-yellow-200",
  parrot: "bg-pink-300",
};

export function BirdMark({
  bird,
  size = 24,
  badge = false,
  title,
  className,
}: Labelled & { bird: BirdMarkName; size?: number; badge?: boolean }) {
  const Shapes = shapes[bird];
  const inner = badge ? Math.round(size * 0.66) : size;
  return (
    <Frame
      title={title}
      className={cn(
        badge && "rounded-full border-2 border-foreground",
        badge && badgeFill[bird],
        className,
      )}
      style={{ width: size, height: size }}
    >
      <svg width={inner} height={inner} viewBox="0 0 48 48" aria-hidden="true">
        <Shapes />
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
