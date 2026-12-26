import { seal } from "@papertwig/core";
import { type PaymentProvider, paymentKeyAad } from "@papertwig/core/purchase";
import { and, eq, isNotNull } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import type { Db } from "./outbox.ts";
import { paymentConnection } from "./schema/payment.ts";
import { project } from "./schema/project.ts";
import { testimonial } from "./schema/testimonial.ts";
import type { WorkspaceId } from "./tenant.ts";
import { queueProjectWalls } from "./wall-build.ts";

// Tenant repository for the payment provider behind a project's "Verified purchase" (Phase 10;
// core purchase.ts). The key goes in sealed and never comes out here: only the jobs Worker
// reads it (purchase-check.ts).

export type PaymentConnection = {
  provider: PaymentProvider;
  /** The key's last four letters. */
  keyEnd: string;
  /** Since when the provider refuses the key; null while it works. */
  refusedAt: Date | null;
};

const own = (workspaceId: WorkspaceId, projectId: string) =>
  and(eq(paymentConnection.workspaceId, workspaceId), eq(paymentConnection.projectId, projectId));
/** The project's testimonials with an email to ask about. */
const withEmail = (workspaceId: WorkspaceId, projectId: string) =>
  and(
    eq(testimonial.workspaceId, workspaceId),
    eq(testimonial.projectId, projectId),
    isNotNull(testimonial.authorEmail),
  );

export async function paymentConnectionOf(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
): Promise<PaymentConnection | null> {
  const [row] = await db
    .select({
      provider: paymentConnection.provider,
      keyEnd: paymentConnection.keyEnd,
      refusedAt: paymentConnection.refusedAt,
    })
    .from(paymentConnection)
    .where(own(workspaceId, projectId));
  return row ?? null;
}

/**
 * Keeps the key, in place of any before it, and has every testimonial with an email asked
 * about again: a mark stays until the new key's account says otherwise. False: no project.
 */
export async function connectPayments(
  workspaceId: WorkspaceId,
  db: Db,
  sealKey: CryptoKey,
  projectId: string,
  input: { provider: PaymentProvider; key: string },
): Promise<boolean> {
  const id = uuidv7();
  const secret = await seal(sealKey, paymentKeyAad(id), input.key);
  return db.transaction(async (tx) => {
    // The project's row is the lock: two connects at once take turns.
    const [found] = await tx
      .select({ id: project.id })
      .from(project)
      .where(and(eq(project.workspaceId, workspaceId), eq(project.id, projectId)))
      .for("update");
    if (!found) return false;
    await tx.delete(paymentConnection).where(own(workspaceId, projectId));
    await tx.insert(paymentConnection).values({
      id,
      workspaceId,
      projectId,
      provider: input.provider,
      secret,
      keyEnd: input.key.slice(-4),
    });
    // The oldest there is, not null: a mark says when it was last looked at (a check).
    await tx
      .update(testimonial)
      .set({ purchaseCheckedAt: new Date(0) })
      .where(withEmail(workspaceId, projectId));
    return true;
  });
}

/**
 * Forgets the key. The marks go with it, for nobody can tell any more whether a payment was
 * refunded; the emails stay, so another key brings them back. The walls' jobs, to enqueue.
 */
export async function disconnectPayments(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  projectId: string,
): Promise<string[]> {
  return db.transaction(async (tx) => {
    const gone = await tx
      .delete(paymentConnection)
      .where(own(workspaceId, projectId))
      .returning({ id: paymentConnection.id });
    if (gone.length === 0) return [];
    const marked = await tx
      .update(testimonial)
      .set({ purchase: null, purchaseId: null, purchaseCheckedAt: null })
      .where(and(withEmail(workspaceId, projectId), isNotNull(testimonial.purchase)))
      .returning({ id: testimonial.id });
    return marked.length > 0 ? queueProjectWalls(tx, key, workspaceId, projectId) : [];
  });
}
