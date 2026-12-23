import { PLANS, type PlanKey } from "@papertwig/core/plans";
import { sql } from "drizzle-orm";
import { inAccountOf } from "./account.ts";
import type { Db, Tx } from "./outbox.ts";
import { submission } from "./schema/submission.ts";

// How many responses an account has locked (submission `over_quota`: past a month's limit),
// and whether that is as many as its plan keeps (Phase 9 slice 5; owner, 2026-12-24). Then
// every form of the account stops accepting responses. Nothing stores that state, so forms
// open again by themselves the moment an upgrade unlocks some.
//
// Not a tenant repository: the limit is the account's. The workspace comes from the resolved
// host or session, and only a number leaves here.

export type LockedResponses = { locked: number; stopped: boolean };

/** Counts no further than the plan keeps, so a public page view stays cheap. */
export async function lockedResponses(
  db: Db | Tx,
  workspaceId: string,
  plan: PlanKey,
): Promise<LockedResponses> {
  const most = PLANS[plan].limits.lockedResponses;
  const locked = await countLocked(db, workspaceId, most);
  return { locked, stopped: locked >= most };
}

/** The account's locked responses, counting no further than `most`. */
export async function countLocked(db: Db | Tx, workspaceId: string, most: number): Promise<number> {
  const result = await db.execute<{ n: number }>(sql`
    select count(*)::int as n from (
      select 1 from ${submission}
      where ${submission.status} = 'over_quota'
        and ${inAccountOf(submission.workspaceId, workspaceId)}
      limit ${most}
    ) as locked`);
  return result.rows[0]?.n ?? 0;
}
