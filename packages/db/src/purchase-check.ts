import { unseal } from "@papertwig/core";
import {
  PAYMENT_REFUSED_DAYS,
  PAYMENT_REFUSED_RETRY_MS,
  PAYMENT_RETRY_MS,
  type PaymentProvider,
  type PaymentsRefusedPayload,
  PURCHASE_CHECK_MS,
  type Purchase,
  paymentKeyAad,
} from "@papertwig/core/purchase";
import { and, asc, eq, inArray, isNotNull, isNull, lt, or, sql } from "drizzle-orm";
import { type Db, insertResolvedOutbox } from "./outbox.ts";
import { paymentConnection } from "./schema/payment.ts";
import { project } from "./schema/project.ts";
import { testimonial } from "./schema/testimonial.ts";
import { queueProjectWalls } from "./wall-build.ts";

// The payments behind testimonials (Phase 10; jobs purchase-check.ts asks the provider): each
// new email once, then those with a payment every day, for refunds. Job code, not a tenant
// repository: each workspace comes from the stored row, never from input.

export type PurchaseToCheck = {
  id: string;
  email: string;
  /** The payment found before, if any. */
  purchaseId: string | null;
  connectionId: string;
  provider: PaymentProvider;
  secret: unknown;
};

/**
 * Testimonials whose payment is due a look, waiting or approved, the longest unasked first.
 * None of a provider that is being left alone (`retry_at`).
 */
export async function purchasesToCheck(
  db: Db,
  now: Date,
  limit: number,
): Promise<PurchaseToCheck[]> {
  const rows = await db
    .select({
      id: testimonial.id,
      email: testimonial.authorEmail,
      purchaseId: testimonial.purchaseId,
      connectionId: paymentConnection.id,
      provider: paymentConnection.provider,
      secret: paymentConnection.secret,
    })
    .from(testimonial)
    .innerJoin(
      paymentConnection,
      and(
        eq(paymentConnection.workspaceId, testimonial.workspaceId),
        eq(paymentConnection.projectId, testimonial.projectId),
      ),
    )
    .where(
      and(
        isNotNull(testimonial.authorEmail),
        inArray(testimonial.status, ["pending", "approved"]),
        or(isNull(paymentConnection.retryAt), lt(paymentConnection.retryAt, now)),
        or(
          isNull(testimonial.purchaseCheckedAt),
          // Set back by a new key (payment-connection.ts), whatever was found before.
          eq(testimonial.purchaseCheckedAt, new Date(0)),
          and(
            eq(testimonial.purchase, "paid"),
            lt(testimonial.purchaseCheckedAt, new Date(now.getTime() - PURCHASE_CHECK_MS)),
          ),
        ),
      ),
    )
    .orderBy(sql`${testimonial.purchaseCheckedAt} asc nulls first`, asc(testimonial.id))
    .limit(limit);
  return rows.flatMap(({ email, ...r }) => (email ? [{ ...r, email }] : []));
}

/** The owner's key, for asking the provider. Never logged. */
export async function openPaymentKey(
  sealKey: CryptoKey,
  { connectionId, secret }: Pick<PurchaseToCheck, "connectionId" | "secret">,
): Promise<string> {
  const key = await unseal(sealKey, paymentKeyAad(connectionId), secret);
  if (typeof key !== "string") throw new Error("payment key is not text");
  return key;
}

/**
 * Keeps what the provider said of one testimonial: `found`, the payment that stands, or null.
 * Nothing changes when its key was replaced or removed meanwhile. When the mark of an approved
 * one comes or goes, the project's walls are built again; the jobs' ids, for the queue.
 */
