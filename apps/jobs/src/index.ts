import { env, waitUntil } from "cloudflare:workers";
import {
  currentPeriod,
  importSealKey,
  type OutboxMessage,
  PLANS,
  RESPONSE_DIGEST_CRON,
} from "@papertwig/core";
import { ROLLUP_MINUTE } from "@papertwig/core/form-events";
import { findStaleOutbox, processOutboxMessage } from "@papertwig/db/outbox";
import { readSnapshotSource } from "@papertwig/db/public-form";
import { sweepUnattachedUploads } from "@papertwig/db/public-upload";
import { takeEmail } from "@papertwig/db/public-waitlist";
import { claimResponseDigest, queueResponseDigests } from "@papertwig/db/response-digest";
import { saveDailyStats } from "@papertwig/db/stats-rollup";
import { queueDuePositions, recalculatePositions } from "@papertwig/db/waitlist-position";
import {
  claimDueDeliveries,
  fanOutWebhooks,
  finishDelivery,
  pruneDeliveries,
  readDeliveryTarget,
} from "@papertwig/db/webhook-delivery";
import { workspacePlan } from "@papertwig/db/workspace";
import { sendEmail } from "@papertwig/email";
import { parseEnv } from "@papertwig/platform";
import { withDb } from "@papertwig/platform/db";
import { deleteFiles, fileKey } from "@papertwig/platform/files";
import { log } from "@papertwig/platform/log";
import { z } from "zod";
import { consume } from "./consume.ts";
import { createHandlers } from "./handlers.ts";
import { rollUpFormStats } from "./stats-rollup.ts";
import { sendDueWebhooks } from "./webhook-send.ts";

// Unprocessed rows older than this were probably never enqueued (the app's queue send
// failed after the row was written). Duplicate messages are harmless.
const STALE_AFTER_MS = 2 * 60_000;
const SWEEP_LIMIT = 50;

// Visitors' files never attached to a response are deleted after a day (ARCHITECTURE.md,
// Upload). Every ten minutes, a batch at a time.
const UNATTACHED_AFTER_MS = 24 * 3600_000;
const UPLOAD_SWEEP_LIMIT = 200;
const UPLOAD_SWEEP_EVERY_MINUTES = 10;

// A queue takes at most 100 messages in one sendBatch.
const QUEUE_BATCH = 100;

// Waitlists whose positions changed, queued per minute; the rest wait for the next minute.
const POSITIONS_LIMIT = 50;

// Webhook deliveries sent per minute (Phase 5 slice 4). Each uses up to three requests
// (two DNS lookups and the send); the Workers Free plan allows 50 per run. Claimed ones
// are held for two minutes, longer than a run takes. Finished ones go after 30 days.
const WEBHOOK_BATCH = 12;
const WEBHOOK_HOLD_MS = 2 * 60_000;
const WEBHOOK_KEEP_MS = 30 * 24 * 3600_000;
const WEBHOOK_PRUNE_LIMIT = 1000;

// APP_URL (not secret): the app's origin, for links in emails to its dashboard.
const Secrets = z.object({
  OUTBOX_KEY: z.string(),
  RESEND_API_KEY: z.string(),
  APP_URL: z.url({ protocol: /^https?$/ }),
});

function secrets() {
  const result = parseEnv(Secrets, {
    OUTBOX_KEY: env.OUTBOX_KEY,
    RESEND_API_KEY: env.RESEND_API_KEY,
    APP_URL: env.APP_URL,
  });
  if (!result.ok) {
    log.error("jobs.env", { error: result.error });
    throw new Error(result.error);
  }
  return result.env;
}

// Read only by the webhook paths, so a missing key never stops emails or snapshots.
function webhookKey(): Promise<CryptoKey> {
  const result = parseEnv(z.object({ WEBHOOK_ENCRYPTION_KEY: z.string() }), {
    WEBHOOK_ENCRYPTION_KEY: env.WEBHOOK_ENCRYPTION_KEY,
  });
  if (!result.ok) {
    log.error("jobs.env", { error: result.error });
    throw new Error(result.error);
  }
  return importSealKey(result.env.WEBHOOK_ENCRYPTION_KEY, "WEBHOOK_ENCRYPTION_KEY");
}

