import { cn } from "@papertwig/ui/lib/utils";
import { BirdMark, birdOfTool, type ToolName } from "@papertwig/ui/marks";

const sizes = {
  sm: { tile: "size-5 rounded-md", mark: 12 },
  md: { tile: "size-[22px] rounded-md", mark: 12 },
  lg: { tile: "size-8 rounded-[9px]", mark: 18 },
} as const;

// A tool's bird on its pale tint, the only place the quiet volume shows a tool's colour
// (docs/DESIGN.md). Decorative: the tool's name is always written next to it.
export function ToolTile({
  tool,
  size = "sm",
  className,
}: {
  tool: ToolName;
  size?: keyof typeof sizes;
  className?: string;
}) {
  const s = sizes[size];
  return (
    <span
      data-tool={tool}
      aria-hidden="true"
      className={cn(
        "inline-flex shrink-0 items-center justify-center bg-tool-tint",
        s.tile,
        className,
      )}
    >
      <BirdMark bird={birdOfTool[tool]} size={s.mark} />
    </span>
  );
}
