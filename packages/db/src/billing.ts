import {
  type BillingInterval,
  type Entitlement,
  hasLiveSubscription,
  type PaidPlanKey,
  type PendingUpgrade,
  type PlanChoice,
  readInterval,
  readPaidPlan,
  readSubscriptionPlan,
  readSubscriptionStatus,
  type ScheduledChange,
  type SubscriptionPlan,
  type SubscriptionStatus,
} from "@papertwig/core/billing";
import { and, asc, eq, gt, isNull, lt, notInArray, or, sql } from "drizzle-orm";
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

/** The subscription columns a plan is decided from (core planOf), for joins. */
export const entitlementColumns = {
  planKey: subscription.planKey,
  status: subscription.status,
  statusSince: subscription.statusSince,
  paymentFailedAt: subscription.paymentFailedAt,
  pendingPlanKey: subscription.pendingPlanKey,
  pendingInterval: subscription.pendingInterval,
  pendingSince: subscription.pendingSince,
};

/** Those columns; all null from a left join without a subscription. */
export type EntitlementRow = {
  planKey: string | null;
  status: string | null;
  statusSince: Date | null;
  paymentFailedAt: Date | null;
  pendingPlanKey: string | null;
  pendingInterval: string | null;
  pendingSince: Date | null;
};

/** A row's entitlement, or null when there is none or it holds values not ours (Free). */
export function entitlementOf(row: EntitlementRow): Entitlement | null {
  if (!row.planKey || !row.status || !row.statusSince) return null;
  const read = readSubscriptionPlan(row.planKey, row.status);
  if (!read) return null;
  const plan = readPaidPlan(row.pendingPlanKey);
  const interval = readInterval(row.pendingInterval);
  return {
    ...read,
    statusSince: row.statusSince,
    paymentFailedAt: row.paymentFailedAt,
    pendingUpgrade:
      plan && interval && row.pendingSince ? { plan, interval, since: row.pendingSince } : null,
  };
}

/** What the Plan page shows and a switch checks (Phase 6 slice 4). */
export type SubscriptionDetails = {
  providerSubscriptionId: string;
  status: SubscriptionStatus;
  /** Null for a plan or interval not ours, or a row saved before slice 4. */
  current: PlanChoice | null;
  /** The plan, even when the interval is not known yet. */
  planKey: PaidPlanKey;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  scheduledChange: ScheduledChange | null;
  /** Extra custom domains paid for (Phase 6 slice 6). */
  extraDomains: number;
  /** Extra seats paid for (Phase 6b slice 4). */
  extraSeats: number;
  /** What decides the plan now (core planOf, activeUpgrade, graceEnd). */
  entitlement: Entitlement;
  /** The last upgrade whose payment failed. */
  upgradeFailed: { plan: PaidPlanKey; at: Date } | null;
};

export async function getSubscriptionDetails(
  userId: string,
  db: Db | Tx,
): Promise<SubscriptionDetails | null> {
  const [row] = await db.select().from(subscription).where(eq(subscription.userId, userId));
  if (!row) return null;
  const read = readSubscriptionPlan(row.planKey, row.status);
  const entitlement = entitlementOf(row);
  if (!read || !entitlement) return null;
  const interval = readInterval(row.interval);
  const failedPlan = readPaidPlan(row.upgradeFailedPlanKey);
  const scheduledPlan = readPaidPlan(row.scheduledPlanKey);
  const scheduledInterval = readInterval(row.scheduledInterval);
  return {
    providerSubscriptionId: row.providerSubscriptionId,
    status: read.status,
    planKey: read.planKey,
    current: interval ? { plan: read.planKey, interval } : null,
    currentPeriodEnd: row.currentPeriodEnd,
    cancelAtPeriodEnd: row.cancelAtPeriodEnd,
    scheduledChange:
      scheduledPlan && scheduledInterval && row.scheduledAt
        ? {
            plan: scheduledPlan,
            interval: scheduledInterval,
            at: row.scheduledAt,
            extraDomains: row.scheduledExtraDomains ?? 0,
            extraSeats: row.scheduledExtraSeats ?? 0,
          }
        : null,
    extraDomains: row.extraDomains,
    extraSeats: row.extraSeats,
    entitlement,
    upgradeFailed:
      failedPlan && row.upgradeFailedAt ? { plan: failedPlan, at: row.upgradeFailedAt } : null,
  };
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
  interval: BillingInterval | null;
  status: SubscriptionStatus;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  scheduledChange: ScheduledChange | null;
  /** Extra custom domains paid for (Phase 6 slice 6). */
  extraDomains: number;
  /** Extra seats paid for (Phase 6b slice 4). */
  extraSeats: number;
};

