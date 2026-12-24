import type { UsageMetric } from "@papertwig/core";
import { and, eq, sql } from "drizzle-orm";
import { accountUsed } from "./account.ts";
import type { Db } from "./outbox.ts";
import { usageCounter } from "./schema/usage.ts";
import type { WorkspaceId } from "./tenant.ts";

// Tenant repository for monthly usage. Each thing is added in the same transaction as what
// it counts, so a retry cannot count twice. No plan limits emails (owner, 2026-12-24), so
// they aren't counted; older rows may still say `emails`.

type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/**
 * The month's responses of the workspace's whole account (all of the owner's
 * workspaces; Phase 6b slice 1): what the plan's limit is compared with.
 */
export async function accountMonth(
  workspaceId: WorkspaceId,
  db: Db | Tx,
  metric: "responses",
  period: string,
): Promise<number> {
  return accountUsed(db, workspaceId, metric, period);
}

// A month with no row has used nothing.
export async function getUsage(
  workspaceId: WorkspaceId,
  db: Db | Tx,
  metric: UsageMetric,
  period: string,
): Promise<number> {
  const [row] = await db
    .select({ count: usageCounter.count })
    .from(usageCounter)
    .where(
      and(
        eq(usageCounter.workspaceId, workspaceId),
        eq(usageCounter.metric, metric),
        eq(usageCounter.period, period),
      ),
    );
  return row?.count ?? 0;
}

// Adds in one statement, so concurrent calls never lose a count. Returns the new total.
export async function addUsage(
  workspaceId: WorkspaceId,
  db: Db | Tx,
  metric: UsageMetric,
  period: string,
  amount = 1,
): Promise<number> {
  if (!Number.isSafeInteger(amount) || amount < 1) throw new RangeError("amount must be ≥ 1");
  const [row] = await db
    .insert(usageCounter)
    .values({ workspaceId, metric, period, count: amount })
    .onConflictDoUpdate({
      target: [usageCounter.workspaceId, usageCounter.metric, usageCounter.period],
      set: { count: sql`${usageCounter.count} + ${amount}`, updatedAt: new Date() },
    })
    .returning({ count: usageCounter.count });
  if (!row) throw new Error("Usage upsert returned no row");
  return row.count;
}
