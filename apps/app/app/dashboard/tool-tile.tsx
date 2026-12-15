import { cn } from "@papertwig/ui/lib/utils";
import { PlantMark, plantOfTool, type ToolName } from "@papertwig/ui/marks";

// The plant fills its tile (owner, 2026-12-15): the drawing's own margin is the padding.
const sizes = {
  sm: { tile: "size-5 rounded-md", mark: 20 },
  md: { tile: "size-[22px] rounded-md", mark: 22 },
  lg: { tile: "size-8 rounded-[9px]", mark: 28 },
} as const;

// A tool's plant on its pale tint, the only place the quiet volume shows a tool's colour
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
      <PlantMark plant={plantOfTool[tool]} size={s.mark} />
    </span>
  );
}
