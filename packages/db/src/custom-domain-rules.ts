import { PLANS } from "@papertwig/core";
import { domainAllowance } from "@papertwig/core/custom-domain";
import { and, count, ne, type SQL, sql } from "drizzle-orm";
import { inAccountOf } from "./account.ts";
import type { Db, Tx } from "./outbox.ts";
import { customDomain } from "./schema/custom-domain.ts";
import { workspaceBilling } from "./workspace.ts";

// A workspace's custom domain slots (Phase 6 slice 6), shared by the dashboard's repository
// (custom-domain.ts, workspace from the session) and the jobs Worker's check
// (custom-domain-check.ts, workspace from the stored row). Slots are the account's: all of
// the owner's workspaces share the plan's domains (Phase 6b slice 1).

/**
 * Custom domains the account may have connected and projects it may have live, from its
 * plan (plans.ts) and the extra domains it pays for, with how many are connected now.
 */
export async function domainLimits(
  db: Db | Tx,
  workspaceId: string,
): Promise<{ allowance: number; projects: number; included: number; connected: number }> {
  const billing = await workspaceBilling(db, workspaceId);
  const plan = PLANS[billing.plan];
  const extras = billing.extraDomains;
  return {
    allowance: domainAllowance(plan.limits.customDomains, extras, plan.extraDomainPrice !== null),
    projects: plan.limits.projects,
    included: plan.limits.customDomains,
    connected: await connectedCount(db, workspaceId),
  };
}

/** Domains of the account that are not paused (they take the plan's slots). */
export async function connectedCount(
  db: Db | Tx,
  workspaceId: string,
  before?: SQL,
): Promise<number> {
  const [row] = await db
    .select({ n: count() })
    .from(customDomain)
    .where(
      and(
        inAccountOf(customDomain.workspaceId, workspaceId),
        ne(customDomain.status, "paused"),
        before,
      ),
    );
  return row?.n ?? 0;
}

/** How many of the account's not-paused domains were added before this one. */
export function olderConnected(
  db: Db | Tx,
  workspaceId: string,
  row: { id: string; createdAt: Date },
): Promise<number> {
  return connectedCount(
    db,
    workspaceId,
    sql`(${customDomain.createdAt}, ${customDomain.id}) < (${row.createdAt}, ${row.id})`,
  );
}

// drizzle wraps the pg error; look through `cause` for Postgres's unique_violation.
export function isViolation(err: unknown, constraint: string): boolean {
  for (let e: unknown = err; e instanceof Error; e = e.cause) {
    const pg = e as Error & { code?: unknown; constraint?: unknown };
    if (pg.code === "23505" && pg.constraint === constraint) return true;
  }
  return false;
}
