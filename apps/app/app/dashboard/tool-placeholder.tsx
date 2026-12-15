import { PlantMark, plantOfTool, type ToolName } from "@papertwig/ui/marks";
import { PageFrame } from "./page-frame";

// A tool's page until the tool is built: its plant and an honest empty state (the same
// layout as Pitcher Forms with no forms). Its name is in the top bar.
export function ToolPlaceholder({ tool, emptyTitle }: { tool: ToolName; emptyTitle: string }) {
  return (
    <PageFrame>
      <div data-tool={tool} className="mt-12 flex flex-col items-center text-center">
        <PlantMark plant={plantOfTool[tool]} size={128} />
        <h2 className="mt-5 font-display text-2xl font-extrabold tracking-[-0.03em]">
          {emptyTitle}
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">This tool is coming soon.</p>
      </div>
    </PageFrame>
  );
}
