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

// An active subscription gives its plan, and so does one past due: the processor is still
// retrying a failed renewal inside its grace window (owner, 2026-12-16). On hold, after
// that window, is Free at once, deleting nothing; the Plan page asks for a new card (owner,
// Phase 6 slice 4: the processor's past-due window is the grace).
const ENTITLED: readonly SubscriptionStatus[] = ["active", "past_due"];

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

/** The plan a subscription gives while active, otherwise Free. */
export function planOf(subscription: SubscriptionPlan | null): PlanKey {
  return subscription && ENTITLED.includes(subscription.status) ? subscription.planKey : "free";
}

/** True while the person has a subscription that can still charge them. */
export function hasLiveSubscription(status: SubscriptionStatus | null): boolean {
  return status !== null && LIVE.includes(status);
}

const RANK: Readonly<Record<PlanKey, number>> = { free: 0, starter: 1, pro: 2 };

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
  | "same";

/** Why a subscriber may not switch plan or interval, or null. */
export function switchRefusal(input: {
  canManage: boolean;
  billingOn: boolean;
  subscription: {
    status: SubscriptionStatus;
    cancelAtPeriodEnd: boolean;
    current: PlanChoice | null;
  } | null;
  target: PlanChoice;
}): SwitchRefusal | null {
  if (!input.canManage) return "not_allowed";
  if (!input.billingOn) return "off";
  const sub = input.subscription;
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
  notEnding: "Your plan isn’t set to end.",
  noSwitch: "No change is waiting for the end of this period.",
  off: "Paid plans aren’t on sale yet. Nothing was charged.",
  unavailable: "Couldn’t reach the payment provider. Nothing was charged; please try again.",
  noCustomer: "You don’t have a billing account yet.",
} as const;

export type BillingFailure = { ok: false; error: "unavailable" };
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
export type ScheduledChange = PlanChoice & { at: Date };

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
};

/** What switching now costs, in the currency's smallest unit, before tax is known. */
export type ChangePreview = { ok: true; amount: number; currency: string } | BillingFailure;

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
  /** Switches now (charging the prorated difference) or at the end of the period. */
  changePlan(
    subscriptionId: string,
    target: PlanChoice,
    when: "now" | "period_end",
  ): Promise<{ ok: true } | BillingFailure>;
  /** Drops a switch waiting for the end of the period. */
  cancelScheduledChange(subscriptionId: string): Promise<{ ok: true } | BillingFailure>;
  /** Undoes a cancel set for the end of the period: the plan renews again. */
  resume(subscriptionId: string): Promise<{ ok: true } | BillingFailure>;
}
