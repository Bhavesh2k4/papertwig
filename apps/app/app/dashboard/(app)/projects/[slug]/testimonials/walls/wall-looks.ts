import { cn } from "@papertwig/ui/lib/utils";

export const FOCUS =
  "outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset";

/** A button or link that fills its place in the strip over the walls or a wall. */
export const CELL = cn(
  "inline-flex min-h-12 shrink-0 items-center gap-1.5 px-3.5 text-[0.8125rem] font-medium hover:bg-card data-popup-open:bg-card",
  FOCUS,
);

const number = new Intl.NumberFormat("en-GB");
export const viewsText = (n: number) =>
  `${number.format(n)} ${n === 1 ? "view" : "views"} in 30 days`;
