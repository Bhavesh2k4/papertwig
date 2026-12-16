import { z } from "zod";
import type { PlanKey } from "./plans.ts";

// Billing goes through BillingProvider so the processor can change (ARCHITECTURE.md,
// "Billing"). The account pays, not the workspace (owner, 2026-12-16): a person's plan
// covers every workspace they own. The adapter (Dodo today) lives in the app; what a
// workspace may do is decided here, from our own database, never live from the processor.

export const PAID_PLANS = ["starter", "pro"] as const;
export type PaidPlanKey = (typeof PAID_PLANS)[number];

export const BILLING_INTERVALS = ["monthly", "yearly"] as const;
export type BillingInterval = (typeof BILLING_INTERVALS)[number];

/** What the Plan page posts. The product id is looked up on the server, never sent. */
export const CheckoutChoice = z.object({
  plan: z.enum(PAID_PLANS),
  interval: z.enum(BILLING_INTERVALS),
});
export type CheckoutChoice = z.infer<typeof CheckoutChoice>;

/** Our own words for a subscription's state; the adapter maps the processor's onto them. */
export const SUBSCRIPTION_STATUSES = [
  "pending",
  "active",
  "on_hold",
  "paused",
  "cancelled",
  "failed",
  "expired",
  "past_due",
] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

// Still able to charge: a second checkout would bill the customer twice.
const LIVE: readonly SubscriptionStatus[] = ["pending", "active", "past_due", "on_hold", "paused"];

export type SubscriptionPlan = { planKey: PaidPlanKey; status: SubscriptionStatus };

/** A stored status, or null if it is not one of ours. */
export function readSubscriptionStatus(status: string): SubscriptionStatus | null {
  return SUBSCRIPTION_STATUSES.find((s) => s === status) ?? null;
}

/** A stored paid plan, or null if it is not one of ours. */
export function readPaidPlan(value: string | null): PaidPlanKey | null {
  return PAID_PLANS.find((p) => p === value) ?? null;
}

/** A stored billing interval, or null if it is not one of ours. */
export function readInterval(value: string | null): BillingInterval | null {
  return BILLING_INTERVALS.find((i) => i === value) ?? null;
}

/** A stored row's plan and status, or null if either is not one of ours (then: Free). */
export function readSubscriptionPlan(planKey: string, status: string): SubscriptionPlan | null {
  const plan = PAID_PLANS.find((p) => p === planKey);
  const state = readSubscriptionStatus(status);
  return plan && state ? { planKey: plan, status: state } : null;
}

// What a subscription gives, and for how long (owner, 2026-12-16). Payments by Indian card or
// UPI after checkout wait about two days at the bank (RBI e-mandates), so a plan is given
// while its payment is processing and taken back if the payment fails. Nothing is deleted
// when a plan goes. A cancel the person chose gets no grace: the plan ends with the period.

const RANK: Readonly<Record<PlanKey, number>> = { free: 0, starter: 1, pro: 2 };
const DAY_MS = 24 * 60 * 60 * 1000;

/** A first checkout whose payment is still processing gives its plan this long. */
export const PENDING_CHECKOUT_DAYS = 3;
/** An upgrade waiting for its payment gives the new plan this long (Dodo: within ~51 hours). */
export const PENDING_UPGRADE_DAYS = 4;
/** After a payment fails, the plan stays this long, whatever the processor does meanwhile. */
export const PAYMENT_GRACE_DAYS = 7;

function within(since: Date | null, days: number, now: Date): boolean {
  return since !== null && now.getTime() - since.getTime() < days * DAY_MS;
}

function daysAfter(since: Date, days: number): Date {
  return new Date(since.getTime() + days * DAY_MS);
}

/** An upgrade switched to now, waiting for its payment (`paymentId`). */
export type PendingUpgrade = PlanChoice & { paymentId: string; since: Date };

/** What our own row says, from which a plan is decided (never read live from the processor). */
export type Entitlement = SubscriptionPlan & {
  /** When the row's status last changed. */
  statusSince: Date;
  /** The first failed payment since the plan was last paid for; null once paid again. */
  paymentFailedAt: Date | null;
  pendingUpgrade: (PlanChoice & { since: Date }) | null;
};

/** The upgrade still waiting for its payment, within its time; otherwise null. */
export function activeUpgrade(e: Entitlement, now: Date): (PlanChoice & { since: Date }) | null {
  const up = e.pendingUpgrade;
  return e.status === "active" && up && within(up.since, PENDING_UPGRADE_DAYS, now) ? up : null;
}

