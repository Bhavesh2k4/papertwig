import { currentPeriod, PLANS } from "@papertwig/core";
import { BILLING_ERRORS, hasLiveSubscription } from "@papertwig/core/billing";
import {
  getBillingCustomer,
  getSubscriptionDetails,
  type SubscriptionDetails,
} from "@papertwig/db/billing";
import { listProjects } from "@papertwig/db/project";
import { getUsage } from "@papertwig/db/usage";
import { Alert, AlertDescription } from "@papertwig/ui/components/alert";
import { Progress } from "@papertwig/ui/components/progress";
import type { Metadata } from "next";
import Link from "next/link";
import { longDate } from "@/lib/billing/manage.ts";
import { choiceName } from "@/lib/plan-compare.ts";
import { billing, withWorkspace } from "@/lib/server.ts";
import { Group, Row } from "../rows";
import { ManageBilling } from "./manage-billing";
import { PlanPicker, type Subscribed } from "./plan-picker";
import { type Notice, SubscriptionNotice } from "./subscription";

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

/** What is set to happen to the subscription, most pressing first. */
function noticeOf(sub: SubscriptionDetails | null): Notice | null {
  if (!sub) return null;
  const plan = PLANS[sub.planKey].name;
  if (sub.status === "on_hold") return { kind: "onHold", plan };
  if (sub.status === "past_due") return { kind: "pastDue", plan };
  if (sub.status !== "active") return null;
  if (sub.cancelAtPeriodEnd && sub.currentPeriodEnd) {
    return { kind: "ending", plan, at: longDate(sub.currentPeriodEnd) };
  }
  if (sub.scheduledChange) {
    return {
      kind: "scheduled",
      plan,
      next: choiceName(sub.scheduledChange),
      at: longDate(sub.scheduledChange.at),
    };
  }
  return null;
}

/** "Billed monthly · renews 16 January 2027". */
function billedLine(sub: SubscriptionDetails | null): string | null {
  if (sub?.status !== "active") return null;
  const billed = sub.current ? `Billed ${sub.current.interval}` : null;
  const end = sub.currentPeriodEnd
    ? `${sub.cancelAtPeriodEnd ? "ends" : "renews"} ${longDate(sub.currentPeriodEnd)}`
    : null;
  return [billed, end].filter(Boolean).join(" · ") || null;
}

function subscribedOf(sub: SubscriptionDetails | null, billingOn: boolean): Subscribed | null {
  if (!sub || !hasLiveSubscription(sub.status)) return null;
  const locked = !billingOn
    ? BILLING_ERRORS.off
    : sub.status === "past_due" || sub.status === "on_hold"
      ? BILLING_ERRORS.paymentDue
      : sub.status !== "active"
        ? BILLING_ERRORS.notSubscribed
        : sub.cancelAtPeriodEnd
          ? BILLING_ERRORS.ending
          : null;
  return { plan: sub.planKey, interval: sub.current?.interval ?? null, locked };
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
  const { workspace, projects, responses, hasCustomer, sub } = await withWorkspace(
    async ({ db, workspace, user }) => {
      // Billing is the signed-in person's, and only the owner's billing sets this
      // workspace's plan.
      const owner = workspace.role === "owner";
      return {
        workspace,
        projects: (await listProjects(workspace.id, db)).length,
        responses: await getUsage(workspace.id, db, "responses", currentPeriod(new Date())),
        hasCustomer: owner && (await getBillingCustomer(user.id, db)) !== null,
        sub: owner ? await getSubscriptionDetails(user.id, db) : null,
      };
    },
  );
  const plan = PLANS[workspace.plan];
  const billed = billedLine(sub);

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
      <SubscriptionNotice notice={noticeOf(sub)} canKeep={billingOn} />
      <Group>
        <Row
          title={<span className="text-lg font-semibold leading-tight">{plan.name}</span>}
          description={billed ? `Your current plan · ${billed}` : "Your current plan"}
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
        <PlanPicker
          current={workspace.plan}
          billingOn={billingOn}
          subscribed={subscribedOf(sub, billingOn)}
        />
        <p className="px-0.5 text-[0.8125rem] text-muted-foreground">
          Payments are processed by Dodo Payments, our merchant of record. By upgrading or switching
          you agree to our{" "}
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
