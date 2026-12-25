import { ORDER_BOOST, type WaitlistOrder } from "@papertwig/core/waitlist-position";
import { and, eq, ne, sql } from "drizzle-orm";
import type { Db } from "./outbox.ts";
import { form } from "./schema/form.ts";
import { waitlist } from "./schema/waitlist.ts";
import type { WorkspaceId } from "./tenant.ts";

// Who gets in first on a waitlist (owner, 2026-12-25), kept in `referral_boost` (core
// waitlist-position.ts).

/**
 * Sets the order and marks the places as changed, so the positions job ranks everyone again.
 * False when the form is not one of the workspace's waitlists.
 */
export async function setWaitlistOrder(
  workspaceId: WorkspaceId,
  db: Db,
  formId: string,
  order: WaitlistOrder,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [found] = await tx
      .select({ id: form.id })
      .from(form)
      .where(
        and(eq(form.workspaceId, workspaceId), eq(form.id, formId), eq(form.kind, "waitlist")),
      );
    if (!found) return false;
    const referralBoost = ORDER_BOOST[order];
    // Before the first join there is no row; the join adds to this one (public-waitlist.ts).
    await tx
      .insert(waitlist)
      .values({ formId, workspaceId, referralBoost })
      .onConflictDoUpdate({
        target: waitlist.formId,
        set: { referralBoost, positionsVersion: sql`${waitlist.positionsVersion} + 1` },
        setWhere: and(
          eq(waitlist.workspaceId, workspaceId),
          ne(waitlist.referralBoost, referralBoost),
        ),
      });
    return true;
  });
}