/** The end of the grace after a failed payment, or null when no payment has failed. */
export function graceEnd(e: Entitlement): Date | null {
  return e.paymentFailedAt ? daysAfter(e.paymentFailedAt, PAYMENT_GRACE_DAYS) : null;
}

/**
 * The plan a subscription gives now. Active: its plan, or the upgrade waiting for its
 * payment. A first checkout still processing: its plan, for a few days. A failed payment:
 * the plan for a week from the first failure, whatever the status meanwhile (past due, on
 * hold, or ended by the processor). Anything else, a cancel the person chose included: Free.
 */
export function planOf(e: Entitlement | null, now: Date): PlanKey {
  if (!e) return "free";
  if (e.status === "active") {
    const up = activeUpgrade(e, now);
    return up && RANK[up.plan] > RANK[e.planKey] ? up.plan : e.planKey;
  }
  if (e.status === "pending")
    return within(e.statusSince, PENDING_CHECKOUT_DAYS, now) ? e.planKey : "free";
  return within(e.paymentFailedAt, PAYMENT_GRACE_DAYS, now) ? e.planKey : "free";
}

/** A payment the processor still holds, or its end. */
export type PaymentOutcome = "processing" | "succeeded" | "failed";

/**
 * What becomes of an upgrade waiting for its payment, once the subscription is read again.
 * The processor moves the subscription only when the payment succeeds (`prevent_change`),
 * so: on the new plan, done ("clear"); payment failed, back to the plan the processor still
 * has ("failed"); still processing, or paid but not moved yet, keep waiting ("keep"). A
 * subscription no longer active drops the upgrade. `payment` is read only when needed.
 */
export async function settleUpgrade(
  pending: PlanChoice,
  sub: {
    status: SubscriptionStatus;
    planKey: PaidPlanKey | null;
    interval: BillingInterval | null;
  },
  payment: () => Promise<PaymentOutcome>,
): Promise<"keep" | "clear" | "failed"> {
  if (sub.status !== "active") return "clear";
  if (sub.planKey === pending.plan && sub.interval === pending.interval) return "clear";
  return (await payment()) === "failed" ? "failed" : "keep";
}

/** True while the person has a subscription that can still charge them. */
export function hasLiveSubscription(status: SubscriptionStatus | null): boolean {
  return status !== null && LIVE.includes(status);
}

export type PlanChoice = { plan: PaidPlanKey; interval: BillingInterval };

/**
 * When a subscriber's switch applies (Phase 6 slice 4). Up a plan, or from monthly to
 * yearly on the same plan: now, charging the prorated difference. Down a plan, or yearly
 * to monthly: at the end of the period paid for, so nothing paid for is lost. The plan
 * decides before the interval: Starter yearly to Pro monthly is up.
 */
export function changeKind(current: PlanChoice, target: PlanChoice): "now" | "period_end" | "same" {
  if (current.plan === target.plan && current.interval === target.interval) return "same";
  if (current.plan !== target.plan) {
    return RANK[target.plan] > RANK[current.plan] ? "now" : "period_end";
  }
  return target.interval === "yearly" ? "now" : "period_end";
}

/** Upgrade buttons are shown only for plans above the current one. */
export function isUpgrade(current: PlanKey, target: PlanKey): boolean {
  return RANK[target] > RANK[current];
}

export type CheckoutRefusal = "not_allowed" | "not_upgrade" | "subscribed" | "off";

export type SwitchRefusal =
  | "not_allowed"
  | "off"
  | "notSubscribed"
  | "paymentDue"
  | "ending"
  | "waiting"
  | "same";

/** Why a subscriber may not switch plan or interval, or null. */
export function switchRefusal(input: {
  canManage: boolean;
  billingOn: boolean;
  subscription: {
    status: SubscriptionStatus;
    cancelAtPeriodEnd: boolean;
    current: PlanChoice | null;
    /** An upgrade still waiting for its payment. */
    upgradeWaiting: boolean;
  } | null;
  target: PlanChoice;
}): SwitchRefusal | null {
  if (!input.canManage) return "not_allowed";
  if (!input.billingOn) return "off";
  const sub = input.subscription;
  if (sub?.status === "pending" || sub?.upgradeWaiting) return "waiting";
  if (!sub?.current) return "notSubscribed";
  if (sub.status === "past_due" || sub.status === "on_hold") return "paymentDue";
  if (sub.status !== "active") return "notSubscribed";
  if (sub.cancelAtPeriodEnd) return "ending";
  if (changeKind(sub.current, input.target) === "same") return "same";
  return null;
}

