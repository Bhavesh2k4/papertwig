import { type Figure, figureChange } from "@papertwig/core/overview";
import { cn } from "@papertwig/ui/lib/utils";
import { ArrowDownRightIcon, ArrowUpRightIcon, MinusIcon } from "lucide-react";

const number = new Intl.NumberFormat("en-GB");

/** "↗ 48%": how a figure moved since the period before; for a share, 69% to 72% is 3%. */
export function FigureChange({
  figure,
  percent,
}: {
  figure: Pick<Figure, "now" | "before">;
  percent?: boolean | undefined;
}) {
  const change = figureChange(figure, percent);
  if (change === null) return null;
  const Icon = change > 0 ? ArrowUpRightIcon : change < 0 ? ArrowDownRightIcon : MinusIcon;
  return (
    <span className="inline-flex items-center gap-0.5 text-xs text-muted-foreground">
      <Icon aria-hidden className={cn("size-3", change > 0 && "text-success")} />
      {number.format(Math.abs(change))}%
      <span className="sr-only">{change < 0 ? " less" : " more"} than the period before</span>
    </span>
  );
}
