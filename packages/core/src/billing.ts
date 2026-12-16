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
// that window, is Free until Phase 6 slice 4 decides grace.
const ENTITLED: readonly SubscriptionStatus[] = ["active", "past_due"];

// Still able to charge: a second checkout would bill the customer twice.
const LIVE: readonly SubscriptionStatus[] = ["pending", "active", "past_due", "on_hold", "paused"];

export type SubscriptionPlan = { planKey: PaidPlanKey; status: SubscriptionStatus };

/** A stored status, or null if it is not one of ours. */
export function readSubscriptionStatus(status: string): SubscriptionStatus | null {
  return SUBSCRIPTION_STATUSES.find((s) => s === status) ?? null;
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

/** Upgrade buttons are shown only for plans above the current one. */
export function isUpgrade(current: PlanKey, target: PlanKey): boolean {
  return RANK[target] > RANK[current];
}

export type CheckoutRefusal = "not_allowed" | "not_upgrade" | "subscribed" | "off";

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
  subscribed:
    "You already have a subscription. Moving between paid plans opens soon; nothing was charged.",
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

/** A subscription as the processor has it now. `planKey` is null for a product not ours. */
export type ProviderSubscription = {
  subscriptionId: string;
  customerId: string;
  planKey: PaidPlanKey | null;
  status: SubscriptionStatus;
  currentPeriodEnd: Date | null;
};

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
}
