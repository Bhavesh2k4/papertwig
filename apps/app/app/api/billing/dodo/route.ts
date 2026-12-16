import { handleBillingWebhook } from "@/lib/billing/webhook.ts";
import { billingWebhookDeps } from "@/lib/server.ts";

// Dodo Payments' webhooks (Phase 6 slice 2). No session and no origin check: the signature
// on the raw body is the check (lib/billing/webhook.ts).
export const dynamic = "force-dynamic";

export function POST(request: Request): Promise<Response> {
  return handleBillingWebhook(billingWebhookDeps(), request);
}
