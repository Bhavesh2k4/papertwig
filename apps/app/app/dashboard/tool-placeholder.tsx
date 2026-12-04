import { Button } from "@papertwig/ui/components/button";
import { EmptyState } from "@papertwig/ui/components/empty-state";
import { PageHeader } from "@papertwig/ui/components/page-header";
import { birdOfTool, type ToolName } from "@papertwig/ui/marks";
import { toolItems } from "./nav";

// A tool's page until the tool is built: its colour, its bird and an honest empty state.
export function ToolPlaceholder({
  tool,
  emptyTitle,
  action,
}: {
  tool: ToolName;
  emptyTitle: string;
  action: string;
}) {
  const item = toolItems.find((candidate) => candidate.tool === tool);
  return (
    <div data-tool={tool} className="grid gap-8">
      <PageHeader title={item?.label} description={item?.description} />
      <EmptyState
        bird={birdOfTool[tool]}
        title={emptyTitle}
        description="This tool is coming soon."
        action={<Button disabled>{action}</Button>}
      />
    </div>
  );
}
