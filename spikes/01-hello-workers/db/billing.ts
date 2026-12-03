import { eq, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import type { BillingEvent, SubscriptionChange } from "../lib/billing/provider.ts";
import { organization } from "./auth-schema.ts";
import type { Db } from "./pings.ts";
import { billingEvent, type Subscription, subscription } from "./schema.ts";

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

// Global: an event has no workspace until it is verified and resolved. Returns false when
// this provider event was already stored (replay, retry or a concurrent duplicate; the
// unique index makes the second insert wait for the first transaction, then skip).
export async function insertBillingEvent(db: Db | Tx, provider: string, e: BillingEvent): Promise<boolean> {
  const rows = await db
    .insert(billingEvent)
    .values({ id: uuidv7(), provider, eventId: e.eventId, type: e.type, eventTs: e.occurredAt })
    .onConflictDoNothing({ target: [billingEvent.provider, billingEvent.eventId] })
    .returning({ id: billingEvent.id });
  return rows.length > 0;
}

// Global lookup, used only to check a workspace named in verified event metadata exists.
export async function workspaceExists(db: Db | Tx, workspaceId: string): Promise<boolean> {
  const rows = await db.select({ id: organization.id }).from(organization).where(eq(organization.id, workspaceId)).limit(1);
  return rows.length > 0;
}

// Applies the change only if it is newer than the last applied event. Returns false when
// stale (an older event arriving late, or one with the same timestamp).
export async function upsertSubscription(workspaceId: string, db: Db | Tx, provider: string, c: SubscriptionChange, occurredAt: Date): Promise<boolean> {
  const fields = {
    provider,
    providerCustomerId: c.customerId,
    providerSubscriptionId: c.subscriptionId,
    status: c.status,
    currentPeriodEnd: c.currentPeriodEnd,
    lastEventAt: occurredAt,
  };
  const rows = await db
    .insert(subscription)
    .values({ id: uuidv7(), workspaceId, ...fields })
    .onConflictDoUpdate({
      target: subscription.workspaceId,
      set: { ...fields, updatedAt: sql`now()` },
      setWhere: sql`${subscription.lastEventAt} < excluded.last_event_at`,
    })
    .returning({ id: subscription.id });
  return rows.length > 0;
}

export async function getSubscription(workspaceId: string, db: Db | Tx): Promise<Subscription | null> {
  const rows = await db.select().from(subscription).where(eq(subscription.workspaceId, workspaceId)).limit(1);
  return rows[0] ?? null;
}
