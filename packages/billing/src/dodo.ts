import {
  type BillingLink,
  type BillingProvider,
  type BillingWebhook,
  type ChangeFailure,
  EXTRA_KINDS,
  type Extras,
  type PaymentOutcome,
  type PlanChoice,
  readSubscriptionStatus,
} from "@papertwig/core/billing";
import { type ExtraKind, extraPriceOf } from "@papertwig/core/plans";
import { verifyStandardWebhook } from "@papertwig/core/webhook-verify";
import { log } from "@papertwig/platform/log";
import DodoPayments from "dodopayments";
import { z } from "zod";
import type { BillingConfig } from "./config.ts";
import { endpointProblem } from "./dodo-events.ts";

// The Dodo Payments adapter (ARCHITECTURE.md, Billing): a customer per person, a checkout
// for one plan, the customer portal, and webhooks (slice 2): verified on the raw body, then
// the subscription read again from Dodo, so the order events arrive in never matters. Slice
// 4: switching plan or interval, undoing a switch or a cancel set for the period's end.
// Slice 6: extra custom domains, an add-on on the Pro subscription at its interval; Phase
// 6b slice 4: extra seats, the same on Starter and Pro. Dodo drops every add-on a plan
// change leaves out, so each change carries them (or, to Starter, drops extra domains,
// which are Pro's).

/** The SDK calls we make, so tests can stand in for Dodo. */
export type DodoApi = {
  createCustomer(params: {
    email: string;
    name: string;
    metadata: Record<string, string>;
  }): Promise<{ customer_id: string }>;
  createCheckoutSession(params: {
    product_cart: { product_id: string; quantity: number }[];
    customer: { customer_id: string };
    return_url: string;
    cancel_url: string;
    metadata: Record<string, string>;
    require_terms_acceptance: boolean;
    mandate_min_amount_inr_paise: number;
  }): Promise<{ checkout_url?: string | null }>;
  createPortalSession(
    customerId: string,
    params: { return_url: string },
  ): Promise<{ link: string }>;
  retrieveSubscription(subscriptionId: string): Promise<{
    subscription_id: string;
    customer: { customer_id: string };
    product_id: string;
    status: string;
    next_billing_date: string;
    cancel_at_next_billing_date: boolean;
    addons?: Addon[] | null;
    scheduled_change?: {
      product_id: string;
      effective_at: string;
      addons?: Addon[] | null;
    } | null;
  }>;
  retrievePayment(
    paymentId: string,
  ): Promise<{ subscription_id?: string | null; status?: string | null }>;
  changePlan(
    subscriptionId: string,
    params: ChangePlanParams,
  ): Promise<{ payment_id?: string | null }>;
  previewChangePlan(
    subscriptionId: string,
    params: ChangePlanParams,
  ): Promise<{ immediate_charge: { summary: { total_amount: number; currency: string } } }>;
  cancelChangePlan(subscriptionId: string): Promise<unknown>;
  updateSubscription(
    subscriptionId: string,
    params: { cancel_at_next_billing_date: boolean },
  ): Promise<unknown>;
  /** One page of a customer's subscriptions; few people have more than one. */
  listSubscriptions(customerId: string): Promise<{ subscription_id: string; created_at: string }[]>;
  /** Every webhook endpoint of the business (a handful). */
  listWebhooks(): Promise<
    { url: string; disabled?: boolean | null; filter_types?: string[] | null }[]
  >;
};

type Addon = { addon_id: string; quantity: number };

export type ChangePlanParams = {
  product_id: string;
  quantity: number;
  addons: Addon[];
  // Extra domains added on a monthly plan are free until the renewal (owner, 2026-12-16);
  // extra seats are charged for the rest of the period now (owner, 2026-12-17).
  // A change at the renewal must be full_immediately (Dodo answers 422 to any other): its
  // payment replaces the renewal's, at the new price, and nothing is charged before.
  proration_billing_mode: "prorated_immediately" | "do_not_bill" | "full_immediately";
  effective_at: "immediately" | "next_billing_date";
  // A switch up now waits for its payment: a declined card leaves the plan as it was, and
  // we give the new plan meanwhile (core settleUpgrade). A switch down at the period's end
  // happens whatever its payment does: the person asked to pay less, so a failed payment
  // is retried at the lower price, never the old one (owner, 2026-12-16).
  on_payment_failure: "prevent_change" | "apply_change";
  // A new switch replaces one waiting for the period's end.
  cancel_scheduled_change_plan: boolean;
};

