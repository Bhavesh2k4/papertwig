import { env, waitUntil } from "cloudflare:workers";
import { parseBillingConfig } from "@papertwig/billing/config";
import { createDodoProvider, dodoApi } from "@papertwig/billing/dodo";
import { checkBilling } from "@papertwig/billing/reconcile";
import { withWebhookStore } from "@papertwig/billing/webhook-store";
import {
  currentPeriod,
  errorCode,
  importSealKey,
  type OutboxMessage,
  PLANS,
  POSITIONS_NUDGE,
  POSITIONS_NUDGE_DELAY_S,
  PositionsNudge,
  RELEASE_NOW,
  RESPONSE_DIGEST_CRON,
  ReleaseTask,
} from "@papertwig/core";
import type { BillingProvider } from "@papertwig/core/billing";
import { digestWeekOf } from "@papertwig/core/feedback-digest";
import { ROLLUP_MINUTE } from "@papertwig/core/form-events";
import { type PagesSite, parsePagesUrl } from "@papertwig/core/pages-url";
import { PURCHASES_CHECK } from "@papertwig/core/purchase";
import { INVITES_CHECK } from "@papertwig/core/testimonial-invite";
import { importVoterKey } from "@papertwig/core/vote";
import { customersToCheck, markChecked, subscriptionsToCheck } from "@papertwig/db/billing";
import { takeBoardForSnapshot } from "@papertwig/db/board-build";
import { recordNotices, takeNoticeBatch } from "@papertwig/db/changelog-notice";
import {
  checkDomain,
  type DomainServices,
  domainsToCheck,
} from "@papertwig/db/custom-domain-check";
import { deleteOldEmailCodes } from "@papertwig/db/email-code";
import { advanceDigest, queueBoardDigests, takeDigestBatch } from "@papertwig/db/feedback-digest";
import { fanOutFeedbackWebhooks } from "@papertwig/db/feedback-webhook";
import { accountsWithHeldEmails, sendHeldEmail } from "@papertwig/db/held-email";
import type { Db } from "@papertwig/db/outbox";
import { findStaleOutbox, insertResolvedOutbox, processOutboxMessage } from "@papertwig/db/outbox";
import { readSnapshotSource } from "@papertwig/db/public-form";
import { sweepUnattachedUploads } from "@papertwig/db/public-upload";
import { deletePendingVotes } from "@papertwig/db/public-vote";
import {
  dropRefusedPurchases,
  openPaymentKey,
  paymentsFailed,
  purchasesToCheck,
  savePurchase,
} from "@papertwig/db/purchase-check";
import { accountsToRelease, releaseResponses } from "@papertwig/db/release";
import {
  claimResponseDigest,
  queueResponseDigests,
  replyAddress,
  workspaceOwners,
} from "@papertwig/db/response-digest";
import {
  acceptedBetween,
  addressAnsweredBetween,
  readResponseForEmail,
} from "@papertwig/db/response-email";
import { queueResponsesNotices } from "@papertwig/db/responses-notice";
import { saveDailyStats, saveWallViews } from "@papertwig/db/stats-rollup";
import { postsToCheck, savePostChecks } from "@papertwig/db/testimonial-check";
import { inviteSent, queueInvites, takeInvite } from "@papertwig/db/testimonial-invite-send";
import {
  accountsToReleaseTestimonials,
  releaseTestimonials,
} from "@papertwig/db/testimonial-release";
import { queueViewsNotices } from "@papertwig/db/views-notice";
import { queueDuePositions, recalculatePositions } from "@papertwig/db/waitlist-position";
import { takeWallForSnapshot } from "@papertwig/db/wall-build";
import {
  claimDueDeliveries,
  fanOutWebhooks,
  finishDelivery,
  pruneDeliveries,
  readDeliveryTarget,
} from "@papertwig/db/webhook-delivery";
import { workspacePlan } from "@papertwig/db/workspace";
import { IDEMPOTENCY_KEY_USED, opsAlertEmail, sendEmail, sendEmailBatch } from "@papertwig/email";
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
import { createHandlers, type Later, WEBHOOKS_SEND } from "./handlers.ts";
import { checkPosts, POSTS_CHECK } from "./post-check.ts";
import { checkPurchases } from "./purchase-check.ts";
import { releaseHidden, sendHeldEmails } from "./release.ts";
import {
  isCheckRun,
  isHourlyRun,
  parseCheckEvery,
  parseEmailCount,
  wakeDelays,
} from "./schedule.ts";
import { rollUpFormStats } from "./stats-rollup.ts";
import { sendInvites } from "./testimonial-invite.ts";
import { sendDueWebhooks } from "./webhook-send.ts";

