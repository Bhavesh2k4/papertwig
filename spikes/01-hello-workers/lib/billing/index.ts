import { env } from "cloudflare:workers";
import { createDodoProvider } from "./dodo.ts";
import type { BillingProvider } from "./provider.ts";

// Spike only: in apps/ the bindings belong in packages/platform.
export function billingProvider(): BillingProvider {
  return createDodoProvider({
    apiKey: env.DODO_PAYMENTS_API_KEY,
    webhookKey: env.DODO_PAYMENTS_WEBHOOK_KEY,
    productId: env.DODO_PRODUCT_ID,
  });
}
