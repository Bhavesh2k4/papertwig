import { currentPeriod, PLANS } from "@papertwig/core";
import { listProjects } from "@papertwig/db/project";
import { getUsage } from "@papertwig/db/usage";
import { Progress } from "@papertwig/ui/components/progress";
import type { Metadata } from "next";
import { withWorkspace } from "@/lib/server.ts";
import { UpgradeButton } from "../../../upgrade-button";
import { Group, Row } from "../rows";

export const metadata: Metadata = { title: "Plan and usage" };
export const dynamic = "force-dynamic";

const number = new Intl.NumberFormat("en-GB");

function Meter({ label, used, limit }: { label: string; used: number; limit: number }) {
  return (
    <div className="flex items-center gap-3.5">
      <Progress
        value={Math.min(100, (used / limit) * 100)}
        aria-label={label}
        className="w-24 sm:w-36"
      />
      <span className="min-w-20 text-right text-sm text-muted-foreground tabular-nums">
        {number.format(used)} / {number.format(limit)}
      </span>
    </div>
  );
}

// Settings › Plan and usage. Upgrade is a placeholder until billing (Phase 6).
export default async function PlanPage() {
  const { workspace, projects, responses } = await withWorkspace(async ({ db, workspace }) => ({
    workspace,
    projects: (await listProjects(workspace.id, db)).length,
    responses: await getUsage(workspace.id, db, "responses", currentPeriod(new Date())),
  }));
  const plan = PLANS[workspace.plan];

  return (
    <Group>
      <Row
        title={<span className="text-lg font-semibold leading-tight">{plan.name}</span>}
        description="Your current plan"
      >
        {workspace.plan === "pro" ? null : <UpgradeButton />}
      </Row>
      <Row title="Projects">
        <Meter label="Projects" used={projects} limit={plan.limits.projects} />
      </Row>
      <Row title="Responses this month">
        <Meter label="Responses this month" used={responses} limit={plan.limits.responses} />
      </Row>
    </Group>
  );
}