// An Indian card's e-mandate lets Dodo charge up to this without the customer authorising
// again; Dodo's default is ₹15,000, below Pro yearly with tax, so a switch from monthly to
// Pro yearly would fail (owner, 2026-12-16). In paise. Other cards ignore it.
export const MANDATE_LIMIT_INR_PAISE = 2_500_000;

// A button waits on these, so give up sooner than the SDK's minute, and retry once.
const TIMEOUT_MS = 10_000;

export function dodoApi(config: BillingConfig): DodoApi {
  const client = new DodoPayments({
    bearerToken: config.apiKey,
    environment: config.environment,
    timeout: TIMEOUT_MS,
    maxRetries: 1,
  });
  return {
    createCustomer: (params) => client.customers.create(params),
    createCheckoutSession: (params) => client.checkoutSessions.create(params),
    createPortalSession: (customerId, params) =>
      client.customers.customerPortal.create(customerId, params),
    retrieveSubscription: (subscriptionId) => client.subscriptions.retrieve(subscriptionId),
    retrievePayment: (paymentId) => client.payments.retrieve(paymentId),
    changePlan: (subscriptionId, params) => client.subscriptions.changePlan(subscriptionId, params),
    previewChangePlan: (subscriptionId, params) =>
      client.subscriptions.previewChangePlan(subscriptionId, params),
    cancelChangePlan: (subscriptionId) => client.subscriptions.cancelChangePlan(subscriptionId),
    updateSubscription: (subscriptionId, params) =>
      client.subscriptions.update(subscriptionId, params),
    listSubscriptions: async (customerId) =>
      (await client.subscriptions.list({ customer_id: customerId, page_size: 20 })).items,
    listWebhooks: async () => {
      const all = [];
      for await (const endpoint of client.webhooks.list()) all.push(endpoint);
      return all;
    },
  };
}

// The part of an event we read: what it is and what it is about. Everything else in the
// body (the customer's name and email among it) is neither kept nor logged. Either id may be
// null: subscription events carry `payment_id`, set only on `subscription.renewed`.
const DodoEvent = z.object({
  type: z.string().min(1).max(100),
  data: z.object({
    subscription_id: z.string().min(1).max(200).nullish(),
    payment_id: z.string().min(1).max(200).nullish(),
  }),
});

/**
 * Subscription events name the subscription; payments, refunds and disputes the payment
 * (a payment's end settles an upgrade waiting for it, core settleUpgrade).
 */
function subjectOf(event: z.infer<typeof DodoEvent>): BillingWebhook["subject"] {
  const { type, data } = event;
  if (type.startsWith("subscription.")) {
    return data.subscription_id ? { kind: "subscription", id: data.subscription_id } : null;
  }
  if (type.startsWith("payment.") || type.startsWith("refund.") || type.startsWith("dispute.")) {
    return data.payment_id ? { kind: "payment", id: data.payment_id } : null;
  }
  return null;
}

function parseEvent(rawBody: string): z.infer<typeof DodoEvent> | null {
  try {
    const parsed = DodoEvent.safeParse(JSON.parse(rawBody));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

/** Links we send people to must be Dodo's own pages, over HTTPS. */
export function isDodoUrl(value: string | null | undefined): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    const host = url.hostname;
    return (
      url.protocol === "https:" &&
      (host === "dodopayments.com" || host.endsWith(".dodopayments.com"))
    );
  } catch {
    return false;
  }
}

// Never the error's message: Dodo's can repeat what was sent, the customer's email included.
function failed(op: string, err: unknown): { ok: false; error: "unavailable" } {
  log.error("billing.dodo", {
    op,
    status: statusOf(err),
    error: err instanceof Error ? err.name : "unknown",
  });
  return { ok: false, error: "unavailable" };
}

function statusOf(err: unknown): number | undefined {
  return typeof err === "object" &&
    err !== null &&
    "status" in err &&
    typeof err.status === "number"
    ? err.status
    : undefined;
}

