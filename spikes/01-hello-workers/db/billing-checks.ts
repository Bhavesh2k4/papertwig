// Usage: node --env-file=.env db/billing-checks.ts
// Slice 7 checks: webhook signature on the raw body, payload validation, once-only
// processing, out-of-order events and tenant isolation of subscriptions. Needs DATABASE_URL
// (local Docker only: it deletes the rows it creates).
// Spike waiver: a plain script instead of Vitest (see docs/DECISIONS.md).
import { eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { Webhook } from "standardwebhooks";
import { uuidv7 } from "uuidv7";
import { createDodoProvider } from "../lib/billing/dodo.ts";
import { handleBillingWebhook, type WebhookResult } from "../lib/billing/webhook.ts";
import { organization } from "./auth-schema.ts";
import { getSubscription } from "./billing.ts";
import { billingEvent, subscription } from "./schema.ts";

let failed = false;
function check(name: string, ok: boolean): void {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failed = true;
}

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const client = new Client({ connectionString: url });
const client2 = new Client({ connectionString: url });
await client.connect();
await client2.connect();
const db = drizzle(client);
const db2 = drizzle(client2);

const randomSecret = () => `whsec_${Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString("base64")}`;
const SECRET = randomSecret();
const provider = createDodoProvider({ apiKey: "unused-in-checks", webhookKey: SECRET, productId: "pdt_checks" });

// Two workspaces (Better Auth organizations) owned by the checks.
const wsA = `ws_a_${uuidv7()}`;
const wsB = `ws_b_${uuidv7()}`;
await db.insert(organization).values([
  { id: wsA, name: "Checks A", slug: `checks-a-${uuidv7()}`, createdAt: new Date() },
  { id: wsB, name: "Checks B", slug: `checks-b-${uuidv7()}`, createdAt: new Date() },
]);
const eventIds: string[] = [];

type SubOpts = { ws?: string | null; status?: string; at?: Date; subId?: string; periodEnd?: string };
function subEvent(type: string, o: SubOpts = {}): string {
  const at = o.at ?? new Date();
  return JSON.stringify({
    business_id: "bus_checks",
    type,
    timestamp: at.toISOString(),
    data: {
      subscription_id: o.subId ?? "sub_checks_a",
      customer: { customer_id: "cus_checks", email: "buyer@example.com", name: "Buyer" },
      status: o.status ?? "active",
      next_billing_date: o.periodEnd ?? "2027-01-03T00:00:00.000000Z",
      product_id: "pdt_checks",
      metadata: o.ws === null ? {} : { workspace_id: o.ws ?? wsA },
    },
  });
}

function signed(body: string, o: { id?: string; at?: Date; secret?: string } = {}): Headers {
  const id = o.id ?? `msg_${uuidv7()}`;
  eventIds.push(id);
  const at = o.at ?? new Date();
  const sig = new Webhook(o.secret ?? SECRET).sign(id, at, body);
  return new Headers({ "webhook-id": id, "webhook-timestamp": String(Math.floor(at.getTime() / 1000)), "webhook-signature": sig });
}

const deliver = (body: string, headers: Headers, d = db): Promise<WebhookResult> => handleBillingWebhook(d, provider, body, headers);
const eventRows = async (id: string) => db.select().from(billingEvent).where(eq(billingEvent.eventId, id));
const subRow = async (ws: string) => (await db.select().from(subscription).where(eq(subscription.workspaceId, ws)))[0];

try {
  // ---- Signature on the raw body ----
  const body1 = subEvent("subscription.active");
  const h1 = signed(body1);
  const id1 = h1.get("webhook-id") ?? "";

  const tampered = body1.replace('"active"', '"activf"');
  const r = await deliver(tampered, h1);
  check("signature: one changed byte is rejected (401)", r.status === 401 && r.outcome === "bad_signature");
  check("signature: rejected body writes nothing", (await eventRows(id1)).length === 0 && (await subRow(wsA)) === undefined);

  const reserialised = JSON.stringify(JSON.parse(body1), null, 2);
  check("signature: re-serialised JSON with the same content is rejected", (await deliver(reserialised, h1)).status === 401);
  check("signature: trailing whitespace is rejected", (await deliver(`${body1}\n`, h1)).status === 401);

  const wrong = signed(body1, { secret: randomSecret() });
  check("signature: wrong secret is rejected", (await deliver(body1, wrong)).status === 401);

  for (const name of ["webhook-id", "webhook-timestamp", "webhook-signature"]) {
    const h = signed(body1);
    h.delete(name);
    check(`signature: missing ${name} is rejected`, (await deliver(body1, h)).status === 401);
  }
  const old = new Date(Date.now() - 6 * 60_000);
  check("signature: timestamp 6 minutes old is rejected", (await deliver(body1, signed(body1, { at: old }))).status === 401);
  const future = new Date(Date.now() + 6 * 60_000);
  check("signature: timestamp 6 minutes ahead is rejected", (await deliver(body1, signed(body1, { at: future }))).status === 401);
  const swapped = signed(body1);
  swapped.set("webhook-id", `msg_${uuidv7()}`);
  check("signature: changed webhook-id is rejected", (await deliver(body1, swapped)).status === 401);
  check("signature: nothing written by any rejected delivery", (await subRow(wsA)) === undefined);

  // ---- Valid delivery ----
  const ok = await deliver(body1, h1);
  check("valid: accepted and applied", ok.status === 200 && ok.outcome === "applied");
  const s1 = await subRow(wsA);
  check(
    "valid: subscription row written from the event",
    s1?.status === "active" && s1.providerSubscriptionId === "sub_checks_a" && s1.providerCustomerId === "cus_checks" && s1.provider === "dodo",
  );
  check("valid: period end stored", s1?.currentPeriodEnd?.toISOString() === "2027-01-03T00:00:00.000Z");
  check("valid: one billing_event row with type and no payload column", (await eventRows(id1)).length === 1 && (await eventRows(id1))[0]?.type === "subscription.active");

  // ---- Replay ----
  const replay = await deliver(body1, h1);
  check("replay: same event returns 200 duplicate", replay.status === 200 && replay.outcome === "duplicate");
  const s1b = await subRow(wsA);
  check("replay: still one billing_event row", (await eventRows(id1)).length === 1);
  check("replay: subscription unchanged", s1b?.updatedAt.getTime() === s1?.updatedAt.getTime() && s1b?.status === "active");

  // ---- Concurrent duplicates ----
  const bodyC = subEvent("subscription.renewed", { at: new Date(Date.now() + 1000) });
  const hC = signed(bodyC);
  const [c1, c2] = await Promise.all([deliver(bodyC, hC, db), deliver(bodyC, hC, db2)]);
  const outcomes = [c1.outcome, c2.outcome].sort();
  check("concurrent: two copies at once give one applied, one duplicate", outcomes[0] === "applied" && outcomes[1] === "duplicate");
  check("concurrent: one billing_event row", (await eventRows(hC.get("webhook-id") ?? "")).length === 1);

  // ---- Out of order ----
  const later = new Date(Date.now() + 60_000);
  const earlier = new Date(Date.now() + 30_000);
  const onHold = await deliver(subEvent("subscription.on_hold", { status: "on_hold", at: later }), signed(subEvent("subscription.on_hold", { status: "on_hold", at: later })));
  check("order: newer on_hold applied", onHold.outcome === "applied" && (await subRow(wsA))?.status === "on_hold");
  const staleBody = subEvent("subscription.renewed", { status: "active", at: earlier });
  const stale = await deliver(staleBody, signed(staleBody));
  check("order: older event arriving later is stale (200)", stale.status === 200 && stale.outcome === "stale");
  check("order: status not rolled back", (await subRow(wsA))?.status === "on_hold");
  check("order: stale event still recorded once", (await eventRows(eventIds[eventIds.length - 1] ?? "")).length === 1);
  const sameTsBody = subEvent("subscription.updated", { status: "active", at: later });
  check("order: event with the same timestamp does not overwrite", (await deliver(sameTsBody, signed(sameTsBody))).outcome === "stale");

  // ---- Unknown or missing workspace ----
  const ghost = subEvent("subscription.active", { ws: `ws_ghost_${uuidv7()}`, subId: "sub_ghost" });
  const hGhost = signed(ghost);
  const g = await deliver(ghost, hGhost);
  check("workspace: unknown workspace is 200 unknown_workspace", g.status === 200 && g.outcome === "unknown_workspace");
  check("workspace: unknown workspace event stored once", (await eventRows(hGhost.get("webhook-id") ?? "")).length === 1);
  const noMeta = subEvent("subscription.active", { ws: null, subId: "sub_nometa" });
  check("workspace: missing metadata is unknown_workspace", (await deliver(noMeta, signed(noMeta))).outcome === "unknown_workspace");
  const subCount = await db.select().from(subscription).where(inArray(subscription.providerSubscriptionId, ["sub_ghost", "sub_nometa"]));
  check("workspace: no subscription written for either", subCount.length === 0);

  // ---- Payload validation (signature valid) ----
  const bad = async (name: string, b: string) => {
    const h = signed(b);
    const res = await deliver(b, h);
    check(`payload: ${name} is 400`, res.status === 400 && res.outcome === "bad_payload");
    check(`payload: ${name} writes nothing`, (await eventRows(h.get("webhook-id") ?? "")).length === 0);
  };
  await bad("invalid JSON", "{not json");
  await bad("missing timestamp", JSON.stringify({ type: "subscription.active", data: {} }));
  await bad("bad timestamp", JSON.stringify({ type: "subscription.active", timestamp: "yesterday", data: {} }));
  await bad("unknown subscription status", subEvent("subscription.active", { status: "hacked" }));
  await bad("subscription event without data", JSON.stringify({ type: "subscription.active", timestamp: new Date().toISOString() }));
  await bad("bad period end", subEvent("subscription.active", { periodEnd: "soon" }));

  // ---- Non-subscription events ----
  const pay = JSON.stringify({ business_id: "bus_checks", type: "payment.succeeded", timestamp: new Date().toISOString(), data: { payment_id: "pay_1" } });
  const hPay = signed(pay);
  const p = await deliver(pay, hPay);
  check("other: payment.succeeded recorded, no subscription change", p.status === 200 && p.outcome === "recorded" && (await eventRows(hPay.get("webhook-id") ?? "")).length === 1);
  check("other: workspace A subscription untouched", (await subRow(wsA))?.status === "on_hold");

  // ---- Tenant isolation ----
  const bBody = subEvent("subscription.active", { ws: wsB, subId: "sub_checks_b", status: "active" });
  check("isolation: B's own event applies to B", (await deliver(bBody, signed(bBody))).outcome === "applied");
  const forA = await getSubscription(wsA, db);
  const forB = await getSubscription(wsB, db);
  check("isolation: A reads only A's subscription", forA?.workspaceId === wsA && forA.providerSubscriptionId === "sub_checks_a");
  check("isolation: B reads only B's subscription", forB?.workspaceId === wsB && forB.providerSubscriptionId === "sub_checks_b");
  check("isolation: unknown workspace reads nothing", (await getSubscription(`ws_none_${uuidv7()}`, db)) === null);
  const aCancel = subEvent("subscription.cancelled", { ws: wsA, status: "cancelled", at: new Date(Date.now() + 120_000) });
  await deliver(aCancel, signed(aCancel));
  check("isolation: an event for A does not change B", (await subRow(wsB))?.status === "active" && (await subRow(wsA))?.status === "cancelled");
} finally {
  await db.delete(billingEvent).where(inArray(billingEvent.eventId, eventIds));
  await db.delete(subscription).where(inArray(subscription.workspaceId, [wsA, wsB]));
  await db.delete(organization).where(inArray(organization.id, [wsA, wsB]));
  await client.end();
  await client2.end();
}

if (failed) {
  console.log("\nSome checks FAILED");
  process.exit(1);
}
console.log("\nAll billing checks passed");
