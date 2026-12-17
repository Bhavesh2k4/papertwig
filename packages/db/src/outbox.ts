import {
  errorCode,
  MAX_ATTEMPTS,
  OutboxMessage,
  OutboxTopic,
  PermanentError,
  seal,
  unseal,
} from "@papertwig/core";
import { and, asc, eq, isNull, lt, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { uuidv7 } from "uuidv7";
import { outbox } from "./schema/outbox.ts";
import type { WorkspaceId } from "./tenant.ts";

// Delivery is at least once. A row is processed under a row lock, so two consumers never
// run the same job at the same time; handlers must still be idempotent by job id (email
// uses it as the Resend idempotency key), because a crash after the side effect retries.
//
// These are system functions, not tenant queries: the queue message carries only the row
// id, and the workspace always comes from the row.

export type Db = NodePgDatabase;
export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export type OutboxJob = {
  id: string;
  workspaceId: string | null;
  topic: OutboxTopic;
  attempts: number;
  data: unknown;
};
// A handler gets the transaction that holds the outbox row's lock, so what it reads stays
// locked until its side effect is done (form.snapshot relies on this; see public-form.ts).
export type OutboxHandlers = Record<OutboxTopic, (job: OutboxJob, tx: Tx) => Promise<void>>;
export type ProcessResult =
  | "done"
  | "skipped_processed"
  | "skipped_missing"
  | "invalid"
  | "failed_permanent";

// `workspaceId` is null only for `auth.*` topics; a check constraint enforces it.
export async function insertOutbox(
  workspaceId: WorkspaceId | null,
  db: Db | Tx,
  key: CryptoKey,
  topic: OutboxTopic,
  data: unknown,
): Promise<{ id: string }> {
  return insertResolvedOutbox(workspaceId, db, key, topic, data);
}

/**
 * insertOutbox for job code, where there is no signed-in workspace: the workspace must
 * come from stored rows (such as responses waiting for the daily summary), never from
 * request input.
 */
export async function insertResolvedOutbox(
  workspaceId: string | null,
  db: Db | Tx,
  key: CryptoKey,
  topic: OutboxTopic,
  data: unknown,
): Promise<{ id: string }> {
  const id = uuidv7();
  const payload = await seal(key, id, data);
  await db.insert(outbox).values({ id, workspaceId, topic, payload });
  return { id };
}

/**
 * insertResolvedOutbox with a fixed id: a row with that id already there (the same notice
 * queued before) means nothing is inserted and null comes back.
 */
export async function insertOutboxOnce(
  workspaceId: string,
  db: Db | Tx,
  key: CryptoKey,
  topic: OutboxTopic,
  data: unknown,
  id: string,
): Promise<string | null> {
  const payload = await seal(key, id, data);
  const rows = await db
    .insert(outbox)
    .values({ id, workspaceId, topic, payload })
    .onConflictDoNothing({ target: outbox.id })
    .returning({ id: outbox.id });
  return rows[0]?.id ?? null;
}

// Returns a result for messages to acknowledge; throws for messages to retry.
export async function processOutboxMessage(
  db: Db,
  key: CryptoKey,
  body: unknown,
  handlers: OutboxHandlers,
): Promise<ProcessResult> {
  const parsed = OutboxMessage.safeParse(body);
  if (!parsed.success) return "invalid";
  const id = parsed.data.id;
  try {
    return await db.transaction(async (tx): Promise<ProcessResult> => {
      const [row] = await tx.select().from(outbox).where(eq(outbox.id, id)).for("update");
      if (!row) return "skipped_missing";
      if (row.processedAt) return "skipped_processed";
      const attempts = row.attempts + 1;
      const done = { processedAt: sql`now()`, payload: null, attempts };
      try {
        const topic = OutboxTopic.safeParse(row.topic);
        if (!topic.success) throw new PermanentError("unknown_topic");
        let data: unknown;
        try {
          data = await unseal(key, row.id, row.payload);
        } catch {
          throw new PermanentError("unsealable");
        }
        const job = { id: row.id, workspaceId: row.workspaceId, topic: topic.data, attempts, data };
        await handlers[topic.data](job, tx);
      } catch (err) {
        if (!(err instanceof PermanentError)) throw err;
        await tx
          .update(outbox)
          .set({ ...done, lastErrorCode: `permanent:${errorCode(err)}` })
          .where(eq(outbox.id, id));
        return "failed_permanent";
      }
      await tx.update(outbox).set(done).where(eq(outbox.id, id));
      return "done";
    });
  } catch (err) {
    // The transaction rolled back; record the attempt outside it.
    await db
      .update(outbox)
      .set({ attempts: sql`${outbox.attempts} + 1`, lastErrorCode: `retry:${errorCode(err)}` })
      .where(and(eq(outbox.id, id), isNull(outbox.processedAt)));
    throw err;
  }
}

// Unprocessed rows older than `olderThanMs` that still have attempts left, oldest first.
export async function findStaleOutbox(
  db: Db,
  olderThanMs: number,
  limit: number,
): Promise<string[]> {
  const rows = await db
    .select({ id: outbox.id })
    .from(outbox)
    .where(
      and(
        isNull(outbox.processedAt),
        lt(outbox.createdAt, sql`now() - make_interval(secs => ${olderThanMs / 1000})`),
        lt(outbox.attempts, MAX_ATTEMPTS),
      ),
    )
    .orderBy(asc(outbox.createdAt))
    .limit(limit);
  return rows.map((r) => r.id);
}
