import { PLANS } from "@papertwig/core/plans";
import { VIEWS_ALERT_TIMES } from "@papertwig/core/release";
import { noticeJobId, noticeLevel, periodDays } from "@papertwig/core/usage-notice";
import { and, gte, lt, sql } from "drizzle-orm";
import { firstWorkspaceOf } from "./account.ts";
import { type Db, insertOutboxOnce } from "./outbox.ts";
import { statsDaily } from "./schema/stats.ts";
import { workspacePlan } from "./workspace.ts";

// The 80% and 100% views notices (Phase 6 slice 4b), for the jobs Worker after the hourly
// rollup, one per account (all of the owner's workspaces; Phase 6b slice 1). Not a tenant
// repository: it looks at every workspace's month in stats_daily, and each notice's
// workspace comes from those rows, never from input (AGENTS.md). An account's own month is
// usage-views.ts monthViews.

/** Below this nobody is near any plan's views, so no plan is looked up. */
const NEAREST = Math.min(...Object.values(PLANS).map((p) => p.limits.views)) * 0.8;

/**
 * After the hourly rollup: one `usage.views_notice` row per account and level reached this
 * period, sealed with `key`, on the account's first workspace (its owners get it). The row's
 * id is fixed for that workspace, period and level, so a notice already queued is not
 * queued again. An account past VIEWS_ALERT_TIMES its views also gets one
 * `usage.views_alert` row this period, for us (Phase 9 slice 5). Returns the new rows' ids,
 * for the queue. A system function: the workspaces come from stats_daily's rows, never from
 * input.
 */
export async function queueViewsNotices(db: Db, key: CryptoKey, period: string): Promise<string[]> {
  const { from, until } = periodDays(period);
  const account = firstWorkspaceOf(statsDaily.workspaceId);
  const totals = await db
    .select({
      workspaceId: sql<string>`${account}`,
      views: sql<string>`sum(${statsDaily.views})`,
    })
    .from(statsDaily)
    .where(and(gte(statsDaily.day, from), lt(statsDaily.day, until)))
    .groupBy(account)
    .having(sql`sum(${statsDaily.views}) >= ${NEAREST}`);
  const ids: string[] = [];
  for (const { workspaceId, views } of totals) {
    const used = Number(views);
    const limit = PLANS[await workspacePlan(db, workspaceId)].limits.views;
    const level = noticeLevel(used, limit);
    if (!level) continue;
    const id = await insertOutboxOnce(
      workspaceId,
      db,
      key,
      "usage.views_notice",
      { period, level, used, limit },
      await noticeJobId(workspaceId, period, level),
    );
    if (id) ids.push(id);
    if (used < limit * VIEWS_ALERT_TIMES) continue;
    const alertId = await insertOutboxOnce(
      workspaceId,
      db,
      key,
      "usage.views_alert",
      { period, used, limit },
      await noticeJobId(workspaceId, period, "alert"),
    );
    if (alertId) ids.push(alertId);
  }
  return ids;
}
