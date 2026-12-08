import { env, waitUntil } from "cloudflare:workers";
import { importSealKey, type OutboxMessage } from "@papertwig/core";
import { findStaleOutbox, processOutboxMessage } from "@papertwig/db/outbox";
import { readSnapshotSource } from "@papertwig/db/public-form";
import { sendEmail } from "@papertwig/email";
import { parseEnv } from "@papertwig/platform";
import { withDb } from "@papertwig/platform/db";
import { log } from "@papertwig/platform/log";
import { z } from "zod";
import { consume } from "./consume.ts";
import { createHandlers } from "./handlers.ts";

// Unprocessed rows older than this were probably never enqueued (the app's queue send
// failed after the row was written). Duplicate messages are harmless.
const STALE_AFTER_MS = 2 * 60_000;
const SWEEP_LIMIT = 50;

const Secrets = z.object({ OUTBOX_KEY: z.string(), RESEND_API_KEY: z.string() });

function secrets() {
  const result = parseEnv(Secrets, {
    OUTBOX_KEY: env.OUTBOX_KEY,
    RESEND_API_KEY: env.RESEND_API_KEY,
  });
  if (!result.ok) {
    log.error("jobs.env", { error: result.error });
    throw new Error(result.error);
  }
  return result.env;
}

export default {
  // No public HTTP surface.
  fetch(): Response {
    return new Response("Not found", { status: 404 });
  },

  async queue(batch: MessageBatch<unknown>): Promise<void> {
    const { OUTBOX_KEY, RESEND_API_KEY } = secrets();
    const key = await importSealKey(OUTBOX_KEY);
    const handlers = createHandlers({
      from: env.EMAIL_FROM,
      send: (message, idempotencyKey) => sendEmail(RESEND_API_KEY, message, idempotencyKey),
      kv: env.SNAPSHOTS,
      readLive: readSnapshotSource,
    });
    await withDb(env.HYPERDRIVE, waitUntil, (db) =>
      consume(batch.messages, (body) => processOutboxMessage(db, key, body, handlers)),
    );
  },

  async scheduled(): Promise<void> {
    const ids = await withDb(env.HYPERDRIVE, waitUntil, (db) =>
      findStaleOutbox(db, STALE_AFTER_MS, SWEEP_LIMIT),
    );
    if (ids.length > 0) {
      await env.QUEUE.sendBatch(ids.map((id) => ({ body: { id } satisfies OutboxMessage })));
    }
    log.info("outbox.sweep", { requeued: ids.length });
  },
} satisfies ExportedHandler<Env>;
