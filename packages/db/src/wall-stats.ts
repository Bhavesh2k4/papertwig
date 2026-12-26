import { and, eq, gte, inArray, sql } from "drizzle-orm";
import type { Db, Tx } from "./outbox.ts";
import { statsDaily } from "./schema/stats.ts";
import type { WorkspaceId } from "./tenant.ts";

// Testimonial walls' views (Phase 8 exit gate; ARCHITECTURE.md, Views and form funnel): the
// hourly rollup's `stats_daily` rows of type `wall`, read for the dashboard (30 days). Counts are
// approximate, as for forms. They are part of the month's views (usage-views.ts), which sums
// every row.

/**
 * Each wall's views in the last 30 UTC days, today included, by wall id; a wall with none is
 * missing. `today` is the UTC day ("2026-12-23").
 */
export async function wallViews(
  workspaceId: WorkspaceId,
  db: Db,
  wallIds: readonly string[],
  today: string = new Date().toISOString().slice(0, 10),
): Promise<Record<string, number>> {
  if (wallIds.length === 0) return {};
  const rows = await db
    .select({ id: statsDaily.resourceId, views: sql<string>`sum(${statsDaily.views})` })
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
  return Object.fromEntries(rows.map((r) => [r.id, Number(r.views)]));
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
