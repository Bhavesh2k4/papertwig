import { env, waitUntil } from "cloudflare:workers";
import { parseBillingConfig } from "@papertwig/billing/config";
import { createDodoProvider, dodoApi } from "@papertwig/billing/dodo";
import { checkBilling } from "@papertwig/billing/reconcile";
import { webhookStore } from "@papertwig/billing/webhook-store";
import {
  currentPeriod,
  errorCode,
  importSealKey,
  type OutboxMessage,
  PLANS,
  RESPONSE_DIGEST_CRON,
} from "@papertwig/core";
import type { BillingProvider } from "@papertwig/core/billing";
import { ROLLUP_MINUTE } from "@papertwig/core/form-events";
import { customersToCheck, markChecked, subscriptionsToCheck } from "@papertwig/db/billing";
import {
  checkDomain,
  type DomainServices,
  domainsToCheck,
} from "@papertwig/db/custom-domain-check";
import type { Db } from "@papertwig/db/outbox";
import { findStaleOutbox, processOutboxMessage } from "@papertwig/db/outbox";
import { readSnapshotSource } from "@papertwig/db/public-form";
import { sweepUnattachedUploads } from "@papertwig/db/public-upload";
import { takeEmail } from "@papertwig/db/public-waitlist";
import {
  claimResponseDigest,
  queueResponseDigests,
  workspaceOwners,
} from "@papertwig/db/response-digest";
import {
  acceptedBetween,
  addressAnsweredBetween,
  readResponseForEmail,
} from "@papertwig/db/response-email";
import { saveDailyStats } from "@papertwig/db/stats-rollup";
import { queueViewsNotices } from "@papertwig/db/views-notice";
import { queueDuePositions, recalculatePositions } from "@papertwig/db/waitlist-position";
import {
  claimDueDeliveries,
  fanOutWebhooks,
  finishDelivery,
  pruneDeliveries,
  readDeliveryTarget,
} from "@papertwig/db/webhook-delivery";
import { workspacePlan } from "@papertwig/db/workspace";
import { IDEMPOTENCY_KEY_USED, opsAlertEmail, sendEmail } from "@papertwig/email";
import { parseEnv } from "@papertwig/platform";
import {
  CloudflareError,
  cloudflareHostnames,
  deleteCustomHost,
  lookupTxt,
} from "@papertwig/platform/custom-hostnames";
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

// The billing check (Phase 6 slice 5): every 10 minutes, at minute 3, 13, 23 and so on;
// the webhook endpoint too at minute 3. It runs as a queue message, not in this minute
// task, so its requests to Dodo don't share this run's budget (Workers Free: 50 a run;
// customer webhooks take up to 36). A lost message is made up for 10 minutes later.
const BILLING_CHECK_EVERY_MINUTES = 10;
const BILLING_CHECK_MINUTE = 3;
const BillingCheckTask = z.object({ task: z.literal("billing.check"), endpoint: z.boolean() });

// Custom domains not live yet are checked every 5 minutes, live ones once a day (Phase 6
// slice 6), a batch at a time: each check makes up to four outside requests (32 of the Free
// plan's 50 per invocation; KV calls count apart). A queue message too, at minute 1, 6, 11
// and so on.
const DOMAIN_CHECK_EVERY_MINUTES = 5;
const DOMAIN_CHECK_MINUTE = 1;
const DOMAIN_CHECK_BATCH = 8;
const DomainCheckTask = z.object({ task: z.literal("domains.check") });
const Task = z.discriminatedUnion("task", [BillingCheckTask, DomainCheckTask]);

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
      owners: workspaceOwners,
      plan: workspacePlan,
      readResponse: readResponseForEmail,
      acceptedBetween,
      addressAnsweredBetween,
      takeEmail: async (tx, workspaceId) =>
        takeEmail(
          tx,
          workspaceId,
          currentPeriod(new Date()),
          PLANS[await workspacePlan(tx, workspaceId)].limits.emails,
        ),
      recalculatePositions,
      checkDomain: async (tx, workspaceId, domainId) => {
        const services = domainServices();
        return services ? checkDomain(tx, services, domainId, workspaceId) : null;
      },
      removeDomains: async (domains) => {
        const services = domainServices();
        if (!services) return false;
        for (const d of domains) {
          if (d.providerId) await services.hostnames.remove(d.providerId);
          await deleteCustomHost(services.hosts, d.hostname);
        }
        return true;
      },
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
      consume(batch.messages, async (body) => {
        const task = Task.safeParse(body);
        if (!task.success) return processOutboxMessage(db, key, body, handlers);
        if (task.data.task === "billing.check") await runBillingCheck(db, task.data.endpoint);
        else await runDomainCheck(db);
        return "done";
      }),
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
    await queueBillingCheck(new Date(controller.scheduledTime));
    await queueDomainCheck(new Date(controller.scheduledTime));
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

