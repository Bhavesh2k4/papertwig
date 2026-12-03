import { withDb } from "@/db/client.ts";
import { billingProvider } from "@/lib/billing/index.ts";
import { handleBillingWebhook } from "@/lib/billing/webhook.ts";

export const dynamic = "force-dynamic";

// Dodo calls this server to server. No session, no Origin: the signature is the only
// authorisation. Pages hosts never reach it (proxy.ts serves only /p/* there).
export async function POST(request: Request): Promise<Response> {
  const requestId = crypto.randomUUID();
  // Read the body once, as text, before anything parses it: the signature covers these bytes.
  const rawBody = await request.text();
  try {
    const result = await withDb((db) => handleBillingWebhook(db, billingProvider(), rawBody, request.headers));
    // IDs and outcome only: never the body, email or headers.
    console.log(JSON.stringify({ op: "billing.webhook", requestId, outcome: result.outcome, eventId: result.eventId, type: result.type }));
    return Response.json({ ok: result.status === 200 }, { status: result.status });
  } catch (err) {
    const e = err as { name?: unknown; code?: unknown };
    console.error(JSON.stringify({ op: "billing.webhook", requestId, name: e?.name, code: e?.code }));
    return Response.json({ ok: false }, { status: 500 });
  }
}
