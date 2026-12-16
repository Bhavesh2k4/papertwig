import type { BillingLink, BillingProvider } from "@papertwig/core/billing";
import { log } from "@papertwig/platform/log";
import DodoPayments from "dodopayments";
import type { BillingConfig } from "./config.ts";

// The Dodo Payments adapter (ARCHITECTURE.md, Billing). Only the calls slice 1 needs:
// a customer per person, a checkout for one plan, and the customer portal. Webhooks
// arrive in slice 2.

/** The three SDK calls we make, so tests can stand in for Dodo. */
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
  }): Promise<{ checkout_url?: string | null }>;
  createPortalSession(
    customerId: string,
    params: { return_url: string },
  ): Promise<{ link: string }>;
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
  };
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

export function createDodoProvider(config: BillingConfig, api: DodoApi): BillingProvider {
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
  };
}