/** What becomes of an upgrade waiting for its payment (core settleUpgrade). */
export type UpgradeSettlement = "keep" | "clear" | "failed";

const FAILING: readonly SubscriptionStatus[] = ["past_due", "on_hold"];

/**
 * Saves the provider's current state of a subscription as the person's. A subscription that
 * has ended never replaces a different one that can still charge: a late event about an old
 * subscription, after the person subscribed again, leaves the new one ("kept").
 *
 * Kept from the row: when the status last changed, and the first failed payment (set on
 * past due or on hold, kept through a later end, cleared once active again). A different
 * subscription starts afresh. `upgrade` settles an upgrade waiting for its payment: "failed"
 * drops it and notes it for the Plan page.
 *
 * "unchanged" when the row already holds exactly this (nothing is written): the regular
 * check (slice 5) counts anything else as an event that never arrived.
 */
export async function saveSubscription(
  tx: Tx,
  userId: string,
  state: SubscriptionState,
  upgrade: UpgradeSettlement = "keep",
): Promise<"saved" | "unchanged" | "kept"> {
  const [current] = await tx
    .select()
    .from(subscription)
    .where(eq(subscription.userId, userId))
    .for("update");
  const same = current?.providerSubscriptionId === state.providerSubscriptionId;
  if (current && !same) {
    const live = hasLiveSubscription(readSubscriptionStatus(current.status));
    if (live && !hasLiveSubscription(state.status)) {
      return "kept";
    }
  }
  const now = new Date();
  const failedBefore = same ? (current?.paymentFailedAt ?? null) : null;
  const failing = FAILING.includes(state.status);
  const { scheduledChange, ...rest } = state;
  const failedPlan =
    same && upgrade === "failed" ? readPaidPlan(current?.pendingPlanKey ?? null) : null;
  const row = {
    ...rest,
    scheduledPlanKey: scheduledChange?.plan ?? null,
    scheduledInterval: scheduledChange?.interval ?? null,
    scheduledAt: scheduledChange?.at ?? null,
    scheduledExtraDomains: scheduledChange?.extraDomains ?? null,
    scheduledExtraSeats: scheduledChange?.extraSeats ?? null,
    statusSince: same && current?.status === state.status ? current.statusSince : now,
    paymentFailedAt:
      state.status === "active" ? null : failing ? (failedBefore ?? now) : failedBefore,
    ...(same && upgrade === "keep"
      ? {}
      : {
          pendingPlanKey: null,
          pendingInterval: null,
          pendingPaymentId: null,
          pendingSince: null,
        }),
    ...(failedPlan
      ? { upgradeFailedPlanKey: failedPlan, upgradeFailedAt: now }
      : same
        ? {}
        : { upgradeFailedPlanKey: null, upgradeFailedAt: null }),
  };
  if (current && same && sameValues(current, row)) return "unchanged";
  await tx
    .insert(subscription)
    .values({ userId, ...row })
    .onConflictDoUpdate({
      target: subscription.userId,
      set: { ...row, updatedAt: now },
    });
  return "saved";
}

/** Whether the row already holds every value about to be written. */
function sameValues(current: Record<string, unknown>, next: Record<string, unknown>): boolean {
  return Object.entries(next).every(([key, value]) => {
    const was = current[key];
    if (value instanceof Date && was instanceof Date) return value.getTime() === was.getTime();
    return value === was;
  });
}

/** The upgrade a person's subscription is waiting on, with that subscription's id. */
export async function pendingUpgradeOf(
  tx: Tx,
  userId: string,
): Promise<(PendingUpgrade & { providerSubscriptionId: string }) | null> {
  const [row] = await tx
    .select({
      providerSubscriptionId: subscription.providerSubscriptionId,
      plan: subscription.pendingPlanKey,
      interval: subscription.pendingInterval,
      paymentId: subscription.pendingPaymentId,
      since: subscription.pendingSince,
    })
    .from(subscription)
    .where(eq(subscription.userId, userId));
  const plan = readPaidPlan(row?.plan ?? null);
  const interval = readInterval(row?.interval ?? null);
  if (!row || !plan || !interval || !row.paymentId || !row.since) return null;
  return {
    providerSubscriptionId: row.providerSubscriptionId,
    plan,
    interval,
    paymentId: row.paymentId,
    since: row.since,
  };
}