// The billing check's turn: a queue message (see BILLING_CHECK_EVERY_MINUTES). A failed send
// is logged; the next turn makes up for it.
async function queueBillingCheck(at: Date): Promise<void> {
  const minute = at.getUTCMinutes();
  if (minute % BILLING_CHECK_EVERY_MINUTES !== BILLING_CHECK_MINUTE) return;
  try {
    await env.QUEUE.send({
      task: "billing.check",
      endpoint: minute === BILLING_CHECK_MINUTE,
    } satisfies z.infer<typeof BillingCheckTask>);
  } catch (err) {
    log.error("billing.check", { error: err instanceof Error ? err.name : "unknown" });
  }
}

// The custom domain check's turn, like the billing check's.
async function queueDomainCheck(at: Date): Promise<void> {
  if (at.getUTCMinutes() % DOMAIN_CHECK_EVERY_MINUTES !== DOMAIN_CHECK_MINUTE) return;
  try {
    await env.QUEUE.send({ task: "domains.check" } satisfies z.infer<typeof DomainCheckTask>);
  } catch (err) {
    log.error("domains.check", { error: err instanceof Error ? err.name : "unknown" });
  }
}

/** Cloudflare, DNS and the host list for custom domains; null while they are off here. */
function domainServices(): DomainServices | null {
  const token = env.CUSTOM_HOSTNAMES_TOKEN ?? "";
  const zoneId = env.CUSTOM_HOSTNAMES_ZONE_ID ?? "";
  if (!token || !zoneId) {
    if (token || zoneId)
      log.error("jobs.env", {
        error: "Set both CUSTOM_HOSTNAMES_TOKEN and CUSTOM_HOSTNAMES_ZONE_ID",
      });
    return null;
  }
  return {
    hostnames: cloudflareHostnames({ token, zoneId }),
    lookupTxt: (name) => lookupTxt(name),
    hosts: env.SNAPSHOTS,
    now: new Date(),
  };
}

// The regular custom domain check (db custom-domain-check.ts). One domain's failure is
// logged and the rest go on; each is tried again on the next turn.
async function runDomainCheck(db: Db): Promise<void> {
  const services = domainServices();
  if (!services) {
    log.info("domains.check", { skipped: "off" });
    return;
  }
  const ids = await domainsToCheck(db, services.now, DOMAIN_CHECK_BATCH);
  const outcomes: Record<string, number> = {};
  for (const id of ids) {
    try {
      const outcome = await checkDomain(db, services, id);
      outcomes[outcome] = (outcomes[outcome] ?? 0) + 1;
    } catch (err) {
      outcomes.failed = (outcomes.failed ?? 0) + 1;
      log.warn("domains.check", {
        domainId: id,
        // Cloudflare's status and codes; for anything else only its name (a query's text
        // would carry its parameters).
        error: err instanceof CloudflareError ? err.message : errorCode(err),
      });
    }
  }
  log.info("domains.check", { checked: ids.length, ...outcomes });
}

