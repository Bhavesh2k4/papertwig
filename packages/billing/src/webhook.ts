import {
  type BillingInterval,
  type BillingProvider,
  type PaidPlanKey,
  type PendingUpgrade,
  type ProviderSubscription,
  type ScheduledChange,
  type SubscriptionStatus,
  settleUpgrade,
} from "@papertwig/core/billing";
import { readCapped } from "@papertwig/core/upload";
import { log } from "@papertwig/platform/log";

// Incoming billing webhooks (Phase 6 slice 2; ARCHITECTURE.md, Billing). Verified on the raw
// body, then in one transaction: record the event's id (a retry or replay stops there), lock
// its subscription, read the subscription again from the provider and save it. Reading it
// again under the lock means the order events arrive in never matters (owner, 2026-12-16).
// Any failure rolls the whole event back and answers 500, so the provider sends it again.

/** Larger bodies are refused unread; Dodo's events are a few KB. */
export const WEBHOOK_BODY_MAX = 64 * 1024;

export type SavedState = {
  providerCustomerId: string;
  providerSubscriptionId: string;
  planKey: PaidPlanKey;
  interval: BillingInterval | null;
  status: SubscriptionStatus;
  currentPeriodEnd: Date | null;
  cancelAtPeriodEnd: boolean;
  scheduledChange: ScheduledChange | null;
  extraDomains: number;
  extraSeats: number;
};

/** The database work of one event, inside its transaction. */
export type WebhookStore = {
  /** False when this event id was handled before. */
  record(event: { eventId: string; type: string }): Promise<boolean>;
  lock(providerSubscriptionId: string): Promise<void>;
  userOf(providerCustomerId: string): Promise<string | null>;
  /** The upgrade the person's subscription waits on, with that subscription's id. */
  pendingUpgrade(
    userId: string,
  ): Promise<(PendingUpgrade & { providerSubscriptionId: string }) | null>;
  markPending(providerSubscriptionId: string, pending: PendingUpgrade): Promise<void>;
  save(
    userId: string,
    state: SavedState,
    upgrade: "keep" | "clear" | "failed",
  ): Promise<"saved" | "unchanged" | "kept">;
};

export type WebhookDeps = {
  /** Null while billing or its webhook key is not set up: answered 503, sent again later. */
  provider: BillingProvider | null;
  transaction<T>(fn: (store: WebhookStore) => Promise<T>): Promise<T>;
};

export type WebhookOutcome =
  | "saved"
  | "unchanged"
  | "kept"
  | "duplicate"
  | "ignored"
  | "not_ours"
  | "refused"
  | "too_big"
  | "off"
  | "failed";

const STATUS: Readonly<Record<WebhookOutcome, number>> = {
  saved: 200,
  unchanged: 200,
  kept: 200,
  duplicate: 200,
  ignored: 200,
  not_ours: 200,
  refused: 401,
  too_big: 413,
  off: 503,
  failed: 500,
};

/** Thrown inside the transaction so the event's row goes too and the provider retries. */
class Retry extends Error {}

export async function handleBillingWebhook(deps: WebhookDeps, request: Request): Promise<Response> {
  const outcome = await handle(deps, request);
  return new Response(null, { status: STATUS[outcome] });
}

async function readBody(request: Request): Promise<string | "too_big" | null> {
  const declared = Number(request.headers.get("content-length") ?? 0);
  if (declared > WEBHOOK_BODY_MAX) return "too_big";
  const bytes = await readCapped(request.body, WEBHOOK_BODY_MAX);
  if (bytes === "too_big") return bytes;
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: false }).decode(bytes);
  } catch {
    return null;
  }
}

async function handle(deps: WebhookDeps, request: Request): Promise<WebhookOutcome> {
  const { provider } = deps;
  if (!provider) return done("off");
  const body = await readBody(request);
  if (body === "too_big") return done("too_big");
  const event = body === null ? null : provider.verifyWebhook(body, request.headers);
  if (!event) return done("refused");
  const meta = { eventId: event.id, type: event.type };
  // Events that change no plan are answered and dropped: nothing to do twice.
  if (!event.subject) return done("ignored", meta);

  let subscriptionId = event.subject.id;
  if (event.subject.kind === "payment") {
    const found = await provider.subscriptionOfPayment(event.subject.id);
    if (!found.ok) return done("failed", meta);
    // A refund or dispute of a payment that was no subscription's: no plan to change.
    if (!found.subscriptionId) return done("ignored", meta);
    subscriptionId = found.subscriptionId;
  }

  try {
    const outcome = await deps.transaction(async (store) => {
      if (!(await store.record(meta))) return "duplicate" as const;
      await store.lock(subscriptionId);
      const current = await provider.getSubscription(subscriptionId);
      if (!current.ok) throw new Retry();
      return apply(store, provider, current.subscription);
    });
    return done(outcome, meta);
  } catch (err) {
    if (!(err instanceof Retry)) {
      log.error("billing.webhook", { ...meta, error: err instanceof Error ? err.name : "unknown" });
    }
    return done("failed", meta);
  }
}

