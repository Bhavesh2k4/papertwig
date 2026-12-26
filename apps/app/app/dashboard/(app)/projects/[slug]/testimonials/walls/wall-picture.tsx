import { type WallLayout, wallTheme } from "@papertwig/core/testimonial-wall";
import { themeStyleOf } from "@papertwig/ui/form-theme";
import { cn } from "@papertwig/ui/lib/utils";

const COLUMNS = [
  ["h-7", "h-10"],
  ["h-10", "h-7"],
  ["h-8", "h-9"],
] as const;

/** A wall drawn small: its layout, in its look. Decorative. */
export function WallPicture({
  layout,
  theme,
  className,
}: {
  layout: WallLayout;
  theme: string;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      style={themeStyleOf(wallTheme(theme))}
      className={cn("customer-look block overflow-hidden bg-background p-2", className)}
    >
      {layout === "masonry" ? (
        <span className="grid grid-cols-3 gap-1.5">
          {COLUMNS.map(([top, bottom]) => (
            <span key={top} className="grid content-start gap-1.5">
              <Card className={top} />
              <Card className={bottom} />
            </span>
          ))}
        </span>
      ) : layout === "carousel" ? (
        <span className="flex h-full items-center gap-1.5">
          <Card className="h-9 w-[42%] shrink-0" />
          <Card className="h-9 w-[42%] shrink-0" />
          <Card className="h-9 w-[42%] shrink-0" />
        </span>
      ) : (
        <span className="grid h-full place-content-center">
          <Card className="h-10 w-20" />
        </span>
      )}
    </span>
  );
}

function Card({ className }: { className: string }) {
  const line = "block h-[3px] rounded-full bg-foreground/35";
  return (
    <span
      className={cn(
        "grid content-start gap-1 rounded-[2px] border border-border bg-card p-1.5",
        className,
      )}
    >
      <span className="block h-[3px] w-1/2 rounded-full bg-button-ink" />
      <span className={line} />
      <span className={cn(line, "w-2/3")} />
    </span>
  );
}