/** Dodo answers 409 while another change waits for its payment: not an outage. */
function changeFailed(op: string, err: unknown): ChangeFailure {
  if (statusOf(err) === 409) {
    log.warn("billing.dodo", { op, status: 409 });
    return { ok: false, error: "busy" };
  }
  return failed(op, err);
}

/** Dodo's payment statuses, reduced to whether an upgrade waiting on one may settle. */
export function paymentOutcomeOf(status: string | null | undefined): PaymentOutcome {
  if (status === "succeeded") return "succeeded";
  if (status === "failed" || status === "cancelled") return "failed";
  return "processing";
}

function link(op: string, url: string | null | undefined): BillingLink {
  if (isDodoUrl(url)) return { ok: true, url };
  log.error("billing.dodo", { op, error: "bad_url" });
  return { ok: false, error: "unavailable" };
}

export function createDodoProvider(
  config: BillingConfig,
  api: DodoApi,
  webhookKey: string | null,
): BillingProvider {
  const choiceOfProduct = (productId: string): PlanChoice | null => {
    for (const plan of ["starter", "pro"] as const) {
      for (const interval of ["monthly", "yearly"] as const) {
        if (config.products[plan][interval] === productId) return { plan, interval };
      }
    }
    return null;
  };
  const date = (value: string | null | undefined): Date | null => {
    const parsed = value ? new Date(value) : null;
    return parsed && !Number.isNaN(parsed.getTime()) ? parsed : null;
  };
  const addonIds = (kind: ExtraKind) => new Set(Object.values(config.addons[kind] ?? {}));
  const ours = new Set(EXTRA_KINDS.flatMap((kind) => [...addonIds(kind)]));
  /** The extras of `kind` among add-ons (either interval's). */
  const countOf = (kind: ExtraKind, addons: Addon[] | null | undefined): number => {
    const ids = addonIds(kind);
    return (addons ?? []).filter((a) => ids.has(a.addon_id)).reduce((n, a) => n + a.quantity, 0);
  };
  const countsOf = (addons: Addon[] | null | undefined): Extras => ({
    domains: countOf("domains", addons),
    seats: countOf("seats", addons),
  });
  /**
   * The add-ons for `target`: any not ours as they are, and each extra at its interval, on
   * a plan that sells it (a switch to Starter drops extra domains, which are Pro's).
   */
  const addonsFor = (target: PlanChoice, counts: Extras, now: Addon[] | null | undefined) => {
    const others = (now ?? []).filter((a) => !ours.has(a.addon_id));
    const extras = EXTRA_KINDS.flatMap((kind) => {
      const addon = config.addons[kind]?.[target.interval];
      const sold = addon && extraPriceOf(target.plan, kind) !== null && counts[kind] > 0;
      return sold ? [{ addon_id: addon, quantity: counts[kind] }] : [];
    });
    return [...others, ...extras];
  };
  type DodoSubscription = Awaited<ReturnType<DodoApi["retrieveSubscription"]>>;
  /**
   * The extras a change keeps: each kind's from a change waiting for the period's end, when
   * that change's plan sells it (it holds fewer set for the renewal), else today's.
   */
  const extrasToCarry = (sub: DodoSubscription): Extras => {
    const next = sub.scheduled_change;
    const nextChoice = next ? choiceOfProduct(next.product_id) : null;
    const today = countsOf(sub.addons);
    const waiting = countsOf(next?.addons);
    const pick = (kind: ExtraKind) =>
      nextChoice && extraPriceOf(nextChoice.plan, kind) !== null ? waiting[kind] : today[kind];
    return { domains: pick("domains"), seats: pick("seats") };
  };
  const changeParams = (
    target: PlanChoice,
    when: "now" | "period_end",
    sub: DodoSubscription,
  ): ChangePlanParams => ({
    product_id: config.products[target.plan][target.interval],
    quantity: 1,
    addons: addonsFor(target, extrasToCarry(sub), sub.addons),
    proration_billing_mode: when === "now" ? "prorated_immediately" : "full_immediately",
    effective_at: when === "now" ? "immediately" : "next_billing_date",
    on_payment_failure: when === "now" ? "prevent_change" : "apply_change",
    cancel_scheduled_change_plan: true,
  });
  /**
   * The params that set one extra of a subscription whose plan sells it; null otherwise.
   * More now keeps today's other extras (the app refuses more while a change waits); fewer
   * at the period's end keeps the other's count set for the renewal, if any.
   */
  const extrasParams = (
    sub: DodoSubscription,
    kind: ExtraKind,
    extras: number,
    when: "now" | "period_end",
  ): ChangePlanParams | null => {
    const current = choiceOfProduct(sub.product_id);
    if (!current || extraPriceOf(current.plan, kind) === null || !config.addons[kind]) {
      return null;
    }
    const counts = { ...(when === "now" ? countsOf(sub.addons) : extrasToCarry(sub)) };
    counts[kind] = extras;
    // More now: the rest of the period's part, given once paid. Extra domains on monthly
    // are free until the renewal (owner, 2026-12-16). Fewer: nothing now; the renewal
    // charges the new price.
    const freeUntilRenewal = kind === "domains" && current.interval === "monthly";
    return {
      product_id: sub.product_id,
      quantity: 1,
      addons: addonsFor(current, counts, sub.addons),
      proration_billing_mode:
        when === "period_end"
          ? "full_immediately"
          : freeUntilRenewal
            ? "do_not_bill"
            : "prorated_immediately",
      effective_at: when === "now" ? "immediately" : "next_billing_date",
      on_payment_failure: when === "now" ? "prevent_change" : "apply_change",
      // Fewer at the period's end replaces a waiting change of the extras.
      cancel_scheduled_change_plan: when === "period_end",
    };
  };

  return {
    name: "dodo",

    async createCustomer({ userId, email, name }) {
      try {
        const customer = await api.createCustomer({
          email,
          // Dodo needs a name; a person who has not set one gets their email's name part.
          name: name.trim() || email.split("@")[0] || "Customer",
          metadata: { user_id: userId },
        });
        return { ok: true, customerId: customer.customer_id };
      } catch (err) {
        return failed("customer", err);
      }
    },

    async createCheckout({ userId, customerId, plan, interval, returnUrl, cancelUrl }) {
      try {
        const session = await api.createCheckoutSession({
          product_cart: [{ product_id: config.products[plan][interval], quantity: 1 }],
          customer: { customer_id: customerId },
          return_url: returnUrl,
          cancel_url: cancelUrl,
          metadata: { user_id: userId, plan, interval },
          // A required tick box linking to the Terms, Refund and Privacy pages set on the
          // Dodo brand (Phase 6 slice 3); Dodo keeps the acceptance on the payment. Dodo
          // refuses the session if the brand has no policy links, so set them first.
          require_terms_acceptance: true,
          mandate_min_amount_inr_paise: MANDATE_LIMIT_INR_PAISE,
        });
        return link("checkout", session.checkout_url);
      } catch (err) {
        return failed("checkout", err);
      }
    },

    async createPortal({ customerId, returnUrl }) {
      try {
        const session = await api.createPortalSession(customerId, { return_url: returnUrl });
        return link("portal", session.link);
      } catch (err) {
        return failed("portal", err);
      }
    },

    verifyWebhook(rawBody, headers) {
      if (!webhookKey) return null;
      const verified = verifyStandardWebhook(rawBody, headers, webhookKey);
      if (!verified) return null;
      const event = parseEvent(rawBody);
      if (!event) return null;
      return { id: verified.id, type: event.type, subject: subjectOf(event) };
    },

    async getSubscription(subscriptionId) {
      try {
        const sub = await api.retrieveSubscription(subscriptionId);
        const status = readSubscriptionStatus(sub.status);
        // A status Dodo adds later: fail, so the event is retried and the failure seen.
        if (!status) return failed("subscription", new Error("unknown_status"));
        const choice = choiceOfProduct(sub.product_id);
        const next = sub.scheduled_change;
        const nextChoice = next ? choiceOfProduct(next.product_id) : null;
        const nextAt = date(next?.effective_at);
        return {
          ok: true,
          subscription: {
            subscriptionId: sub.subscription_id,
            customerId: sub.customer.customer_id,
            planKey: choice?.plan ?? null,
            interval: choice?.interval ?? null,
            status,
            currentPeriodEnd: date(sub.next_billing_date),
            cancelAtPeriodEnd: sub.cancel_at_next_billing_date,
            scheduledChange:
              nextChoice && nextAt
                ? {
                    ...nextChoice,
                    at: nextAt,
                    extraDomains: countOf("domains", next?.addons),
                    extraSeats: countOf("seats", next?.addons),
                  }
                : null,
            extraDomains: countOf("domains", sub.addons),
            extraSeats: countOf("seats", sub.addons),
          },
        };
      } catch (err) {
        return failed("subscription", err);
      }
    },

    async subscriptionOfPayment(paymentId) {
      try {
        const payment = await api.retrievePayment(paymentId);
        return { ok: true, subscriptionId: payment.subscription_id ?? null };
      } catch (err) {
        return failed("payment", err);
      }
    },

    async previewChange(subscriptionId, target) {
      try {
        const sub = await api.retrieveSubscription(subscriptionId);
        const preview = await api.previewChangePlan(
          subscriptionId,
          changeParams(target, "now", sub),
        );
        const { total_amount, currency } = preview.immediate_charge.summary;
        return { ok: true, amount: total_amount, currency };
      } catch (err) {
        return changeFailed("preview_change", err);
      }
    },

    async changePlan(subscriptionId, target, when) {
      try {
        const sub = await api.retrieveSubscription(subscriptionId);
        const changed = await api.changePlan(subscriptionId, changeParams(target, when, sub));
        return { ok: true, paymentId: changed.payment_id ?? null };
      } catch (err) {
        return changeFailed("change_plan", err);
      }
    },

    async setExtras(subscriptionId, kind, extras, when) {
      try {
        const sub = await api.retrieveSubscription(subscriptionId);
        const params = extrasParams(sub, kind, extras, when);
        if (!params) return failed(`extra_${kind}`, new Error("not_sold"));
        const changed = await api.changePlan(subscriptionId, params);
        return { ok: true, paymentId: changed.payment_id ?? null };
      } catch (err) {
        return changeFailed(`extra_${kind}`, err);
      }
    },

    async previewExtras(subscriptionId, kind, extras) {
      try {
        const sub = await api.retrieveSubscription(subscriptionId);
        const params = extrasParams(sub, kind, extras, "now");
        if (!params) return failed(`preview_extra_${kind}`, new Error("not_sold"));
        const preview = await api.previewChangePlan(subscriptionId, params);
        const { total_amount, currency } = preview.immediate_charge.summary;
        return { ok: true, amount: total_amount, currency };
      } catch (err) {
        return changeFailed(`preview_extra_${kind}`, err);
      }
    },

    async cancelScheduledChange(subscriptionId) {
      try {
        await api.cancelChangePlan(subscriptionId);
        return { ok: true };
      } catch (err) {
        return changeFailed("cancel_change", err);
      }
    },

    async resume(subscriptionId) {
      try {
        await api.updateSubscription(subscriptionId, { cancel_at_next_billing_date: false });
        return { ok: true };
      } catch (err) {
        return changeFailed("resume", err);
      }
    },

    async paymentOutcome(paymentId) {
      try {
        const payment = await api.retrievePayment(paymentId);
        return { ok: true, outcome: paymentOutcomeOf(payment.status) };
      } catch (err) {
        return failed("payment_outcome", err);
      }
    },

    async subscriptionsOf(customerId) {
      try {
        const subs = await api.listSubscriptions(customerId);
        const newest = [...subs].sort((a, b) => b.created_at.localeCompare(a.created_at));
        return { ok: true, subscriptionIds: newest.map((s) => s.subscription_id) };
      } catch (err) {
        return failed("list_subscriptions", err);
      }
    },

    async webhookEndpoint(url) {
      try {
        const found = (await api.listWebhooks()).find((w) => w.url === url);
        return {
          ok: true,
          problem: endpointProblem(
            found
              ? { disabled: found.disabled === true, eventTypes: found.filter_types ?? null }
              : null,
          ),
        };
      } catch (err) {
        return failed("webhook_endpoint", err);
      }
    },
  };
}