/**
 * Why a checkout may not start, or null. A person who already pays changes plan another
 * way (Phase 6 slice 4), never through a second checkout.
 */
export function checkoutRefusal(input: {
  canManage: boolean;
  billingOn: boolean;
  plan: PlanKey;
  subscriptionStatus: SubscriptionStatus | null;
  target: PaidPlanKey;
}): CheckoutRefusal | null {
  if (!input.canManage) return "not_allowed";
  if (!input.billingOn) return "off";
  if (!isUpgrade(input.plan, input.target)) return "not_upgrade";
  if (hasLiveSubscription(input.subscriptionStatus)) return "subscribed";
  return null;
}

export const BILLING_ERRORS = {
  not_allowed: "Only the workspace owner can change the plan.",
  not_upgrade: "That plan isn’t an upgrade from your current one.",
  subscribed: "You already have a subscription: switch plans on this page. Nothing was charged.",
  notSubscribed: "You don’t have a subscription to change. Nothing was charged.",
  paymentDue: "Your last payment didn’t go through. Update your card in Manage billing first.",
  ending: "Your plan is set to end. Keep it first, then switch.",
  same: "That’s already your plan.",
  waiting:
    "Your last change is waiting for its payment. Try again once it goes through; Indian cards and UPI can take up to 2 days.",
  notEnding: "Your plan isn’t set to end.",
  noSwitch: "No change is waiting for the end of this period.",
  off: "Paid plans aren’t on sale yet. Nothing was charged.",
  unavailable: "Couldn’t reach the payment provider. Nothing was charged; please try again.",
  noCustomer: "You don’t have a billing account yet.",
} as const;

export type BillingFailure = { ok: false; error: "unavailable" };
/** A change refused because another is still waiting for its payment ("busy"). */
export type ChangeFailure = { ok: false; error: "unavailable" | "busy" };
export type BillingLink = { ok: true; url: string } | BillingFailure;

/**
 * A verified webhook, reduced to what we act on: its id (one delivery of one event, the same
 * on every retry) and the subscription or payment it is about. `subject` is null for events
 * that change no plan; they are answered and dropped.
 */
export type BillingWebhook = {
  id: string;
  type: string;
  subject: { kind: "subscription" | "payment"; id: string } | null;
};

/** A switch waiting for the end of the period paid for. */
/**
 * A change waiting for the end of the period: a plan or interval, and the extra custom
 * domains it will have (Phase 6 slice 6; the same plan with fewer extras is a change too).
 */
export type ScheduledChange = PlanChoice & { at: Date; extraDomains: number };

/**
 * A subscription as the processor has it now. `planKey` (and `interval`) are null for a
 * product not ours; `scheduledChange` is null when none is waiting or it is to a product
 * not ours.
 */
export type ProviderSubscription = {
  subscriptionId: string;
  customerId: string;
  planKey: PaidPlanKey | null;
  interval: BillingInterval | null;
  status: SubscriptionStatus;
  currentPeriodEnd: Date | null;
  /** Ends at `currentPeriodEnd` instead of renewing. */
  cancelAtPeriodEnd: boolean;
  scheduledChange: ScheduledChange | null;
  /** Extra custom domains paid for (the add-on's quantity; Phase 6 slice 6). */
  extraDomains: number;
};

/**
 * Our webhook endpoint as the processor has it (Phase 6 slice 5). `eventTypes` null means
 * every event is sent.
 */
export type WebhookEndpoint = { disabled: boolean; eventTypes: readonly string[] | null };

/**
 * The events the endpoint must send for plans to stay right (the webhook re-reads the
 * subscription on each): every change of a subscription, how its payments end, refunds and
 * disputes. Dodo's names (its WebhookEventType).
 */
export const NEEDED_BILLING_EVENTS = [
  "subscription.active",
  "subscription.renewed",
  "subscription.on_hold",
  "subscription.past_due",
  "subscription.paused",
  "subscription.unpaused",
  "subscription.cancelled",
  "subscription.failed",
  "subscription.expired",
  "subscription.plan_changed",
  "subscription.updated",
  "payment.succeeded",
  "payment.failed",
  "payment.cancelled",
  "refund.succeeded",
  "dispute.opened",
  "dispute.lost",
] as const;

