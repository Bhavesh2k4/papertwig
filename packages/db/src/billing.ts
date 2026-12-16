import { readSubscriptionPlan, type SubscriptionPlan } from "@papertwig/core/billing";
import { eq } from "drizzle-orm";
import type { Db, Tx } from "./outbox.ts";
import { billingCustomer, subscription } from "./schema/billing.ts";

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