/** The payment provider, or null while billing is off here (or misconfigured, logged). */
function billingProvider(): BillingProvider | null {
  const result = parseBillingConfig({
    DODO_PAYMENTS_API_KEY: env.DODO_PAYMENTS_API_KEY,
    DODO_PAYMENTS_ENVIRONMENT: env.DODO_PAYMENTS_ENVIRONMENT,
    DODO_PRODUCT_STARTER_MONTHLY: env.DODO_PRODUCT_STARTER_MONTHLY,
    DODO_PRODUCT_STARTER_YEARLY: env.DODO_PRODUCT_STARTER_YEARLY,
    DODO_PRODUCT_PRO_MONTHLY: env.DODO_PRODUCT_PRO_MONTHLY,
    DODO_PRODUCT_PRO_YEARLY: env.DODO_PRODUCT_PRO_YEARLY,
    DODO_ADDON_DOMAIN_MONTHLY: env.DODO_ADDON_DOMAIN_MONTHLY,
    DODO_ADDON_DOMAIN_YEARLY: env.DODO_ADDON_DOMAIN_YEARLY,
    DODO_ADDON_SEAT_MONTHLY: env.DODO_ADDON_SEAT_MONTHLY,
    DODO_ADDON_SEAT_YEARLY: env.DODO_ADDON_SEAT_YEARLY,
  });
  if (result.status === "invalid") log.error("jobs.env", { error: result.error });
  if (result.status !== "on") return null;
  // No webhook key: the check never verifies a delivery.
  return createDodoProvider(result.config, dodoApi(result.config), null);
}

// The billing check (Phase 6 slice 5; billing reconcile.ts). Never throws: a run that fails
// is logged and the next one, 10 minutes later, starts over.
async function runBillingCheck(db: Db, endpoint: boolean): Promise<void> {
  const provider = billingProvider();
  if (!provider) {
    log.info("billing.check", { skipped: "off" });
    return;
  }
  try {
    const { RESEND_API_KEY, APP_URL } = secrets();
    const alertTo = z.email().safeParse(env.ALERT_EMAIL);
    const webhookUrl = new URL("/api/billing/dodo", APP_URL).toString();
    await checkBilling({
      provider,
      transaction: (work) => db.transaction((tx) => work(webhookStore(tx, provider.name))),
      now: () => new Date(),
      webhookUrl,
      // Dodo can't reach a local app, so only deployed Workers check the endpoint.
      checkEndpoint: endpoint && webhookUrl.startsWith("https://"),
      subscriptionsToCheck: (now, limit) => subscriptionsToCheck(db, provider.name, now, limit),
      customersToCheck: (now, limit) => customersToCheck(db, provider.name, now, limit),
      markChecked: (target, at) => markChecked(db, provider.name, target, at),
      alert: async (alert) => {
        if (!alertTo.success) {
          log.warn("billing.alert", { kind: alert.kind, sent: false });
          return;
        }
        // One of each kind a day: the same key again is refused or answered from before.
        const day = new Date().toISOString().slice(0, 10);
        const sent = await sendEmail(
          RESEND_API_KEY,
          { from: env.EMAIL_FROM, to: alertTo.data, ...opsAlertEmail(alert) },
          `billing-alert:${alert.kind}:${day}`,
        );
        if (!sent.ok && sent.code !== IDEMPOTENCY_KEY_USED) throw new Error(sent.code);
        log.warn("billing.alert", { kind: alert.kind, sent: sent.ok });
      },
    });
  } catch (err) {
    log.error("billing.check", { error: err instanceof Error ? err.name : "unknown" });
  }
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
    const rolled = await withDb(env.HYPERDRIVE, waitUntil, (db) =>
      rollUpFormStats({
        dataset: env.FORM_EVENTS_DATASET,
        query: (request) => env.FORM_EVENTS_SQL.query(request),
        save: (stats) => saveDailyStats(db, stats),
        now: () => new Date(),
      }),
    );
    if (rolled.ok) await queueNotices(new Date());
  } catch (err) {
    log.error("stats.rollup", { error: err instanceof Error ? err.name : "unknown" });
  }
}

// Views past 80% or 100% (slice 4b), once the views they count are saved: new notices to
// the queue. Ids that fail to send stay unprocessed, and the sweeper sends them later.
async function queueNotices(at: Date): Promise<void> {
  const key = await importSealKey(secrets().OUTBOX_KEY);
  const period = currentPeriod(at);
  const ids = await withDb(env.HYPERDRIVE, waitUntil, (db) => queueViewsNotices(db, key, period));
  if (ids.length > 0) {
    await env.QUEUE.sendBatch(ids.map((id) => ({ body: { id } satisfies OutboxMessage })));
  }
  log.info("views.notices", { period, queued: ids.length });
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