/** What is wrong with the endpoint, or null when it sends everything we need. */
export function endpointProblem(
  endpoint: WebhookEndpoint | null,
): { kind: "missing" } | { kind: "disabled" } | { kind: "events"; missing: string[] } | null {
  if (!endpoint) return { kind: "missing" };
  if (endpoint.disabled) return { kind: "disabled" };
  // Dodo sends every event when no filter is set.
  if (!endpoint.eventTypes || endpoint.eventTypes.length === 0) return null;
  const sent = new Set(endpoint.eventTypes);
  const missing = NEEDED_BILLING_EVENTS.filter((type) => !sent.has(type));
  return missing.length > 0 ? { kind: "events", missing } : null;
}

/** What switching now costs, in the currency's smallest unit, before tax is known. */
export type ChangePreview = { ok: true; amount: number; currency: string } | ChangeFailure;

export interface BillingProvider {
  /** Stored in our tables' `provider` column. */
  readonly name: string;
  createCustomer(input: {
    userId: string;
    email: string;
    name: string;
  }): Promise<{ ok: true; customerId: string } | BillingFailure>;
  createCheckout(input: {
    userId: string;
    customerId: string;
    plan: PaidPlanKey;
    interval: BillingInterval;
    returnUrl: string;
    cancelUrl: string;
  }): Promise<BillingLink>;
  createPortal(input: { customerId: string; returnUrl: string }): Promise<BillingLink>;
  /** Checks the signature on the raw body; null when it fails or the body is not an event. */
  verifyWebhook(rawBody: string, headers: Headers): BillingWebhook | null;
  /** Read again for every event, so the order events arrive in never matters. */
  getSubscription(
    subscriptionId: string,
  ): Promise<{ ok: true; subscription: ProviderSubscription } | BillingFailure>;
  /** The subscription a payment was for (refunds and disputes name only the payment). */
  subscriptionOfPayment(
    paymentId: string,
  ): Promise<{ ok: true; subscriptionId: string | null } | BillingFailure>;
  /** What switching now would charge (Phase 6 slice 4). */
  previewChange(subscriptionId: string, target: PlanChoice): Promise<ChangePreview>;
  /**
   * Switches now (charging the prorated difference; the processor moves the plan only once
   * that payment succeeds) or at the end of the period (moving whatever the payment does).
   * `paymentId` is the payment a switch now waits for, if any.
   */
  changePlan(
    subscriptionId: string,
    target: PlanChoice,
    when: "now" | "period_end",
  ): Promise<{ ok: true; paymentId: string | null } | ChangeFailure>;
  /** Drops a switch waiting for the end of the period. */
  cancelScheduledChange(subscriptionId: string): Promise<{ ok: true } | ChangeFailure>;
  /**
   * Sets the number of extra custom domains (Phase 6 slice 6): more now (monthly: free
   * until the renewal; yearly: the prorated part charged now, given once paid), fewer at
   * the end of the period. The plan and interval stay.
   */
  setExtraDomains(
    subscriptionId: string,
    extras: number,
    when: "now" | "period_end",
  ): Promise<{ ok: true; paymentId: string | null } | ChangeFailure>;
  /** What adding extras now would charge (nothing on a monthly plan). */
  previewExtraDomains(subscriptionId: string, extras: number): Promise<ChangePreview>;
  /** Undoes a cancel set for the end of the period: the plan renews again. */
  resume(subscriptionId: string): Promise<{ ok: true } | ChangeFailure>;
  /** Where a payment stands, to settle an upgrade waiting for it. */
  paymentOutcome(
    paymentId: string,
  ): Promise<{ ok: true; outcome: PaymentOutcome } | BillingFailure>;
  /**
   * A customer's subscriptions, newest first: the regular check (slice 5) finds a checkout
   * whose webhook never came.
   */
  subscriptionsOf(
    customerId: string,
  ): Promise<{ ok: true; subscriptionIds: string[] } | BillingFailure>;
  /** Our webhook endpoint at this URL, or null when the processor has none. */
  webhookEndpoint(
    url: string,
  ): Promise<{ ok: true; endpoint: WebhookEndpoint | null } | BillingFailure>;
}
