import { currentPeriod, PLANS } from "@papertwig/core";
import { getBillingCustomer } from "@papertwig/db/billing";
import { listProjects } from "@papertwig/db/project";
import { getUsage } from "@papertwig/db/usage";
import { Alert, AlertDescription } from "@papertwig/ui/components/alert";
import { Progress } from "@papertwig/ui/components/progress";
import type { Metadata } from "next";
import Link from "next/link";
import { billing, withWorkspace } from "@/lib/server.ts";
import { Group, Row } from "../rows";
import { ManageBilling } from "./manage-billing";
import { PlanPicker } from "./plan-picker";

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

// Settings › Plan and usage: the plan, what is used, and the three plans to compare, with
// Upgrade on those above the current one (Phase 6 slice 1). Coming back from checkout says
// the plan changes once the payment is confirmed; nothing here takes the return as proof.
export default async function PlanPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const billingOn = billing() !== null;
  const { workspace, projects, responses, hasCustomer } = await withWorkspace(
    async ({ db, workspace, user }) => ({
      workspace,
      projects: (await listProjects(workspace.id, db)).length,
      responses: await getUsage(workspace.id, db, "responses", currentPeriod(new Date())),
      // Manage billing is the signed-in person's, and only the owner's billing sets this
      // workspace's plan.
      hasCustomer: workspace.role === "owner" && (await getBillingCustomer(user.id, db)) !== null,
    }),
  );
  const plan = PLANS[workspace.plan];

  return (
    <div className="grid gap-6">
      {params.checkout === "done" ? (
        <Alert role="status">
          <AlertDescription>
            Thanks. Your plan changes here as soon as the payment is confirmed, usually within a
            minute.
          </AlertDescription>
        </Alert>
      ) : null}
      <Group>
        <Row
          title={<span className="text-lg font-semibold leading-tight">{plan.name}</span>}
          description="Your current plan"
        >
          {billingOn && hasCustomer ? <ManageBilling /> : null}
        </Row>
        <Row title="Projects">
          <Meter label="Projects" used={projects} limit={plan.limits.projects} />
        </Row>
        <Row title="Responses this month">
          <Meter label="Responses this month" used={responses} limit={plan.limits.responses} />
        </Row>
      </Group>
      <section aria-labelledby="plans-heading" className="grid gap-3">
        <h2
          id="plans-heading"
          className="px-0.5 text-[0.8125rem] font-medium text-muted-foreground"
        >
          Plans
        </h2>
        <PlanPicker current={workspace.plan} billingOn={billingOn} />
        <p className="px-0.5 text-[0.8125rem] text-muted-foreground">
          Payments are processed by Dodo Payments, our merchant of record. By upgrading you agree to
          our{" "}
          <Link href="/terms" className="text-tool-ink underline underline-offset-4">
            terms
          </Link>{" "}
          and{" "}
          <Link href="/refunds" className="text-tool-ink underline underline-offset-4">
            refund policy
          </Link>
          .
        </p>
      </section>
    </div>
  );
}