/**
 * Records an upgrade switched to now that waits for its payment: the plan is given from
 * here (core planOf) until it is settled. Replaces a failed upgrade's note. Found by the
 * provider's subscription id, which the session's own subscription gave.
 */
export async function markPendingUpgrade(
  tx: Tx,
  provider: string,
  providerSubscriptionId: string,
  pending: PendingUpgrade,
): Promise<void> {
  await tx
    .update(subscription)
    .set({
      pendingPlanKey: pending.plan,
      pendingInterval: pending.interval,
      pendingPaymentId: pending.paymentId,
      pendingSince: pending.since,
      upgradeFailedPlanKey: null,
      upgradeFailedAt: null,
    })
    .where(
      and(
        eq(subscription.provider, provider),
        eq(subscription.providerSubscriptionId, providerSubscriptionId),
      ),
    );
}

// The regular check against the provider (Phase 6 slice 5): a few rows at a time, the ones
// looked at longest ago first, each found again by the provider's id.

const ENDED: readonly SubscriptionStatus[] = ["cancelled", "failed", "expired"];
/** Ended subscriptions are still checked this long: a week's grace, refunds, a late event. */
const ENDED_CHECK_MS = 7 * 24 * 3600_000;
/** A checkout's own webhook gets this long before the check looks for it. */
const CHECKOUT_GRACE_MS = 15 * 60_000;
/** Customers without a subscription are looked for this long, then given up on. */
const CHECKOUT_LOOK_MS = 7 * 24 * 3600_000;

/**
 * Subscriptions to compare with the provider, upgrades waiting for their payment first, then
 * those checked longest ago: every one that can still charge, and ended ones for a week.
 */
export async function subscriptionsToCheck(
  db: Db,
  provider: string,
  now: Date,
  limit: number,
): Promise<string[]> {
  const rows = await db
    .select({ id: subscription.providerSubscriptionId })
    .from(subscription)
    .where(
      and(
        eq(subscription.provider, provider),
        or(
          notInArray(subscription.status, [...ENDED]),
          gt(subscription.statusSince, new Date(now.getTime() - ENDED_CHECK_MS)),
        ),
      ),
    )
    .orderBy(
      sql`${subscription.pendingSince} is null`,
      sql`${subscription.checkedAt} asc nulls first`,
      asc(subscription.providerSubscriptionId),
    )
    .limit(limit);
  return rows.map((r) => r.id);
}

/**
 * Customers made for a checkout in the last week (and over 15 minutes ago) with no
 * subscription saved, checked longest ago first: a checkout whose webhook never came.
 */
export async function customersToCheck(
  db: Db,
  provider: string,
  now: Date,
  limit: number,
): Promise<string[]> {
  const rows = await db
    .select({ id: billingCustomer.providerCustomerId })
    .from(billingCustomer)
    .leftJoin(subscription, eq(subscription.userId, billingCustomer.userId))
    .where(
      and(
        eq(billingCustomer.provider, provider),
        isNull(subscription.userId),
        gt(billingCustomer.createdAt, new Date(now.getTime() - CHECKOUT_LOOK_MS)),
        lt(billingCustomer.createdAt, new Date(now.getTime() - CHECKOUT_GRACE_MS)),
      ),
    )
    .orderBy(
      sql`${billingCustomer.checkedAt} asc nulls first`,
      asc(billingCustomer.providerCustomerId),
    )
    .limit(limit);
  return rows.map((r) => r.id);
}

/** Notes when the check last looked at a subscription or a customer. */
export async function markChecked(
  db: Db,
  provider: string,
  target: { subscriptionId: string } | { customerId: string },
  at: Date,
): Promise<void> {
  if ("subscriptionId" in target) {
    await db
      .update(subscription)
      .set({ checkedAt: at })
      .where(
        and(
          eq(subscription.provider, provider),
          eq(subscription.providerSubscriptionId, target.subscriptionId),
        ),
      );
    return;
  }
  await db
    .update(billingCustomer)
    .set({ checkedAt: at })
    .where(
      and(
        eq(billingCustomer.provider, provider),
        eq(billingCustomer.providerCustomerId, target.customerId),
      ),
    );
}
