import { cn } from "cn";
import type * as React from "react";

// Headline pieces from the landing design: a heavy display face, one serif italic
// accent word, and a yellow marker. Use the accent and the marker sparingly.

const displaySize = {
  hero: "text-hero",
  display: "text-display",
  h2: "text-h2",
  h3: "text-h3",
} as const;

function Display({
  as: Tag = "h2",
  size = "display",
  className,
  ...props
}: React.ComponentProps<"h2"> & {
  as?: "h1" | "h2" | "h3" | "p";
  size?: keyof typeof displaySize;
}) {
  return (
    <Tag
      data-slot="display"
      className={cn("font-display font-extrabold text-balance", displaySize[size], className)}
      {...props}
    />
  );
}

// The serif italic voice inside a headline ("One small bill.").
function Accent({ className, ...props }: React.ComponentProps<"span">) {
  return (
    <span
      data-slot="accent"
      className={cn("font-serif font-normal italic tracking-[-0.03em]", className)}
      {...props}
    />
  );
}

// Marker behind one phrase. Tilt in degrees; 0 for the dashboard.
function Highlight({
  tilt = -1.5,
  className,
  style,
  ...props
}: React.ComponentProps<"span"> & { tilt?: number }) {
  return (
    <span
      data-slot="highlight"
      className={cn(
        "inline-block rounded-[0.14em] bg-highlight px-[0.12em] text-foreground",
        className,
      )}
      style={{ rotate: `${tilt}deg`, ...style }}
      {...props}
    />
  );
}

// Small uppercase label above a heading ("ACORN FEEDBACK", "COMING THIS SPRING").
function Eyebrow({ className, ...props }: React.ComponentProps<"p">) {
  return (
    <p
      data-slot="eyebrow"
      className={cn("text-[0.8125rem] font-semibold tracking-[0.12em] uppercase", className)}
      {...props}
    />
  );
}

export { Accent, Display, Eyebrow, Highlight };
