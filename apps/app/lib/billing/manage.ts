import { canManageWorkspace } from "@papertwig/core";
import {
  activeUpgrade,
  BILLING_ERRORS,
  type BillingProvider,
  type ChangeFailure,
  CheckoutChoice,
  changeKind,
  EXTRA_FIELD,
  EXTRA_KINDS,
  type PendingUpgrade,
  type PlanChoice,
  type ScheduledChange,
  switchRefusal,
} from "@papertwig/core/billing";
import { type ExtraKind, PLANS } from "@papertwig/core/plans";
import type { SubscriptionDetails } from "@papertwig/db/billing";
import { choiceName } from "../plan-compare.ts";
import { PROCESSOR_NAME } from "./processor.ts";

// What the Plan page does for someone who already pays (Phase 6 slice 4): switch plan or
// interval, undo a switch waiting for the period's end, and keep a plan set to end. Apart
// from the framework, like checkout.ts, so the checks can be tested. The person and their
// subscription come from the session; the form sends only a plan and an interval. After any
// change the subscription is read again from the provider and saved (webhook.ts
// syncSubscription), so the page shows it before the webhook arrives. A switch up whose
// payment is still processing (Indian cards and UPI: about two days) gives the new plan
// meanwhile, and the old one back if the payment fails (owner, 2026-12-16).

export type ManageDeps = {
  provider: BillingProvider | null;
  workspace: { role: string };
  subscription: () => Promise<SubscriptionDetails | null>;
  /** Reads the subscription again and saves it; `pending` records an upgrade first. */
  sync: (
    provider: BillingProvider,
    subscriptionId: string,
    pending?: PendingUpgrade,
  ) => Promise<boolean>;
  now: () => Date;
};

export type SwitchPreview =
  | { ok: true; kind: "now"; amount: string }
  | { ok: true; kind: "period_end"; at: Date }
  | { ok: false; message: string };

export type ManageResult = { ok: true; message: string } | { ok: false; message: string };

export const fail = (message: string) => ({ ok: false as const, message });

/** The provider's refusal in words: another change waiting for its payment, or an outage. */
export const refused = (failure: ChangeFailure) =>
  fail(failure.error === "busy" ? BILLING_ERRORS.waiting : BILLING_ERRORS.unavailable);

const LONG_DATE = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" });

export function longDate(date: Date): string {
  return LONG_DATE.format(date);
}

export function money(amount: number, currency: string): string {
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount / 100);
  } catch {
    return `${(amount / 100).toFixed(2)} ${currency}`;
  }
}

/** The same plan and interval: a change waiting only to drop extras (slice 6). */
export function sameChoice(a: PlanChoice | null, b: PlanChoice | null): boolean {
  return a !== null && b !== null && a.plan === b.plan && a.interval === b.interval;
}

/** "1 extra domain", "3 extra seats", "no extra domains". */
export function extraCount(kind: ExtraKind, n: number): string {
  const noun = kind === "domains" ? "domain" : "seat";
  if (n === 0) return `no extra ${noun}s`;
  return `${n} extra ${noun}${n === 1 ? "" : "s"}`;
}

/**
 * The extras a change waiting for the renewal drops, as "3 extra domains and 2 extra
 * seats" (today's numbers); empty when it drops none.
 */
export function droppedExtras(
  sub: Pick<SubscriptionDetails, "extraDomains" | "extraSeats">,
  waiting: ScheduledChange,
): string {
  return EXTRA_KINDS.filter((kind) => waiting[EXTRA_FIELD[kind]] < sub[EXTRA_FIELD[kind]])
    .map((kind) => extraCount(kind, sub[EXTRA_FIELD[kind]]))
    .join(" and ");
}

type Checked = {
  provider: BillingProvider;
  sub: SubscriptionDetails;
  current: PlanChoice;
  target: PlanChoice;
};

async function check(
  deps: ManageDeps,
  input: unknown,
): Promise<{ ok: true; value: Checked } | { ok: false; message: string }> {
  const parsed = CheckoutChoice.safeParse(input);
  if (!parsed.success) return fail(BILLING_ERRORS.same);
  let sub = await deps.subscription();
  // Saved before slice 4, without its interval: read it again from the provider once.
  if (sub && !sub.current && deps.provider && canManageWorkspace(deps.workspace.role)) {
    await deps.sync(deps.provider, sub.providerSubscriptionId);
    sub = await deps.subscription();
  }
  const refusal = switchRefusal({
    canManage: canManageWorkspace(deps.workspace.role),
    billingOn: deps.provider !== null,
    subscription: sub && {
      ...sub,
      upgradeWaiting: activeUpgrade(sub.entitlement, deps.now()) !== null,
    },
    target: parsed.data,
  });
  if (refusal) return fail(BILLING_ERRORS[refusal]);
  if (!deps.provider || !sub?.current) return fail(BILLING_ERRORS.notSubscribed);
  return {
    ok: true,
    value: { provider: deps.provider, sub, current: sub.current, target: parsed.data },
  };
}

