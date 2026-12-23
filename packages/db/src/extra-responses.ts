import { currentPeriod, locksExtra, PLANS, type PlanKey } from "@papertwig/core/plans";
import { sql } from "drizzle-orm";
import { accountUsed, inAccountOf } from "./account.ts";
import type { Db, Tx } from "./outbox.ts";
import { submission } from "./schema/submission.ts";

// How many responses an account has past its plan's monthly limit, and whether that is as many
// as the plan takes (Phase 9 slice 5; owner, 2026-12-24). Then every form of the account stops
// accepting responses. On a plan with a larger one above it they are locked (submission
// `over_quota`), counted over all months; on the largest they show, and this month's count.
// Nothing stores that state, so forms open again by themselves: after an upgrade, or on the
// largest plan in a new month.
//
// Not a tenant repository: the limit is the account's. The workspace comes from the resolved
// host or session, and only a number leaves here.

export type ExtraResponses = { extra: number; stopped: boolean };

/** Locked ones are counted no further than the plan takes, so a public page view stays cheap. */
export async function extraResponses(
  db: Db | Tx,
  workspaceId: string,
  plan: PlanKey,
  now = new Date(),
): Promise<ExtraResponses> {
  const { responses, extraResponses: most } = PLANS[plan].limits;
  const extra = locksExtra(plan)
    ? await countLocked(db, workspaceId, most)
    : Math.max(
        0,
        (await accountUsed(db, workspaceId, "responses", currentPeriod(now))) - responses,
      );
  return { extra, stopped: extra >= most };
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
