import { insertBillingEvent, upsertSubscription, workspaceExists } from "../../db/billing.ts";
import type { Db } from "../../db/pings.ts";
import type { BillingProvider } from "./provider.ts";

export type WebhookOutcome = "applied" | "stale" | "duplicate" | "recorded" | "unknown_workspace" | "bad_signature" | "bad_payload";
export type WebhookResult = { status: 200 | 400 | 401; outcome: WebhookOutcome; eventId?: string; type?: string };

// Verify the raw body, then store the event id and apply its change in one transaction:
// a failure rolls both back and the provider retries; a replay finds the id and stops.
// Throws on unexpected errors (the route answers 500 so the provider retries).
export async function handleBillingWebhook(db: Db, provider: BillingProvider, rawBody: string, headers: Headers): Promise<WebhookResult> {
  const verified = provider.verifyWebhook(rawBody, headers);
  if (!verified.ok) return { status: verified.error === "bad_signature" ? 401 : 400, outcome: verified.error };
  const e = verified.event;

  const outcome = await db.transaction(async (tx): Promise<WebhookOutcome> => {
    if (!(await insertBillingEvent(tx, provider.name, e))) return "duplicate";
    const change = e.subscription;
    if (!change) return "recorded";
    // Acknowledged (200) so the provider stops retrying; logged for follow-up.
    if (!change.workspaceId || !(await workspaceExists(tx, change.workspaceId))) return "unknown_workspace";
    return (await upsertSubscription(change.workspaceId, tx, provider.name, change, e.occurredAt)) ? "applied" : "stale";
  });
  return { status: 200, outcome, eventId: e.eventId, type: e.type };
}
