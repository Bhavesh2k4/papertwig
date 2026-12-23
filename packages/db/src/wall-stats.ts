import { and, eq, gte, inArray, sql } from "drizzle-orm";
import type { Db, Tx } from "./outbox.ts";
import { statsDaily } from "./schema/stats.ts";
import type { WorkspaceId } from "./tenant.ts";

// Testimonial walls' views (Phase 8 exit gate; ARCHITECTURE.md, Views and form funnel): the
// hourly rollup's `stats_daily` rows of type `wall`, read for the dashboard. Counts are
// approximate, as for forms. They are part of the month's views (usage-views.ts), which sums
// every row.

export type WallViews = { week: number; month: number };

/**
 * Each wall's views in the last 7 and 30 UTC days, today included, by wall id; a wall with
 * none is missing. `today` is the UTC day ("2026-12-23").
 */
export async function wallViews(
  workspaceId: WorkspaceId,
  db: Db,
  wallIds: readonly string[],
  today: string,
): Promise<Record<string, WallViews>> {
  if (wallIds.length === 0) return {};
  const weekFrom = sql`${today}::date - 6`;
  const rows = await db
    .select({
      id: statsDaily.resourceId,
      week: sql<string>`coalesce(sum(${statsDaily.views}) filter (where ${statsDaily.day} >= ${weekFrom}), 0)`,
      month: sql<string>`coalesce(sum(${statsDaily.views}), 0)`,
    })
    .from(statsDaily)
    .where(
      and(
        eq(statsDaily.workspaceId, workspaceId),
        eq(statsDaily.resourceType, "wall"),
        inArray(statsDaily.resourceId, [...wallIds]),
        gte(statsDaily.day, sql`${today}::date - 29`),
      ),
    )
    .groupBy(statsDaily.resourceId);
  return Object.fromEntries(
    rows.map((r) => [r.id, { week: Number(r.week), month: Number(r.month) }]),
  );
}

/** Deletes these walls' views, in the transaction that deletes the walls. */
export async function deleteWallStats(
  workspaceId: WorkspaceId,
  tx: Tx,
  wallIds: readonly string[],
): Promise<void> {
  if (wallIds.length === 0) return;
  await tx
    .delete(statsDaily)
    .where(
      and(
        eq(statsDaily.workspaceId, workspaceId),
        eq(statsDaily.resourceType, "wall"),
        inArray(statsDaily.resourceId, [...wallIds]),
      ),
    );
}

/** One wall's views in the last 7 and 30 UTC days, from today (the clock's UTC day). */
export async function viewsOfWall(
  workspaceId: WorkspaceId,
  db: Db,
  wallId: string,
  now: Date = new Date(),
): Promise<WallViews> {
  const views = await wallViews(workspaceId, db, [wallId], now.toISOString().slice(0, 10));
  return views[wallId] ?? { week: 0, month: 0 };
}
