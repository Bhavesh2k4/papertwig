import { canManageWorkspace, currentPeriod, PLANS } from "@papertwig/core";
import { activeUpgrade, BILLING_ERRORS, hasLiveSubscription } from "@papertwig/core/billing";
import { maxExtraDomains } from "@papertwig/core/custom-domain";
import {
  getBillingCustomer,
  getSubscriptionDetails,
  type SubscriptionDetails,
} from "@papertwig/db/billing";
import { accountProjectCount } from "@papertwig/db/project";
import { accountMonth } from "@papertwig/db/usage";
import { monthViews } from "@papertwig/db/usage-views";
import { Alert, AlertDescription } from "@papertwig/ui/components/alert";
import { Progress } from "@papertwig/ui/components/progress";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { longDate, money, sameChoice } from "@/lib/billing/manage.ts";
import { noticeOf } from "@/lib/billing/notice.ts";
import { PROCESSOR_NOTE } from "@/lib/billing/processor.ts";
import { billing, sellsExtraDomains, withWorkspace } from "@/lib/server.ts";
import { Group, Row } from "../rows";
import { ExtraDomains } from "./extra-domains";
import { ManageBilling } from "./manage-billing";
import { PlanPicker, type Subscribed } from "./plan-picker";
import { SubscriptionNotice } from "./subscription";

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

/** "Billed monthly · renews 16 January 2027". */
function billedLine(sub: SubscriptionDetails | null): string | null {
  if (sub?.status !== "active") return null;
  const billed = sub.current ? `Billed ${sub.current.interval}` : null;
  const end = sub.currentPeriodEnd
    ? `${sub.cancelAtPeriodEnd ? "ends" : "renews"} ${longDate(sub.currentPeriodEnd)}`
    : null;
  return [billed, end].filter(Boolean).join(" · ") || null;
}

/** Pro's extra custom domains row (slice 6), for a Pro subscriber while they're on sale. */
function extrasOf(sub: SubscriptionDetails | null, sells: boolean) {
  const prices = PLANS.pro.extraDomainPrice;
  if (!sells || !prices || sub?.status !== "active" || sub.current?.plan !== "pro") return null;
  const { interval } = sub.current;
  const price = `${money(prices[interval], "USD")} a ${interval === "yearly" ? "year" : "month"}`;
  const waiting = sub.scheduledChange;
  const left =
    waiting && sameChoice(waiting, sub.current) ? waiting.extraDomains : sub.extraDomains;
  const included = PLANS.pro.limits.customDomains;
  return {
    description:
      sub.extraDomains > 0
        ? `Pro includes ${included}. You have ${sub.extraDomains} more, at ${price} each.`
        : `Pro includes ${included}. Add more at ${price} each.`,
    start: left,
  };
}

function subscribedOf(
  sub: SubscriptionDetails | null,
  billingOn: boolean,
  now: Date,
): Subscribed | null {
  if (!sub || !hasLiveSubscription(sub.status)) return null;
  const locked = !billingOn
    ? BILLING_ERRORS.off
    : sub.status === "pending" || activeUpgrade(sub.entitlement, now)
      ? BILLING_ERRORS.waiting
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
// the plan changes once the payment is confirmed, until it has; nothing here takes the
// return as proof.
export default async function PlanPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  const billingOn = billing() !== null;
  const now = new Date();
  const { workspace, projects, responses, views, emails, hasCustomer, sub } = await withWorkspace(
    async ({ db, workspace, user }) => {
      // Billing is the signed-in person's, and only the owner's billing sets this
      // workspace's plan.
      const owner = workspace.role === "owner";
      return {
        workspace,
        projects: await accountProjectCount(workspace.id, db),
        responses: await accountMonth(workspace.id, db, "responses", currentPeriod(new Date())),
        views: await monthViews(workspace.id, db, currentPeriod(new Date())),
        emails: await accountMonth(workspace.id, db, "emails", currentPeriod(new Date())),
        hasCustomer: owner && (await getBillingCustomer(user.id, db)) !== null,
        sub: owner ? await getSubscriptionDetails(user.id, db) : null,
      };
    },
  );
  // The plan is the owner's to see and change (Phase 6b slice 3a); a member goes to General.
  if (!canManageWorkspace(workspace.role)) redirect("/dashboard/settings");
  const plan = PLANS[workspace.plan];
  const billed = billedLine(sub);
  const extras = extrasOf(sub, sellsExtraDomains());

  return (
    <div className="grid gap-6">
      {/* Only until the plan has changed: the address keeps ?checkout=done after that. */}
      {params.checkout === "done" && sub?.status !== "active" ? (
        <Alert role="status">
          <AlertDescription>
            Thanks. Your plan changes here as soon as the payment is confirmed, usually within a
            minute.
          </AlertDescription>
        </Alert>
      ) : null}
      <SubscriptionNotice notice={noticeOf(sub, now)} canKeep={billingOn} />
      <Group>
        <Row
          title={<span className="text-lg font-semibold leading-tight">{plan.name}</span>}
          description={`${billed ? `Your current plan · ${billed}` : "Your current plan"}. Its limits cover all the workspaces you own.`}
        >
          {billingOn && hasCustomer ? <ManageBilling /> : null}
        </Row>
        <Row title="Projects">
          <Meter label="Projects" used={projects} limit={plan.limits.projects} />
        </Row>
        <Row title="Responses this month">
          <Meter label="Responses this month" used={responses} limit={plan.limits.responses} />
        </Row>
        <Row
          title="Page views this month"
          description="Forms and pages, updated hourly. Past the limit they keep working."
        >
          <Meter label="Page views this month" used={views} limit={plan.limits.views} />
        </Row>
        <Row
          title="Emails this month"
          description="Waitlist confirmations, response emails and thank-yous. Past the limit they are not sent."
        >
          <Meter label="Emails this month" used={emails} limit={plan.limits.emails} />
        </Row>
        {extras ? (
          <Row title="Extra custom domains" description={extras.description}>
            <ExtraDomains
              key={extras.start}
              start={extras.start}
              max={maxExtraDomains(PLANS.pro.limits)}
            />
          </Row>
        ) : null}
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
          subscribed={subscribedOf(sub, billingOn, now)}
        />
        <p className="px-0.5 text-[0.8125rem] text-muted-foreground">
          {PROCESSOR_NOTE} By upgrading or switching you agree to our{" "}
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