/** What a switch would do: the charge now, or the date it waits for. Changes nothing. */
export async function previewSwitch(deps: ManageDeps, input: unknown): Promise<SwitchPreview> {
  const checked = await check(deps, input);
  if (!checked.ok) return checked;
  const { provider, sub, current, target } = checked.value;
  if (changeKind(current, target) === "period_end") {
    if (!sub.currentPeriodEnd) return fail(BILLING_ERRORS.unavailable);
    return { ok: true, kind: "period_end", at: sub.currentPeriodEnd };
  }
  const preview = await provider.previewChange(sub.providerSubscriptionId, target);
  if (!preview.ok) return refused(preview);
  return { ok: true, kind: "now", amount: money(preview.amount, preview.currency) };
}

export async function switchPlan(deps: ManageDeps, input: unknown): Promise<ManageResult> {
  const checked = await check(deps, input);
  if (!checked.ok) return checked;
  const { provider, sub, current, target } = checked.value;
  const when = changeKind(current, target) === "now" ? "now" : "period_end";
  const changed = await provider.changePlan(sub.providerSubscriptionId, target, when);
  if (!changed.ok) return refused(changed);
  const pending =
    when === "now" && changed.paymentId
      ? { ...target, paymentId: changed.paymentId, since: deps.now() }
      : undefined;
  await deps.sync(provider, sub.providerSubscriptionId, pending);
  const after = await deps.subscription();
  if (when === "now")
    return { ok: true, message: afterUpgrade(after, current, target, deps.now()) };
  const at = after?.scheduledChange?.at ?? sub.currentPeriodEnd;
  return {
    ok: true,
    message: at
      ? `Your plan moves to ${choiceName(target)} on ${longDate(at)}.`
      : `Your plan moves to ${choiceName(target)} at the end of this period.`,
  };
}

/** What a switch up did, once the subscription is read again. */
function afterUpgrade(
  after: SubscriptionDetails | null,
  before: PlanChoice,
  target: PlanChoice,
  now: Date,
): string {
  const same = (a: PlanChoice | null | undefined) =>
    a?.plan === target.plan && a.interval === target.interval;
  if (same(after?.current)) return `You’re now on ${choiceName(target)}.`;
  if (after && same(activeUpgrade(after.entitlement, now))) {
    return `You have ${choiceName(target)} now. Your payment is processing; Indian cards and UPI can take up to 2 days. If it doesn’t go through, you’ll be back on ${choiceName(before)}.`;
  }
  if (after?.upgradeFailed?.plan === target.plan) {
    return `Your payment didn’t go through, so you’re still on ${choiceName(before)}. Nothing was charged.`;
  }
  return `Your plan changes to ${choiceName(target)} as soon as ${PROCESSOR_NAME} confirms the payment.`;
}

export async function owned(
  deps: ManageDeps,
): Promise<
  { ok: true; provider: BillingProvider; sub: SubscriptionDetails } | { ok: false; message: string }
> {
  if (!canManageWorkspace(deps.workspace.role)) return fail(BILLING_ERRORS.not_allowed);
  if (!deps.provider) return fail(BILLING_ERRORS.off);
  const sub = await deps.subscription();
  if (sub?.status !== "active") return fail(BILLING_ERRORS.notSubscribed);
  return { ok: true, provider: deps.provider, sub };
}

/** Undoes a cancel set for the period's end: the plan renews again. */
export async function keepPlan(deps: ManageDeps): Promise<ManageResult> {
  const found = await owned(deps);
  if (!found.ok) return found;
  if (!found.sub.cancelAtPeriodEnd) return fail(BILLING_ERRORS.notEnding);
  const resumed = await found.provider.resume(found.sub.providerSubscriptionId);
  if (!resumed.ok) return refused(resumed);
  await deps.sync(found.provider, found.sub.providerSubscriptionId);
  return {
    ok: true,
    message: `You’re keeping ${PLANS[found.sub.planKey].name}. It renews as usual.`,
  };
}

/** Drops a switch waiting for the period's end: the current plan renews as it is. */
export async function keepCurrentPlan(deps: ManageDeps): Promise<ManageResult> {
  const found = await owned(deps);
  if (!found.ok) return found;
  if (!found.sub.scheduledChange) return fail(BILLING_ERRORS.noSwitch);
  const { scheduledChange, current } = found.sub;
  const cancelled = await found.provider.cancelScheduledChange(found.sub.providerSubscriptionId);
  if (!cancelled.ok) return refused(cancelled);
  await deps.sync(found.provider, found.sub.providerSubscriptionId);
  if (sameChoice(scheduledChange, current)) {
    return { ok: true, message: `You keep your ${droppedExtras(found.sub, scheduledChange)}.` };
  }
  return { ok: true, message: `You’re staying on ${PLANS[found.sub.planKey].name}.` };
}
