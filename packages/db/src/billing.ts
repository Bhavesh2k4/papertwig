import {
  hasLiveSubscription,
  type PaidPlanKey,
  readSubscriptionPlan,
  readSubscriptionStatus,
  type SubscriptionPlan,
  type SubscriptionStatus,
} from "@papertwig/core/billing";
import { and, eq, sql } from "drizzle-orm";
import type { Db, Tx } from "./outbox.ts";
import { billingCustomer, billingEvent, subscription } from "./schema/billing.ts";

// Billing rows belong to a person, not a workspace (owner, 2026-12-16): the account pays and
// every workspace it owns has its plan. `userId` always comes from the session, never from a
// request. The provider's ids are stored, never taken from a request either.

export type BillingCustomer = { provider: string; providerCustomerId: string };

export async function getBillingCustomer(
  userId: string,
  db: Db | Tx,
): Promise<BillingCustomer | null> {
  const [row] = await db
    .select({
      provider: billingCustomer.provider,
      providerCustomerId: billingCustomer.providerCustomerId,
    })
    .from(billingCustomer)
    .where(eq(billingCustomer.userId, userId));
  return row ?? null;
}

/**
 * Keeps the first customer saved for the person and returns it. Two checkouts started at
 * once may each make a customer at the provider; only one is kept, and the other is never
 * used (it has no subscription and costs nothing).
 */
export async function saveBillingCustomer(
  userId: string,
  db: Db,
  customer: BillingCustomer,
): Promise<BillingCustomer> {
  await db
    .insert(billingCustomer)
    .values({ userId, ...customer })
    .onConflictDoNothing({ target: billingCustomer.userId });
  const saved = await getBillingCustomer(userId, db);
  if (!saved) throw new Error("billing customer was not saved");
  return saved;
}

export async function getSubscriptionPlan(
  userId: string,
  db: Db | Tx,
): Promise<SubscriptionPlan | null> {
  const [row] = await db
    .select({ planKey: subscription.planKey, status: subscription.status })
    .from(subscription)
    .where(eq(subscription.userId, userId));
  return row ? readSubscriptionPlan(row.planKey, row.status) : null;
}

// Webhooks (Phase 6 slice 2). One transaction per event: record it, lock its subscription,
// read the subscription again from the provider and save it (apps/app/lib/billing/webhook.ts).

/** Records a webhook event; false when it was handled before (a retry or a replay). */
export async function recordBillingEvent(
  tx: Tx,
  event: { provider: string; eventId: string; type: string },
): Promise<boolean> {
  const rows = await tx
    .insert(billingEvent)
    .values(event)
    .onConflictDoNothing()
    .returning({ eventId: billingEvent.eventId });
  return rows.length > 0;
}

/** Holds every other event about this subscription until the transaction ends. */
export async function lockProviderSubscription(
  tx: Tx,
  provider: string,
  providerSubscriptionId: string,
): Promise<void> {
  await tx.execute(
    sql`select pg_advisory_xact_lock(hashtextextended(${`billing.subscription:${provider}:${providerSubscriptionId}`}, 0))`,
  );
}

/** The person a provider's customer belongs to, or null for a customer we did not make. */
export async function userOfBillingCustomer(
  tx: Tx,
  provider: string,
  providerCustomerId: string,
): Promise<string | null> {
  const [row] = await tx
    .select({ userId: billingCustomer.userId })
    .from(billingCustomer)
    .where(
      and(
        eq(billingCustomer.provider, provider),
        eq(billingCustomer.providerCustomerId, providerCustomerId),
      ),
    );
  return row?.userId ?? null;
}

export type SubscriptionState = {
  provider: string;
  providerCustomerId: string;
  providerSubscriptionId: string;
  planKey: PaidPlanKey;
  status: SubscriptionStatus;
  currentPeriodEnd: Date | null;
};

/**
 * Saves the provider's current state of a subscription as the person's. A subscription that
 * has ended never replaces a different one that can still charge: a late event about an old
 * subscription, after the person subscribed again, leaves the new one ("kept").
 */
export async function saveSubscription(
  tx: Tx,
  userId: string,
  state: SubscriptionState,
): Promise<"saved" | "kept"> {
  const [current] = await tx
    .select({ id: subscription.providerSubscriptionId, status: subscription.status })
    .from(subscription)
    .where(eq(subscription.userId, userId))
    .for("update");
  if (current && current.id !== state.providerSubscriptionId) {
    const live = hasLiveSubscription(readSubscriptionStatus(current.status));
    if (live && !hasLiveSubscription(state.status)) {
      return "kept";
    }
  }
  await tx
    .insert(subscription)
    .values({ userId, ...state })
    .onConflictDoUpdate({
      target: subscription.userId,
      set: { ...state, updatedAt: new Date() },
    });
  return "saved";
}
