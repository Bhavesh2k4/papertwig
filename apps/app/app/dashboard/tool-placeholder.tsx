import { Bird } from "@papertwig/ui/bird";
import { PageHeader } from "@papertwig/ui/components/page-header";
import { birdOfTool, type ToolName } from "@papertwig/ui/marks";
import { toolItems } from "./nav";
import { ToolTile } from "./tool-tile";

// A tool's page until the tool is built: its tile and title, its bird and an honest
// empty state (the same layout as Magpie Forms with no forms).
export function ToolPlaceholder({ tool, emptyTitle }: { tool: ToolName; emptyTitle: string }) {
  const item = toolItems.find((candidate) => candidate.tool === tool);
  return (
    <div data-tool={tool} className="grid gap-6">
      <PageHeader icon={<ToolTile tool={tool} size="lg" />} title={item?.label} />
      <div className="mt-12 flex flex-col items-center text-center">
        <Bird bird={birdOfTool[tool]} size={128} alt="" />
        <h2 className="mt-5 font-display text-2xl font-extrabold tracking-[-0.03em]">
          {emptyTitle}
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">This tool is coming soon.</p>
      </div>
    </div>
  );
}