// The regular checks (schedule.ts) run every CHECK_EVERY_MINUTES, an hour unless set
// lower: the outbox sweep, the upload sweep, the billing and domain checks, and webhook
// deliveries and waitlist positions that a lost queue message left waiting. Between them
// the minute task doesn't touch the database, so Neon can sleep (DECISIONS 2026-12-18).

// Unprocessed rows older than this were probably never enqueued (the app's queue send
// failed after the row was written). Duplicate messages are harmless.
const STALE_AFTER_MS = 2 * 60_000;
const SWEEP_LIMIT = 50;

// Visitors' files never attached to a response are deleted after a day (ARCHITECTURE.md,
// Upload), a batch at a time.
const UNATTACHED_AFTER_MS = 24 * 3600_000;
const UPLOAD_SWEEP_LIMIT = 200;

// The billing check (Phase 6 slice 5), in each check run; the webhook endpoint too, once an
// hour. It runs as a queue message, not in this minute task, so its requests to Dodo don't
// share this run's budget (Workers Free: 50 a run; customer webhooks take up to 36). A lost
// message is made up for at the next check run.
const BillingCheckTask = z.object({ task: z.literal("billing.check"), endpoint: z.boolean() });

// Custom domains (Phase 6 slice 6): in each check run, those not live yet and live ones not
// looked at for a day, a batch at a time: each check makes up to four outside requests (32
// of the Free plan's 50 per invocation; KV calls count apart). A queue message too. A new
// domain is also followed every 5 minutes for its first hour (handlers.ts).
const DOMAIN_CHECK_BATCH = 8;
const DomainCheckTask = z.object({ task: z.literal("domains.check") });
// Webhook deliveries waiting (Phase 5 slice 4): sent after a response's fan-out, at each
// retry's time, and in each check run.
const WebhooksSendTask = z.object({ task: z.literal("webhooks.send") });
// Verified posts not looked at for a day (Phase 10; post-check.ts), each hour.
const PostsCheckTask = z.object({ task: z.literal("posts.check") });
// Payments behind testimonials (Phase 10; purchase-check.ts): each hour, and when one is sent
// or a key is added.
const PurchasesCheckTask = z.object({ task: z.literal("purchases.check") });
// Invites to leave a testimonial (Phase 10; testimonial-invite.ts): each hour, and when some
// are added.
const InvitesCheckTask = z.object({ task: z.literal("invites.check") });
const Task = z.discriminatedUnion("task", [
  InvitesCheckTask,
  PostsCheckTask,
  PurchasesCheckTask,
  BillingCheckTask,
  DomainCheckTask,
  WebhooksSendTask,
  PositionsNudge,
  ReleaseTask,
]);

// A queue takes at most 100 messages in one sendBatch.
const QUEUE_BATCH = 100;

// Waitlists whose positions changed, queued per nudge; the rest wait for the next one.
const POSITIONS_LIMIT = 50;

// Webhook deliveries sent per run (Phase 5 slice 4). Each uses up to three requests
// (two DNS lookups and the send); the Workers Free plan allows 50 per invocation, which a
// queue batch shares, so a run takes 8 and a full one starts another. Claimed ones are
// held for two minutes, longer than a run takes. Finished ones go after 30 days.
const WEBHOOK_BATCH = 8;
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