export async function savePurchase(
  db: Db,
  key: CryptoKey,
  { id, connectionId }: Pick<PurchaseToCheck, "id" | "connectionId">,
  found: string | null,
  now: Date,
): Promise<{ purchase: Purchase | null; jobIds: string[] }> {
  return db.transaction(async (tx) => {
    const [connection] = await tx
      .update(paymentConnection)
      .set({ refusedAt: null, retryAt: null })
      .where(eq(paymentConnection.id, connectionId))
      .returning({ projectId: paymentConnection.projectId });
    if (!connection) return { purchase: null, jobIds: [] };
    const [row] = await tx
      .select({
        workspaceId: testimonial.workspaceId,
        status: testimonial.status,
        before: testimonial.purchase,
        purchaseId: testimonial.purchaseId,
      })
      .from(testimonial)
      .where(and(eq(testimonial.id, id), eq(testimonial.projectId, connection.projectId)))
      .for("update");
    if (!row) return { purchase: null, jobIds: [] };
    const purchase: Purchase = found ? "paid" : row.purchaseId ? "refunded" : "none";
    await tx
      .update(testimonial)
      .set({ purchase, purchaseId: found ?? row.purchaseId, purchaseCheckedAt: now })
      .where(eq(testimonial.id, id));
    const changed = (purchase === "paid") !== (row.before === "paid");
    const jobIds =
      changed && row.status === "approved"
        ? await queueProjectWalls(tx, key, row.workspaceId, connection.projectId)
        : [];
    return { purchase, jobIds };
  });
}

/**
 * The provider didn't answer, or refuses the key: it is left alone for a while. The owners are
 * emailed once, when the key is first refused; the job's id, for the queue.
 */
export async function paymentsFailed(
  db: Db,
  key: CryptoKey,
  connectionId: string,
  problem: "refused" | "unavailable",
  now: Date,
): Promise<string[]> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        workspaceId: paymentConnection.workspaceId,
        projectId: paymentConnection.projectId,
        provider: paymentConnection.provider,
        refusedAt: paymentConnection.refusedAt,
      })
      .from(paymentConnection)
      .where(eq(paymentConnection.id, connectionId))
      .for("update");
    if (!row) return [];
    const refused = problem === "refused";
    const wait = refused ? PAYMENT_REFUSED_RETRY_MS : PAYMENT_RETRY_MS;
    await tx
      .update(paymentConnection)
      .set({
        retryAt: new Date(now.getTime() + wait),
        ...(refused ? { refusedAt: row.refusedAt ?? now } : {}),
      })
      .where(eq(paymentConnection.id, connectionId));
    if (!refused || row.refusedAt) return [];
    const [its] = await tx
      .select({ project: project.name, slug: project.slug })
      .from(project)
      .where(and(eq(project.workspaceId, row.workspaceId), eq(project.id, row.projectId)));
    if (!its) return [];
    const payload: PaymentsRefusedPayload = { ...its, provider: row.provider };
    const topic = "testimonial.payments_refused";
    return [(await insertResolvedOutbox(row.workspaceId, tx, key, topic, payload)).id];
  });
}

/**
 * Takes the marks off testimonials whose key has been refused for PAYMENT_REFUSED_DAYS: a
 * refund could no longer be seen. The emails stay, so a working key brings the marks back.
 */
export async function dropRefusedPurchases(
  db: Db,
  key: CryptoKey,
  now: Date,
): Promise<{ projects: number; jobIds: string[] }> {
  const since = new Date(now.getTime() - PAYMENT_REFUSED_DAYS * 24 * 3600_000);
  return db.transaction(async (tx) => {
    const marked = await tx
      .update(testimonial)
      .set({ purchase: null, purchaseId: null, purchaseCheckedAt: null })
      .from(paymentConnection)
      .where(
        and(
          eq(paymentConnection.workspaceId, testimonial.workspaceId),
          eq(paymentConnection.projectId, testimonial.projectId),
          lt(paymentConnection.refusedAt, since),
          eq(testimonial.purchase, "paid"),
        ),
      )
      .returning({ workspaceId: testimonial.workspaceId, projectId: testimonial.projectId });
    const projects = new Map(marked.map((m) => [m.projectId, m.workspaceId]));
    const jobIds: string[] = [];
    for (const [projectId, workspaceId] of projects)
      jobIds.push(...(await queueProjectWalls(tx, key, workspaceId, projectId)));
    return { projects: projects.size, jobIds };
  });
}
