import { canManageWorkspace, currentPeriod, PLANS } from "@papertwig/core";
import {
  activeUpgrade,
  BILLING_ERRORS,
  EXTRA_FIELD,
  hasLiveSubscription,
} from "@papertwig/core/billing";
import { type ExtraKind, extraPriceOf, locksExtra } from "@papertwig/core/plans";
import {
  getBillingCustomer,
  getSubscriptionDetails,
  type SubscriptionDetails,
} from "@papertwig/db/billing";
import { extraResponses } from "@papertwig/db/extra-responses";
import { accountProjectCount } from "@papertwig/db/project";
import { accountMonth } from "@papertwig/db/usage";
import { monthViews } from "@papertwig/db/usage-views";
import { Alert, AlertDescription } from "@papertwig/ui/components/alert";
import { Progress } from "@papertwig/ui/components/progress";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { MAX_EXTRAS } from "@/lib/billing/extras.ts";
import { longDate, money, sameChoice } from "@/lib/billing/manage.ts";
import { noticeOf } from "@/lib/billing/notice.ts";
import { PROCESSOR_NOTE } from "@/lib/billing/processor.ts";
import { billing, sellsExtras, withWorkspace } from "@/lib/server.ts";
import { PlanExtras } from "../../../../plan-lines";
import { MoreLink } from "../../../more-link";
import { Group, Row } from "../rows";
import { Extras } from "./extras";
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

/**
 * An extras row, for a subscriber whose plan sells that extra while it's on sale: custom
 * domains on Pro (slice 6), seats on Starter and Pro (Phase 6b slice 4).
 */
function extrasOf(sub: SubscriptionDetails | null, kind: ExtraKind) {
  if (!sellsExtras(kind) || sub?.status !== "active" || !sub.current) return null;
  const { plan, interval } = sub.current;
  const prices = extraPriceOf(plan, kind);
  if (!prices) return null;
  const price = `${money(prices[interval], "USD")} a ${interval === "yearly" ? "year" : "month"}`;
  const field = EXTRA_FIELD[kind];
  const waiting = sub.scheduledChange;
  const left = waiting && sameChoice(waiting, sub.current) ? waiting[field] : sub[field];
  const included =
    kind === "domains" ? PLANS[plan].limits.customDomains : PLANS[plan].limits.invites;
  const name = PLANS[plan].name;
  return {
    kind,
    title: kind === "domains" ? "Extra custom domains" : "Extra seats",
    description:
      kind === "domains"
        ? sub[field] > 0
          ? `${name} includes ${included}. You have ${sub[field]} more, at ${price} each.`
          : `${name} includes ${included}. Add more at ${price} each.`
        : sub[field] > 0
          ? `${name} includes ${included} seats for people you invite. You have ${sub[field]} more, at ${price} each.`
          : `${name} includes ${included} seats for people you invite. Add more at ${price} each.`,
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
  const { workspace, projects, responses, held, views, hasCustomer, sub } = await withWorkspace(
    async ({ db, workspace, user }) => {
      // Billing is the signed-in person's, and only the owner's billing sets this
      // workspace's plan.
      const owner = workspace.role === "owner";
      return {
        workspace,
        projects: await accountProjectCount(workspace.id, db),
        responses: await accountMonth(workspace.id, db, "responses", currentPeriod(new Date())),
        held: await extraResponses(db, workspace.id, workspace.plan),
        views: await monthViews(workspace.id, db, currentPeriod(new Date())),
        hasCustomer: owner && (await getBillingCustomer(user.id, db)) !== null,
        sub: owner ? await getSubscriptionDetails(user.id, db) : null,
      };
    },
  );
  // The plan is the owner's to see and change (Phase 6b slice 3a); a member goes to General.
  if (!canManageWorkspace(workspace.role)) redirect("/dashboard/settings");
  const plan = PLANS[workspace.plan];
  const locks = locksExtra(workspace.plan);
  const billed = billedLine(sub);
  const extras = [extrasOf(sub, "seats"), extrasOf(sub, "domains")].flatMap((e) => (e ? [e] : []));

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
        <Row
          title="Responses this month"
          description={
            locks
              ? "Waitlist signups included. Past the limit, new ones are locked until you upgrade."
              : "Waitlist signups included. Past the limit, you still see every new one."
          }
        >
          <Meter label="Responses this month" used={responses} limit={plan.limits.responses} />
        </Row>
        {held.extra > 0 ? (
          <Row
            title={locks ? "Locked responses" : "Past this month’s limit"}
            description={
              <>
                {held.stopped
                  ? "At the limit: your forms are closed to new responses."
                  : "At the limit, your forms stop accepting responses."}
                {locks ? null : (
                  <>
                    {" "}
                    <MoreLink plan={workspace.plan} />
                  </>
                )}
              </>
            }
          >
            <Meter
              label={locks ? "Locked responses" : "Past this month’s limit"}
              used={held.extra}
              limit={plan.limits.extraResponses}
            />
          </Row>
        ) : null}
        {extras.map((e) => (
          <Row key={e.kind} title={e.title} description={e.description}>
            <Extras
              key={e.start}
              kind={e.kind}
              label={e.title}
              start={e.start}
              max={MAX_EXTRAS[e.kind]}
            />
          </Row>
        ))}
      </Group>
      <Group label="Fair use">
        <Row
          title="Page views this month"
          description="Forms and pages, updated hourly. Past the limit they keep working."
        >
          <Meter label="Page views this month" used={views} limit={plan.limits.views} />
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
          subscribed={subscribedOf(sub, billingOn, now)}
        />
        <PlanExtras />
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