// Read only by the webhook and purchase paths, so a missing key never stops emails or snapshots.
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
    const pending = laterMessages();
    const handlers = createHandlers({
      from: env.EMAIL_FROM,
      send: (message, idempotencyKey) => sendEmail(RESEND_API_KEY, message, idempotencyKey),
      kv: env.SNAPSHOTS,
      readLive: readSnapshotSource,
      takeBoard: takeBoardForSnapshot,
      takeWall: takeWallForSnapshot,
      files: env.UPLOADS,
      claimDigest: claimResponseDigest,
      owners: workspaceOwners,
      replyAddress,
      plan: workspacePlan,
      readResponse: readResponseForEmail,
      acceptedBetween,
      addressAnsweredBetween,
      alert: sendAlert,
      recalculatePositions,
      checkDomain: async (tx, workspaceId, domainId) => {
        const services = domainServices();
        return services ? checkDomain(tx, services, domainId, workspaceId) : null;
      },
      followDomain: async (tx, workspaceId, payload) =>
        (await insertResolvedOutbox(workspaceId, tx, key, "domain.check", payload)).id,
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
      fanOutFeedbackWebhooks: async (tx, workspaceId, events) =>
        fanOutFeedbackWebhooks(
          tx,
          workspaceId,
          events,
          PLANS[await workspacePlan(tx, workspaceId)].limits.webhooks,
        ),
      later: pending.add,
      appUrl: APP_URL,
      noticeBatch: takeNoticeBatch,
      recordNotices,
      queueNotice: async (tx, workspaceId, payload) =>
        (await insertResolvedOutbox(workspaceId, tx, key, "changelog.notify", payload)).id,
      sendBatch: (messages, idempotencyKey) =>
        sendEmailBatch(RESEND_API_KEY, messages, idempotencyKey),
      // Only these jobs need it, so a missing key fails them alone (and they retry).
      voterKey: () => importVoterKey(env.VOTER_KEY ?? ""),
      digestBatch: takeDigestBatch,
      advanceDigest,
      queueDigest: async (tx, workspaceId, payload) =>
        (await insertResolvedOutbox(workspaceId, tx, key, "board.digest", payload)).id,
      pagesSite,
      takeInvite,
      inviteSent,
    });
    // Webhook sends, positions and releases run once per batch, however many of their messages
    // it has.
    const ran = new Set<string>();
    const first = (name: string) => {
      const yes = !ran.has(name);
      ran.add(name);
      return yes;
    };
    await withDb(env.HYPERDRIVE, waitUntil, (db) =>
      consume(batch.messages, async (body) => {
        const task = Task.safeParse(body);
        if (!task.success) return processOutboxMessage(db, key, body, handlers);
        const name = task.data.task;
        if (name === "billing.check") await runBillingCheck(db, pending.add, task.data.endpoint);
        else if (name === "domains.check") await runDomainCheck(db);
        else if (name === "posts.check") await runPostsCheck(db, key, pending.add);
        else if (name === "purchases.check") {
          if (first(name)) await runPurchasesCheck(db, key, pending.add);
        } else if (name === "invites.check") {
          if (first(name)) await runInvites(db, key, pending.add);
        } else if (name === "limits.release") {
          if (first(name)) await releaseHeldBack(db, pending.add);
          if (task.data.emails && first("held emails")) await queueHeldEmails(db, key, pending.add);
        } else if (first(name)) {
          if (name === "webhooks.send") await sendWebhooks(db, pending.add, false);
          else await queuePositions(db, key, pending.add);
        }
        return "done";
      }),
    );
    await pending.send();
  },

  async scheduled(controller: ScheduledController): Promise<void> {
    const at = new Date(controller.scheduledTime);
    if (controller.cron === RESPONSE_DIGEST_CRON) {
      // The boards' weekly emails ride on this trigger (no cron of their own), and are
      // queued even if the owners' summaries fail.
      const week = digestWeekOf(at);
      try {
        await queueDigests(at);
      } finally {
        if (week) await queueWeeklyDigests(week);
      }
      return;
    }
    if (at.getUTCMinutes() === ROLLUP_MINUTE) await rollUpStats();
    if (!isCheckRun(at, checkEvery())) return;

    const ids = await withDb(env.HYPERDRIVE, waitUntil, (db) =>
      findStaleOutbox(db, STALE_AFTER_MS, SWEEP_LIMIT),
    );
    if (ids.length > 0) {
      await env.QUEUE.sendBatch(ids.map((id) => ({ body: { id } satisfies OutboxMessage })));
    }
    log.info("outbox.sweep", { requeued: ids.length });

    const pending = laterMessages();
    const key = await importSealKey(secrets().OUTBOX_KEY);
    await withDb(env.HYPERDRIVE, waitUntil, (db) => queuePositions(db, key, pending.add));
    const swept = await withDb(env.HYPERDRIVE, waitUntil, (db) =>
      sweepUnattachedUploads(db, UNATTACHED_AFTER_MS, UPLOAD_SWEEP_LIMIT, (rows) =>
        deleteFiles(
          env.UPLOADS,
          rows.map((r) => fileKey(r.workspaceId, r.formId, r.id)),
        ),
      ),
    );
    log.info("uploads.sweep", { deleted: swept.length });
    if (isHourlyRun(at)) {
      const cleared = await withDb(env.HYPERDRIVE, waitUntil, (db) => deletePendingVotes(db, at));
      log.info("votes.cleanup", cleared);
      const codes = await withDb(env.HYPERDRIVE, waitUntil, (db) => deleteOldEmailCodes(db, at));
      log.info("email_codes.cleanup", { deleted: codes });
      const notices = await withDb(env.HYPERDRIVE, waitUntil, (db) =>
        queueResponsesNotices(db, key, at),
      );
      for (const id of notices) pending.add({ id }, 0);
      log.info("responses.notices", { queued: notices.length });
    }
    await queueTask({ ...RELEASE_NOW, emails: isHourlyRun(at) });
    await queueTask({ task: "billing.check", endpoint: isHourlyRun(at) });
    await queueTask({ task: "domains.check" });
    if (isHourlyRun(at)) {
      await queueTask(POSTS_CHECK);
      await queueTask(PURCHASES_CHECK);
      await queueTask(INVITES_CHECK);
    }
    // Last, so a webhook failure (such as a missing key) never holds up the tasks above.
    await withDb(env.HYPERDRIVE, waitUntil, (db) => sendWebhooks(db, pending.add, isHourlyRun(at)));
    await pending.send();
  },
} satisfies ExportedHandler<Env>;

