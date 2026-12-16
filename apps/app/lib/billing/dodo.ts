import {
  type BillingLink,
  type BillingProvider,
  type BillingWebhook,
  type PaidPlanKey,
  readSubscriptionStatus,
} from "@papertwig/core/billing";
import { verifyStandardWebhook } from "@papertwig/core/webhook-verify";
import { log } from "@papertwig/platform/log";
import DodoPayments from "dodopayments";
import { z } from "zod";
import type { BillingConfig } from "./config.ts";

// The Dodo Payments adapter (ARCHITECTURE.md, Billing): a customer per person, a checkout
// for one plan, the customer portal, and webhooks (slice 2): verified on the raw body, then
// the subscription read again from Dodo, so the order events arrive in never matters.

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
  }>;
  retrievePayment(paymentId: string): Promise<{ subscription_id?: string | null }>;
};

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

/** Subscription events name the subscription; refunds and disputes only the payment. */
function subjectOf(event: z.infer<typeof DodoEvent>): BillingWebhook["subject"] {
  const { type, data } = event;
  if (type.startsWith("subscription.")) {
    return data.subscription_id ? { kind: "subscription", id: data.subscription_id } : null;
  }
  if (type.startsWith("refund.") || type.startsWith("dispute.")) {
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
  const status =
    typeof err === "object" && err !== null && "status" in err && typeof err.status === "number"
      ? err.status
      : undefined;
  log.error("billing.dodo", {
    op,
    status,
    error: err instanceof Error ? err.name : "unknown",
  });
  return { ok: false, error: "unavailable" };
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
  const planOfProduct = (productId: string): PaidPlanKey | null => {
    for (const plan of ["starter", "pro"] as const) {
      if (Object.values(config.products[plan]).includes(productId)) return plan;
    }
    return null;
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
        const end = new Date(sub.next_billing_date);
        return {
          ok: true,
          subscription: {
            subscriptionId: sub.subscription_id,
            customerId: sub.customer.customer_id,
            planKey: planOfProduct(sub.product_id),
            status,
            currentPeriodEnd: Number.isNaN(end.getTime()) ? null : end,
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
  };
}
