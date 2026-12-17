import { periodDays } from "@papertwig/core/usage-notice";
import { and, gte, lt, sql } from "drizzle-orm";
import { inAccountOf } from "./account.ts";
import type { Db, Tx } from "./outbox.ts";
import { statsDaily } from "./schema/stats.ts";
import type { WorkspaceId } from "./tenant.ts";

// A month's page and widget views (Phase 6 slice 4b; DECISIONS 2026-12-17): the sum of the
// account's stats_daily rows in that month (all of the owner's workspaces; Phase 6b slice
// 1), rebuilt hourly by the rollup. No second count is kept, so the Plan page and Form ›
// Analytics agree. A deleted form's rows go with it, so its views leave the month's total
// too. The 80% and 100% notices: views-notice.ts.

/** The views of the workspace's account in a period ("2026-12"). */
export async function monthViews(
  workspaceId: WorkspaceId,
  db: Db | Tx,
  period: string,
): Promise<number> {
  const { from, until } = periodDays(period);
  const [row] = await db
    .select({ views: sql<string>`coalesce(sum(${statsDaily.views}), 0)` })
    .from(statsDaily)
    .where(
      and(
        inAccountOf(statsDaily.workspaceId, workspaceId),
        gte(statsDaily.day, from),
        lt(statsDaily.day, until),
      ),
    );
  return Number(row?.views ?? 0);
}