// The daily summary (Phase 3 slice 9): one outbox row per workspace with waiting
// responses, then their ids to the queue. Ids that fail to send stay unprocessed, and the
// sweeper above sends them at the next check run.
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

// The boards' weekly emails (Phase 7 slice 8), on Mondays: one outbox row per switched-on
// board, then their ids to the queue. Ids that fail to send stay unprocessed, and the
// sweeper sends them at the next check run.
async function queueWeeklyDigests(week: string): Promise<void> {
  const key = await importSealKey(secrets().OUTBOX_KEY);
  const ids = await withDb(env.HYPERDRIVE, waitUntil, (db) => queueBoardDigests(db, key, week));
  for (let i = 0; i < ids.length; i += QUEUE_BATCH) {
    const batch = ids.slice(i, i + QUEUE_BATCH);
    await env.QUEUE.sendBatch(batch.map((id) => ({ body: { id } satisfies OutboxMessage })));
  }
  log.info("board.digest.queue", { week, boards: ids.length });
}

// Where the boards live (PAGES_URL), for the weekly emails' and feedback webhooks' links.
// Read only by those jobs.
function pagesSite(): PagesSite {
  const site = parsePagesUrl(env.PAGES_URL ?? "");
  if (!site) {
    log.error("jobs.env", { error: "PAGES_URL is invalid" });
    throw new Error("PAGES_URL is invalid");
  }
  return site;
}

// The billing, domain, posts, purchases or invites check's turn, or a release's: a queue message. A failed send is
// logged; the next check run makes up for it.
async function queueTask(
  task:
    | z.infer<typeof BillingCheckTask>
    | z.infer<typeof DomainCheckTask>
    | z.infer<typeof PostsCheckTask>
    | z.infer<typeof PurchasesCheckTask>
    | z.infer<typeof InvitesCheckTask>
    | ReleaseTask,
): Promise<void> {
  try {
    await env.QUEUE.send(task);
  } catch (err) {
    log.error(task.task, { error: err instanceof Error ? err.name : "unknown" });
  }
}

/** CHECK_EVERY_MINUTES (schedule.ts); an hour, logged, when it is set to something else. */
function checkEvery(): number {
  const every = parseCheckEvery(env.CHECK_EVERY_MINUTES);
  if (every !== null) return every;
  log.error("jobs.env", {
    error: "CHECK_EVERY_MINUTES must be a whole number of minutes dividing an hour",
  });
  return 60;
}