/** Thrown when an upgrade's payment can't be read: the event is retried, the sync gives up. */
class PaymentUnread extends Retry {}

async function apply(
  store: WebhookStore,
  provider: BillingProvider,
  sub: ProviderSubscription,
): Promise<"saved" | "unchanged" | "kept" | "not_ours"> {
  const { planKey } = sub;
  // Another product on the same Dodo account, or a customer we did not make: not ours.
  if (!planKey) return "not_ours";
  const userId = await store.userOf(sub.customerId);
  if (!userId) return "not_ours";
  // An upgrade waiting for its payment: kept on the new plan once the provider has it, back
  // to the old one if the payment failed (core settleUpgrade). Another subscription's
  // upgrade is dropped by save.
  const pending = await store.pendingUpgrade(userId);
  const upgrade =
    pending && pending.providerSubscriptionId === sub.subscriptionId
      ? await settleUpgrade(pending, sub, async () => {
          const read = await provider.paymentOutcome(pending.paymentId);
          if (!read.ok) throw new PaymentUnread();
          return read.outcome;
        })
      : "keep";
  return store.save(
    userId,
    {
      providerCustomerId: sub.customerId,
      providerSubscriptionId: sub.subscriptionId,
      planKey,
      interval: sub.interval,
      status: sub.status,
      currentPeriodEnd: sub.currentPeriodEnd,
      cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
      scheduledChange: sub.scheduledChange,
      extraDomains: sub.extraDomains,
      extraSeats: sub.extraSeats,
    },
    upgrade,
  );
}

/**
 * Reads a subscription again and saves it, as an event would, after the Plan page changed it
 * (Phase 6 slice 4), so the page shows the change before the webhook arrives. Same lock as
 * the webhook's, so the two never save an older state last. `pending` records an upgrade
 * that waits for its payment first, so its plan is given even if the provider can't be read
 * now; the webhook settles it later. False if the provider could not be read.
 */
export async function syncSubscription(
  deps: SyncDeps,
  subscriptionId: string,
  pending?: PendingUpgrade,
): Promise<boolean> {
  return (await resync(deps, subscriptionId, pending)) !== "unread";
}

export type SyncDeps = { provider: BillingProvider; transaction: WebhookDeps["transaction"] };

/**
 * What reading a subscription again found: "saved" changed our row (the regular check, slice
 * 5, reads that as an event that never arrived), "unchanged" matched it. "unread" when the
 * provider (or an upgrade's payment) could not be read, or saving failed (logged).
 */
export type SyncOutcome = "saved" | "unchanged" | "kept" | "not_ours" | "unread";

export async function resync(
  deps: SyncDeps,
  subscriptionId: string,
  pending?: PendingUpgrade,
): Promise<SyncOutcome> {
  try {
    return await deps.transaction(async (store) => {
      await store.lock(subscriptionId);
      if (pending) await store.markPending(subscriptionId, pending);
      const current = await deps.provider.getSubscription(subscriptionId);
      if (!current.ok) return "unread" as const;
      try {
        return await apply(store, deps.provider, current.subscription);
      } catch (err) {
        // Keep the upgrade recorded; the payment's webhook settles it.
        if (err instanceof PaymentUnread) return "unread" as const;
        throw err;
      }
    });
  } catch (err) {
    log.error("billing.sync", { error: err instanceof Error ? err.name : "unknown" });
    return "unread";
  }
}

// Ids and types only: an event's body carries the customer's name and email.
function done(
  outcome: WebhookOutcome,
  meta: { eventId?: string; type?: string } = {},
): WebhookOutcome {
  const level = outcome === "failed" ? "error" : outcome === "refused" ? "warn" : "info";
  const notable = meta.type?.startsWith("refund.") || meta.type?.startsWith("dispute.");
  log[notable && level === "info" ? "warn" : level]("billing.webhook", { ...meta, outcome });
  return outcome;
}
