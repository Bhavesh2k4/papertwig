import { env } from "cloudflare:workers";
import { withDb } from "../../01-hello-workers/db/connect.ts";
import { findStale, type OutboxHandlers, type OutboxMessage, processOutboxMessage } from "../../01-hello-workers/db/outbox.ts";
import { spikeEffect } from "../../01-hello-workers/db/schema.ts";
import { sendMagicLinkEmail } from "../../01-hello-workers/lib/email.ts";
import { importOutboxKey } from "../../01-hello-workers/lib/outbox-crypto.ts";
import { writeSnapshot } from "../../01-hello-workers/lib/snapshot.ts";

// Spike only: shares modules with 01-hello-workers by relative import. In apps/ this
// is apps/jobs on top of packages/core and packages/platform.

const STALE_AFTER_MS = 2 * 60_000;
const SWEEP_LIMIT = 50;

const handlers: OutboxHandlers = {
  "auth.magic_link": (job) => sendMagicLinkEmail(env.RESEND_API_KEY, job.data, job.id),
  // Stands in for an external API: its own connection, so it commits even when the
  // consumer's transaction rolls back, and keyed by job id like an idempotency key.
  "spike.effect": async (job) => {
    await withDb((db) => db.insert(spikeEffect).values({ outboxId: job.id }).onConflictDoNothing());
    if (env.SPIKE_FAIL_AFTER_EFFECT === "1" && job.attempts === 1) throw new Error("forced failure after effect");
  },
  "spike.snapshot": async (job) => {
    const result = await writeSnapshot(env.SNAPSHOTS, job.workspaceId, job.data);
    log({ op: "snapshot.write", jobId: job.id, result });
  },
};

function log(fields: Record<string, unknown>): void {
  console.log(JSON.stringify(fields));
}

export default {
  async queue(batch: MessageBatch<unknown>): Promise<void> {
    const key = await importOutboxKey(env.OUTBOX_KEY);
    await withDb(async (db) => {
      for (const msg of batch.messages) {
        try {
          const result = await processOutboxMessage(db, key, msg.body, handlers);
          log({ op: "outbox.consume", messageId: msg.id, delivery: msg.attempts, result });
          msg.ack();
        } catch (err) {
          log({ op: "outbox.consume", messageId: msg.id, delivery: msg.attempts, result: "retry", name: err instanceof Error ? err.name : "unknown" });
          msg.retry();
        }
      }
    });
  },

  async scheduled(): Promise<void> {
    const ids = await withDb((db) => findStale(db, STALE_AFTER_MS, SWEEP_LIMIT));
    if (ids.length > 0) await env.QUEUE.sendBatch(ids.map((id) => ({ body: { id } satisfies OutboxMessage })));
    log({ op: "outbox.sweep", requeued: ids.length });
  },
} satisfies ExportedHandler<Env>;