/** A setting that counts emails (schedule.ts); none, logged, when it isn't a number. */
function emailCount(name: "HELD_EMAILS_PER_HOUR" | "INVITE_EMAILS_PER_DAY"): number {
  const most = parseEmailCount(env[name]);
  if (most !== null) return most;
  log.error("jobs.env", { error: `${name} must be a whole number up to 1000` });
  return 0;
}

// What the plans' limits held back (Phase 9 slice 5; release.ts): responses and testimonials
// as soon as there is room for them.
function releaseHeldBack(db: Db, later: Later): Promise<void> {
  const now = new Date();
  return releaseHidden({
    responsesDue: () => accountsToRelease(db),
    releaseResponses: (userId) => releaseResponses(db, userId, now),
    testimonialsDue: () => accountsToReleaseTestimonials(db),
    releaseTestimonials: (ws) => db.transaction((tx) => releaseTestimonials(tx, ws)),
    later,
  });
}

// Unlocked signups' confirmation emails: HELD_EMAILS_PER_HOUR of them, so they never crowd out
// the day's other emails, sign-in links included.
function queueHeldEmails(db: Db, key: CryptoKey, later: Later): Promise<void> {
  const now = new Date();
  return sendHeldEmails(
    {
      emailsDue: () => accountsWithHeldEmails(db, now),
      sendHeldEmail: (userId) => sendHeldEmail(db, key, pagesSite(), userId, now),
      later,
    },
    emailCount("HELD_EMAILS_PER_HOUR"),
  );
}

/**
 * Emails ALERT_EMAIL, Papertwig's owner; only logs without one. The same key again is
 * refused or answered from before, so each alert is sent once.
 */
async function sendAlert(
  alert: { subject: string; lines: string[] },
  idempotencyKey: string,
): Promise<void> {
  const to = z.email().safeParse(env.ALERT_EMAIL);
  if (!to.success) {
    log.warn("ops.alert", { alert: idempotencyKey, sent: false });
    return;
  }
  const sent = await sendEmail(
    secrets().RESEND_API_KEY,
    { from: env.EMAIL_FROM, to: to.data, ...opsAlertEmail(alert) },
    idempotencyKey,
  );
  if (!sent.ok && sent.code !== IDEMPOTENCY_KEY_USED) throw new Error(sent.code);
  log.warn("ops.alert", { alert: idempotencyKey, sent: sent.ok });
}

/**
 * Queue messages kept until the work that made them is committed, then sent together
 * (equal ones once). A failed send is logged: outbox rows are found by the next sweep,
 * and tasks by the next check run.
 */
