import { currentPeriod, locksExtra, PLANS } from "@papertwig/core/plans";
import {
  noticeJobId,
  noticeLevel,
  type ResponsesNoticeLevel,
  type ResponsesNoticePayload,
} from "@papertwig/core/usage-notice";
import { sql } from "drizzle-orm";
import { ownerOf } from "./account.ts";
import { type Db, insertOutboxOnce } from "./outbox.ts";
import { submission } from "./schema/submission.ts";
import { accountUsage } from "./schema/usage.ts";
import { userPlans } from "./workspace.ts";

// The owners' emails about their responses (Phase 9 slice 5; owner, 2026-12-24): at 80% and
// 100% of the month's, and when so many are past it that their forms stopped accepting more.
// For the jobs Worker's hourly check. Not a tenant repository: it looks at every account, and
// each notice's workspace comes from the owner's own memberships, never from input.

const plans = Object.values(PLANS);
/** Below these nobody is near any plan's limit, so no plan is looked up. */
const NEAREST = Math.min(...plans.map((p) => p.limits.responses)) * 0.8;
const NEAREST_LOCKED = Math.min(...plans.map((p) => p.limits.extraResponses));

type Account = {
  user_id: string;
  workspace_id: string;
  used: number;
  locked: number;
  last_locked: string | null;
};

/**
 * One `usage.responses_notice` row per account, plan and level reached, sealed with `key`, on
 * the account's first workspace. Row ids are fixed, so each email goes once: 80% and 100%
 * once a month, and "stopped" once for as long as the forms stay stopped (its month is the
 * newest locked response's, and none can arrive meanwhile; on the largest plan, which counts
 * the month's own extra ones, this one). Returns the new rows' ids.
 */
export async function queueResponsesNotices(db: Db, key: CryptoKey, now: Date): Promise<string[]> {
  const period = currentPeriod(now);
  const accounts = await db.execute<Account>(sql`
    with month as (
      select user_id, count as used from ${accountUsage}
      where metric = 'responses' and period = ${period} and count >= ${NEAREST}
    ), workspace as (
      select workspace_id, count(*) as locked, max(created_at) as last
      from ${submission} where status = 'over_quota' group by 1
    ), held as (
      select ${ownerOf(sql`workspace.workspace_id`)} as user_id, sum(locked)::int as locked,
        to_char(max(last) at time zone 'UTC', 'YYYY-MM') as last_locked
      from workspace group by 1
    )
    select user_id, first.organization_id as workspace_id, coalesce(month.used, 0) as used,
      coalesce(held.locked, 0) as locked, held.last_locked
    from month full join held using (user_id)
    cross join lateral (
      select organization_id from member
      where member.role = 'owner' and member.user_id = coalesce(month.user_id, held.user_id)
      order by member.created_at, member.id limit 1
    ) as first
    where month.used is not null or held.locked >= ${NEAREST_LOCKED}`);
  const planOf = await userPlans(
    db,
    accounts.rows.map((a) => a.user_id),
  );
  const ids: string[] = [];
  for (const { user_id, workspace_id, used, locked, last_locked } of accounts.rows) {
    const plan = planOf.get(user_id) ?? "free";
    const { responses: limit, extraResponses } = PLANS[plan].limits;
    const locks = locksExtra(plan);
    const extra = locks ? locked : Math.max(0, used - limit);
    const stopped = extra >= extraResponses;
    const level: ResponsesNoticeLevel | null = stopped ? "stopped" : noticeLevel(used, limit);
    if (!level) continue;
    const payload: ResponsesNoticePayload = { level, used, limit, extra };
    const month = stopped && locks ? (last_locked ?? period) : period;
    const id = await insertOutboxOnce(
      workspace_id,
      db,
      key,
      "usage.responses_notice",
      payload,
      await noticeJobId(workspace_id, month, `responses/${plan}/${level}`),
    );
    if (id) ids.push(id);
  }
  return ids;
}
