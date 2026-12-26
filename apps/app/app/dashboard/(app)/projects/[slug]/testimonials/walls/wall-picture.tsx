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
      ) : layout === "rows" ? (
        <span className="grid h-full content-center gap-1.5">
          {["-ml-6", "-ml-2"].map((start) => (
            <span key={start} className={cn("flex gap-1.5", start)}>
              {["a", "b", "c", "d"].map((c) => (
                <Card key={c} className="h-6 w-[36%] shrink-0" />
              ))}
            </span>
          ))}
        </span>
      ) : layout === "spotlight" ? (
        <span className="grid h-full grid-cols-3 content-center gap-1.5">
          <Card className="col-span-3 h-6 justify-items-center" />
          <Card className="h-6" />
          <Card className="h-6" />
          <Card className="h-6" />
        </span>
      ) : layout === "list" ? (
        <span className="grid h-full content-center divide-y divide-border border-y border-border">
          {["w-full", "w-3/4", "w-5/6"].map((width) => (
            <span key={width} className="grid grid-cols-[30%_1fr] items-center gap-2 py-1.5">
              <span className="block h-[3px] rounded-full bg-button-ink" />
              <span className={cn("block h-[3px] rounded-full bg-foreground/35", width)} />
            </span>
          ))}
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
