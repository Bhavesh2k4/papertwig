import { PLANS } from "@papertwig/core/plans";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { inAccountOf, ownerOf, workspacesOf } from "./account.ts";
import type { Db, Tx } from "./outbox.ts";
import { countTestimonials } from "./public-testimonial.ts";
import { testimonial } from "./schema/testimonial.ts";
import { userPlans, workspacePlan } from "./workspace.ts";

// Shows the testimonials visitors sent past the plan's (`over_quota`, Phase 9 slice 5) once
// there is room: after an upgrade, when the jobs Worker looks, or when the owner deletes
// some (testimonial-decide.ts). Not a tenant repository: the limit is the account's, so it
// goes over all of an owner's workspaces; the workspace comes from the stored rows or a
// caller that resolved it, never from input.

/** A workspace of each account with hidden testimonials its plan now has room for. */
export async function accountsToReleaseTestimonials(db: Db): Promise<string[]> {
  const result = await db.execute<{ user_id: string; workspace_id: string; shown: number }>(sql`
    with held as (
      select ${ownerOf(sql`t.workspace_id`)} as user_id, min(t.workspace_id) as workspace_id
      from (
        select distinct workspace_id from ${testimonial} where status = 'over_quota'
      ) as t
      group by 1
    )
    select user_id, workspace_id, (
      select count(*)::int from ${testimonial}
      where status <> 'over_quota' and workspace_id in ${workspacesOf(sql`held.user_id`)}
    ) as shown
    from held where user_id is not null`);
  const plans = await userPlans(
    db,
    result.rows.map((r) => r.user_id),
  );
  return result.rows.flatMap((r) =>
    r.shown < PLANS[plans.get(r.user_id) ?? "free"].limits.testimonials ? [r.workspace_id] : [],
  );
}

/**
 * Makes the oldest hidden testimonials of the workspace's account `pending`, as many as its
 * plan has room for, and returns how many. Under the account's testimonials lock, so with
 * another release or a new testimonial at once, no place is taken twice.
 */
export async function releaseTestimonials(tx: Tx, workspaceId: string): Promise<number> {
  const { used, hidden } = await countTestimonials(tx, workspaceId);
  if (hidden === 0) return 0;
  const { testimonials: limit } = PLANS[await workspacePlan(tx, workspaceId)].limits;
  const room = Math.min(hidden, limit - (used - hidden));
  if (room <= 0) return 0;
  const waiting = and(
    eq(testimonial.status, "over_quota"),
    inAccountOf(testimonial.workspaceId, workspaceId),
  );
  const oldest = tx
    .select({ id: testimonial.id })
    .from(testimonial)
    .where(waiting)
    .orderBy(asc(testimonial.createdAt), asc(testimonial.id))
    .limit(room);
  const rows = await tx
    .update(testimonial)
    .set({ status: "pending" })
    .where(and(waiting, inArray(testimonial.id, oldest)))
    .returning({ id: testimonial.id });
  return rows.length;
}
