import DodoPayments from "dodopayments";
import { Webhook, WebhookVerificationError } from "standardwebhooks";
import { z } from "zod";
import { type BillingProvider, SUBSCRIPTION_STATUSES, type VerifyResult } from "./provider.ts";

// Dodo signs webhooks with the Standard Webhooks scheme: HMAC over "id.timestamp.body",
// timestamp within 5 minutes. Spike: test mode only, so a live key can never be used here.

export type DodoConfig = { apiKey: string; webhookKey: string; productId: string };

const IsoDate = z.iso.datetime({ offset: true });
const Id = z.string().min(1).max(200);

const Envelope = z.object({ type: z.string().min(1).max(100), timestamp: IsoDate, data: z.unknown() });
const SubscriptionData = z.object({
  subscription_id: Id,
  customer: z.object({ customer_id: Id }),
  status: z.enum(SUBSCRIPTION_STATUSES),
  next_billing_date: IsoDate.nullish(),
  metadata: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).nullish(),
});
const WorkspaceId = z.string().min(1).max(200);

export function createDodoProvider(cfg: DodoConfig): BillingProvider {
  const webhook = new Webhook(cfg.webhookKey);
  let client: DodoPayments | undefined;

  return {
    name: "dodo",

    async createCheckout({ workspaceId, customerEmail, returnUrl }) {
      client ??= new DodoPayments({ bearerToken: cfg.apiKey, environment: "test_mode" });
      const session = await client.checkoutSessions.create({
        product_cart: [{ product_id: cfg.productId, quantity: 1 }],
        customer: { email: customerEmail },
        return_url: returnUrl,
        metadata: { workspace_id: workspaceId },
      });
      if (!session.checkout_url) throw new Error("checkout session has no url");
      return { url: session.checkout_url };
    },

    verifyWebhook(rawBody, headers): VerifyResult {
      const h = {
        "webhook-id": headers.get("webhook-id") ?? "",
        "webhook-timestamp": headers.get("webhook-timestamp") ?? "",
        "webhook-signature": headers.get("webhook-signature") ?? "",
      };
      try {
        webhook.verify(rawBody, h, { jsonParse: false });
      } catch (err) {
        if (err instanceof WebhookVerificationError) return { ok: false, error: "bad_signature" };
        throw err;
      }
      return parseEvent(h["webhook-id"], rawBody);
    },
  };
}

function parseEvent(eventId: string, rawBody: string): VerifyResult {
  let json: unknown;
  try {
    json = JSON.parse(rawBody);
  } catch {
    return { ok: false, error: "bad_payload" };
  }
  const env = Envelope.safeParse(json);
  if (!env.success || !Id.safeParse(eventId).success) return { ok: false, error: "bad_payload" };
  const { type, timestamp, data } = env.data;
  const occurredAt = new Date(timestamp);
  if (!type.startsWith("subscription.")) return { ok: true, event: { eventId, type, occurredAt, subscription: null } };

  const sub = SubscriptionData.safeParse(data);
  if (!sub.success) return { ok: false, error: "bad_payload" };
  const ws = WorkspaceId.safeParse(sub.data.metadata?.workspace_id);
  return {
    ok: true,
    event: {
      eventId,
      type,
      occurredAt,
      subscription: {
        workspaceId: ws.success ? ws.data : null,
        customerId: sub.data.customer.customer_id,
        subscriptionId: sub.data.subscription_id,
        status: sub.data.status,
        currentPeriodEnd: sub.data.next_billing_date ? new Date(sub.data.next_billing_date) : null,
      },
    },
  };
}
