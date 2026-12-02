import { and, asc, eq, isNull, lt, sql } from "drizzle-orm";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import { uuidv7 } from "uuidv7";
import { z } from "zod";
import { openPayload, sealPayload } from "../lib/outbox-crypto.ts";
import { outbox } from "./schema.ts";

// Delivery is at least once. A row is processed under a row lock, so two consumers never
// run the same job at the same time; handlers must still be idempotent by job id (email
// uses it as the Resend idempotency key), because a crash after the side effect retries.
//
// These are system functions run by the jobs Worker, not tenant queries: the message
// carries only the row id, and the workspace always comes from the row.

type Db = NodePgDatabase;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

export const OutboxTopic = z.enum(["auth.magic_link", "spike.effect", "spike.snapshot"]);
export type OutboxTopic = z.infer<typeof OutboxTopic>;
export const OutboxMessage = z.object({ id: z.uuid() });
export type OutboxMessage = z.infer<typeof OutboxMessage>;

// One delivery plus five queue retries; after that the message goes to the dead-letter queue.
export const MAX_ATTEMPTS = 6;

export type OutboxJob = { id: string; workspaceId: string | null; topic: OutboxTopic; attempts: number; data: unknown };
export type OutboxHandlers = Record<OutboxTopic, (job: OutboxJob) => Promise<void>>;
export type ProcessResult = "done" | "skipped_processed" | "skipped_missing" | "invalid" | "failed_permanent";

// Thrown by a handler when retrying cannot help (for example a 4xx from the email API).
export class PermanentError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(code);
    this.name = "PermanentError";
    this.code = code;
  }
}

function errorCode(err: unknown): string {
  const name = err instanceof PermanentError ? err.code : err instanceof Error ? err.name : "unknown";
  return name.replace(/[^A-Za-z0-9_]/g, "").slice(0, 40) || "unknown";
}

export async function insertOutbox(
  workspaceId: string | null,
  db: Db | Tx,
  key: CryptoKey,
  topic: OutboxTopic,
  data: unknown,
): Promise<{ id: string }> {
  const id = uuidv7();
  const payload = await sealPayload(key, id, data);
  await db.insert(outbox).values({ id, workspaceId, topic, payload });
  return { id };
}

// Returns a result for messages to acknowledge; throws for messages to retry.
export async function processOutboxMessage(db: Db, key: CryptoKey, body: unknown, handlers: OutboxHandlers): Promise<ProcessResult> {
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
        const data = await openPayload(key, row.id, row.payload);
        await handlers[topic.data]({ id: row.id, workspaceId: row.workspaceId, topic: topic.data, attempts, data });
      } catch (err) {
        if (!(err instanceof PermanentError)) throw err;
        await tx.update(outbox).set({ ...done, lastErrorCode: `permanent:${errorCode(err)}` }).where(eq(outbox.id, id));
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
export async function findStale(db: Db, olderThanMs: number, limit: number): Promise<string[]> {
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