function laterMessages(): { add: Later; send: () => Promise<void> } {
  const byKey = new Map<string, MessageSendRequest>();
  return {
    add: (body, delaySeconds) => {
      byKey.set(`${JSON.stringify(body)}@${delaySeconds}`, { body, delaySeconds });
    },
    send: async () => {
      const all = [...byKey.values()];
      byKey.clear();
      for (let i = 0; i < all.length; i += QUEUE_BATCH) {
        try {
          await env.QUEUE.sendBatch(all.slice(i, i + QUEUE_BATCH));
        } catch (err) {
          log.error("queue.later", { error: err instanceof Error ? err.name : "unknown" });
        }
      }
    },
  };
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

function runPostsCheck(db: Db, key: CryptoKey, later: Later): Promise<void> {
  const now = new Date();
  return checkPosts({
    due: (platform, limit) => postsToCheck(db, platform, now, limit),
    fetch: (url, init) => fetch(url, init),
    save: (checks) => savePostChecks(db, key, checks, now),
    later,
  });
}

async function runPurchasesCheck(db: Db, key: CryptoKey, later: Later): Promise<void> {
  const now = new Date();
  // The owners' keys are sealed as their webhook secrets are.
  const sealKey = await webhookKey();
  await checkPurchases({
    due: (limit) => purchasesToCheck(db, now, limit),
    open: (one) => openPaymentKey(sealKey, one),
    fetch: (url, init) => fetch(url, init),
    save: (one, found) => savePurchase(db, key, one, found, now),
    failed: (id, problem) => paymentsFailed(db, key, id, problem, now),
    dropRefused: () => dropRefusedPurchases(db, key, now),
    later,
  });
}

/** Testimonial invites that are due, within the day's. */
function runInvites(db: Db, key: CryptoKey, later: Later): Promise<void> {
  const perDay = emailCount("INVITE_EMAILS_PER_DAY");
  return sendInvites({
    queue: (limit) => queueInvites(db, key, { now: new Date(), perDay, limit }),
    later,
  });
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
async function runBillingCheck(db: Db, later: Later, endpoint: boolean): Promise<void> {
  const provider = billingProvider();
  if (!provider) {
    log.info("billing.check", { skipped: "off" });
    return;
  }
  try {
    const { APP_URL, OUTBOX_KEY } = secrets();
    const key = await importSealKey(OUTBOX_KEY);
    const webhookUrl = new URL("/api/billing/dodo", APP_URL).toString();
    await checkBilling({
      provider,
      transaction: (work) =>
        withWebhookStore(db, provider.name, key, () => later(RELEASE_NOW, 0), work),
      now: () => new Date(),
      webhookUrl,
      // Dodo can't reach a local app, so only deployed Workers check the endpoint.
      checkEndpoint: endpoint && webhookUrl.startsWith("https://"),
      subscriptionsToCheck: (now, limit) => subscriptionsToCheck(db, provider.name, now, limit),
      customersToCheck: (now, limit) => customersToCheck(db, provider.name, now, limit),
      markChecked: (target, at) => markChecked(db, provider.name, target, at),
      // One of each kind a day.
      alert: (alert) =>
        sendAlert(alert, `billing-alert:${alert.kind}:${new Date().toISOString().slice(0, 10)}`),
    });
  } catch (err) {
    log.error("billing.check", { error: err instanceof Error ? err.name : "unknown" });
  }
}

// Due webhook deliveries (Phase 5 slice 4), and with `prune` the old ones' cleanup. A wake-up
// is queued for each failed delivery's retry, and another run at once after a full one.
async function sendWebhooks(db: Db, later: Later, prune: boolean): Promise<void> {
  const key = await webhookKey();
  const sent = await sendDueWebhooks({
    claim: () => claimDueDeliveries(db, WEBHOOK_BATCH, WEBHOOK_HOLD_MS),
    read: (d) => readDeliveryTarget(db, key, pagesSite, d),
    finish: (d, outcome) => finishDelivery(db, d, outcome),
    fetch: (input, init) => fetch(input, init),
    now: () => new Date(),
  });
  for (const delay of wakeDelays(sent.retryAt, new Date())) later(WEBHOOKS_SEND, delay);
  if (sent.claimed === WEBHOOK_BATCH) later(WEBHOOKS_SEND, 0);
  if (sent.claimed > 0) log.info("webhook.sweep", { claimed: sent.claimed });
  if (prune) {
    log.info("webhook.prune", {
      deleted: await pruneDeliveries(db, WEBHOOK_KEEP_MS, WEBHOOK_PRUNE_LIMIT),
    });
  }
}

// Form analytics (Phase 5 slice 7) and wall views (Phase 8 exit gate): once an hour,
// Analytics Engine to stats_daily. Inside
// the minute task, not a cron of its own: the Workers Free plan allows five per account. A
// failure is logged and never stops the webhook sends after it.
async function rollUpStats(): Promise<void> {
  try {
    const rolled = await withDb(env.HYPERDRIVE, waitUntil, (db) =>
      rollUpFormStats({
        dataset: env.FORM_EVENTS_DATASET,
        query: (request) => env.FORM_EVENTS_SQL.query(request),
        save: async (stats, walls) =>
          (await saveDailyStats(db, stats)) + (await saveWallViews(db, walls)),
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
// minute each (db waitlist-position.ts), sent with the batch. A nudge (a confirm or a
// removal, a minute later) or a check run starts it; while a change still waits for its
// minute, another nudge follows a minute later.
async function queuePositions(db: Db, key: CryptoKey, later: Later): Promise<void> {
  const { ids, waiting } = await queueDuePositions(db, key, POSITIONS_LIMIT);
  for (const id of ids) later({ id }, 0);
  if (waiting) later(POSITIONS_NUDGE, POSITIONS_NUDGE_DELAY_S);
  log.info("positions.queue", { waitlists: ids.length, waiting });
}