export default {
  // No public HTTP surface.
  fetch(): Response {
    return new Response("Not found", { status: 404 });
  },

  async queue(batch: MessageBatch<unknown>): Promise<void> {
    const { OUTBOX_KEY, RESEND_API_KEY, APP_URL } = secrets();
    const key = await importSealKey(OUTBOX_KEY);
    const handlers = createHandlers({
      from: env.EMAIL_FROM,
      send: (message, idempotencyKey) => sendEmail(RESEND_API_KEY, message, idempotencyKey),
      kv: env.SNAPSHOTS,
      readLive: readSnapshotSource,
      files: env.UPLOADS,
      claimDigest: claimResponseDigest,
      takeEmail: async (tx, workspaceId) =>
        takeEmail(
          tx,
          workspaceId,
          currentPeriod(new Date()),
          PLANS[await workspacePlan(tx, workspaceId)].limits.emails,
        ),
      recalculatePositions,
      fanOutWebhooks: async (tx, workspaceId, response) =>
        fanOutWebhooks(
          tx,
          workspaceId,
          response,
          PLANS[await workspacePlan(tx, workspaceId)].limits.webhooks,
        ),
      appUrl: APP_URL,
    });
    await withDb(env.HYPERDRIVE, waitUntil, (db) =>
      consume(batch.messages, (body) => processOutboxMessage(db, key, body, handlers)),
    );
  },

  async scheduled(controller: ScheduledController): Promise<void> {
    if (controller.cron === RESPONSE_DIGEST_CRON) {
      await queueDigests(new Date(controller.scheduledTime));
      return;
    }
    const ids = await withDb(env.HYPERDRIVE, waitUntil, (db) =>
      findStaleOutbox(db, STALE_AFTER_MS, SWEEP_LIMIT),
    );
    if (ids.length > 0) {
      await env.QUEUE.sendBatch(ids.map((id) => ({ body: { id } satisfies OutboxMessage })));
    }
    log.info("outbox.sweep", { requeued: ids.length });
    await queuePositions();

    if (new Date(controller.scheduledTime).getUTCMinutes() % UPLOAD_SWEEP_EVERY_MINUTES === 0) {
      const swept = await withDb(env.HYPERDRIVE, waitUntil, (db) =>
        sweepUnattachedUploads(db, UNATTACHED_AFTER_MS, UPLOAD_SWEEP_LIMIT, (rows) =>
          deleteFiles(
            env.UPLOADS,
            rows.map((r) => fileKey(r.workspaceId, r.formId, r.id)),
          ),
        ),
      );
      log.info("uploads.sweep", { deleted: swept.length });
    }
    if (new Date(controller.scheduledTime).getUTCMinutes() === ROLLUP_MINUTE) await rollUpStats();
    // Last, so a webhook failure (such as a missing key) never holds up the tasks above.
    await sendWebhooks(new Date(controller.scheduledTime));
  },
} satisfies ExportedHandler<Env>;

// The daily summary (Phase 3 slice 9): one outbox row per workspace with waiting
// responses, then their ids to the queue. Ids that fail to send stay unprocessed, and the
// sweeper above sends them within about three minutes.
async function queueDigests(at: Date): Promise<void> {
  const key = await importSealKey(secrets().OUTBOX_KEY);
  const day = at.toISOString().slice(0, 10);
  const ids = await withDb(env.HYPERDRIVE, waitUntil, (db) => queueResponseDigests(db, key, day));
  for (let i = 0; i < ids.length; i += QUEUE_BATCH) {
    const batch = ids.slice(i, i + QUEUE_BATCH);
    await env.QUEUE.sendBatch(batch.map((id) => ({ body: { id } satisfies OutboxMessage })));
  }
  log.info("digest.queue", { day, workspaces: ids.length });
}

// Due webhook deliveries (Phase 5 slice 4), and once an hour the old ones' cleanup.
async function sendWebhooks(at: Date): Promise<void> {
  const key = await webhookKey();
  await withDb(env.HYPERDRIVE, waitUntil, async (db) => {
    const claimed = await sendDueWebhooks({
      claim: () => claimDueDeliveries(db, WEBHOOK_BATCH, WEBHOOK_HOLD_MS),
      read: (d) => readDeliveryTarget(db, key, d),
      finish: (d, outcome) => finishDelivery(db, d, outcome),
      planAllows: async (workspaceId) =>
        PLANS[await workspacePlan(db, workspaceId)].limits.webhooks > 0,
      fetch: (input, init) => fetch(input, init),
      now: () => new Date(),
    });
    if (claimed > 0) log.info("webhook.sweep", { claimed });
    if (at.getUTCMinutes() === 30) {
      log.info("webhook.prune", {
        deleted: await pruneDeliveries(db, WEBHOOK_KEEP_MS, WEBHOOK_PRUNE_LIMIT),
      });
    }
  });
}

// Form analytics (Phase 5 slice 7): once an hour, Analytics Engine to stats_daily. Inside
// the minute task, not a cron of its own: the Workers Free plan allows five per account. A
// failure is logged and never stops the webhook sends after it.
async function rollUpStats(): Promise<void> {
  try {
    await withDb(env.HYPERDRIVE, waitUntil, (db) =>
      rollUpFormStats({
        dataset: env.FORM_EVENTS_DATASET,
        query: (request) => env.FORM_EVENTS_SQL.query(request),
        save: (stats) => saveDailyStats(db, stats),
        now: () => new Date(),
      }),
    );
  } catch (err) {
    log.error("stats.rollup", { error: err instanceof Error ? err.name : "unknown" });
  }
}

// Waitlist positions (Phase 4 slice 4): one outbox row per changed waitlist, at most one a
// minute each (db waitlist-position.ts), then their ids to the queue. Ids that fail to
// send stay unprocessed, and the sweeper sends them within about three minutes.
async function queuePositions(): Promise<void> {
  const key = await importSealKey(secrets().OUTBOX_KEY);
  const ids = await withDb(env.HYPERDRIVE, waitUntil, (db) =>
    queueDuePositions(db, key, POSITIONS_LIMIT),
  );
  if (ids.length > 0) {
    await env.QUEUE.sendBatch(ids.map((id) => ({ body: { id } satisfies OutboxMessage })));
  }
  log.info("positions.queue", { waitlists: ids.length });
}
