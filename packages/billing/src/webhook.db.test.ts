import { importSealKey } from "@papertwig/core";
import { webhookHeaders } from "@papertwig/core/webhook";
import { schema } from "@papertwig/db";
import {
  customersToCheck,
  getSubscriptionDetails,
  markChecked,
  saveBillingCustomer,
  subscriptionsToCheck,
} from "@papertwig/db/billing";
import { createTestDatabase } from "@papertwig/db/test-database";
import { ensureWorkspace, workspacePlan } from "@papertwig/db/workspace";
import { and, eq, inArray } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { BillingConfig } from "./config.ts";
import { createDodoProvider, type DodoApi } from "./dodo.ts";
import { type Alert, type CheckDeps, checkBilling } from "./reconcile.ts";
import { handleBillingWebhook, syncSubscription, type WebhookDeps } from "./webhook.ts";
import { withWebhookStore } from "./webhook-store.ts";

// Phase 6 slice 2: Dodo's webhooks through the real handler, the real signature check and
// the real database; only Dodo's API is a stand-in, holding each subscription's current
// state as Dodo would report it. Event names from Dodo's catalog (SDK 2.66.0).

const KEY = `whsec_${btoa("0123456789abcdef0123456789abcdef")}`;
const config: BillingConfig = {
  apiKey: "dodo_test_key",
  environment: "test_mode",
  products: {
    starter: { monthly: "pdt_sm", yearly: "pdt_sy" },
    pro: { monthly: "pdt_pm", yearly: "pdt_py" },
  },
  addons: {
    domains: { monthly: "adn_m", yearly: "adn_y" },
    seats: { monthly: "adn_sm", yearly: "adn_sy" },
  },
};

type DodoSub = {
  customer: string;
  /** When Dodo made it; the order a customer's subscriptions are listed in. */
  created?: string;
  product: string;
  status: string;
  next: string;
  cancelAtEnd?: boolean;
  scheduled?: { product: string; at: string; extras?: number; seats?: number } | null;
  /** Extra custom domains on the yearly or monthly add-on, as its product. */
  extras?: number;
  /** Extra seats, the same way (Phase 6b slice 4). */
  seats?: number;
};

const addonsOf = (product: string, extras = 0, seats = 0) => {
  const y = product.endsWith("y");
  return [
    ...(extras > 0 ? [{ addon_id: y ? "adn_y" : "adn_m", quantity: extras }] : []),
    ...(seats > 0 ? [{ addon_id: y ? "adn_sy" : "adn_sm", quantity: seats }] : []),
  ];
};
/** What Dodo says now, per subscription; and which subscription each payment was for. */
const dodo = new Map<string, DodoSub>();
const payments = new Map<string, string | null>();
/** Each payment's status at Dodo; processing until set. */
const paymentStatus = new Map<string, string>();
let reads = 0;

const api: DodoApi = {
  createCustomer: vi.fn(),
  createCheckoutSession: vi.fn(),
  createPortalSession: vi.fn(),
  retrieveSubscription: async (id) => {
    reads++;
    const sub = dodo.get(id);
    if (!sub) throw Object.assign(new Error("not found"), { status: 404 });
    return {
      subscription_id: id,
      customer: { customer_id: sub.customer },
      product_id: sub.product,
      status: sub.status,
      next_billing_date: sub.next,
      cancel_at_next_billing_date: sub.cancelAtEnd ?? false,
      addons: addonsOf(sub.product, sub.extras, sub.seats),
      scheduled_change: sub.scheduled
        ? {
            product_id: sub.scheduled.product,
            effective_at: sub.scheduled.at,
            addons: addonsOf(sub.scheduled.product, sub.scheduled.extras, sub.scheduled.seats),
          }
        : null,
    };
  },
  retrievePayment: async (id) => ({
    subscription_id: payments.get(id) ?? null,
    status: paymentStatus.get(id) ?? "processing",
  }),
  changePlan: vi.fn(),
  previewChangePlan: vi.fn(),
  cancelChangePlan: vi.fn(),
  updateSubscription: vi.fn(),
  listSubscriptions: async (customerId) =>
    [...dodo]
      .filter(([, sub]) => sub.customer === customerId)
      .map(([id, sub]) => ({ subscription_id: id, created_at: sub.created ?? "2026-12-01" })),
  listWebhooks: async () => endpoints,
};
/** Our webhook endpoints at Dodo. */
const endpoints: { url: string; disabled?: boolean | null; filter_types?: string[] | null }[] = [];

let pool: Pool;
let db: NodePgDatabase;
let drop: () => Promise<void>;
let deps: WebhookDeps;
/** Called once a plan was saved: the app then has the jobs Worker show what waited for it. */
let changed = async () => {};

beforeAll(async () => {
  const t = await createTestDatabase();
  drop = t.drop;
  pool = new Pool({ connectionString: t.url, max: 6 });
  db = drizzle(pool);
  const provider = createDodoProvider(config, api, KEY);
  const outboxKey = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(7))));
  deps = {
    provider,
    transaction: (work) => withWebhookStore(db, "dodo", outboxKey, () => changed(), work),
  };
});

afterAll(async () => {
  await pool.end();
  await drop();
});

beforeEach(() => {
  vi.spyOn(console, "log").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
});

/** A person with a workspace and a Dodo customer, as after their first checkout. */
async function customer(): Promise<{ userId: string; ws: string; cus: string }> {
  const userId = uuidv7();
  await db
    .insert(schema.user)
    .values({ id: userId, name: "Test", email: `${userId}@example.test`, emailVerified: true });
  const ws = (await ensureWorkspace(db, userId)).id;
  const cus = `cus_${uuidv7()}`;
  await saveBillingCustomer(userId, db, { provider: "dodo", providerCustomerId: cus });
  return { userId, ws, cus };
}

function deliver(type: string, data: Record<string, unknown>, id = `msg_${uuidv7()}`) {
  const body = JSON.stringify({ business_id: "bus_1", type, timestamp: new Date(), data });
  const headers = new Headers(webhookHeaders(KEY, id, new Date(), body));
  const request = new Request("https://papertwig.com/api/billing/dodo", {
    method: "POST",
    headers,
    body,
  });
  return handleBillingWebhook(deps, request).then((r) => r.status);
}

/** What the Plan page's actions sync with: the same provider and transaction. */
const syncDeps = () => ({
  provider: createDodoProvider(config, api, KEY),
  transaction: deps.transaction,
});

const subEvent = (type: string, sub: string, id?: string) =>
  deliver(type, { subscription_id: sub, customer: { email: "ada@example.test" } }, id);

async function stored(userId: string) {
  const [row] = await db
    .select()
    .from(schema.subscription)
    .where(eq(schema.subscription.userId, userId));
  return row;
}

describe("billing webhooks", () => {
  it("new: an active subscription puts every workspace of the person on its plan", async () => {
    const a = await customer();
    const sub = `sub_${uuidv7()}`;
    dodo.set(sub, { customer: a.cus, product: "pdt_sy", status: "active", next: "2027-12-16" });
    expect(await subEvent("subscription.active", sub)).toBe(200);
    expect(await workspacePlan(db, a.ws)).toBe("starter");
    const row = await stored(a.userId);
    expect(row).toMatchObject({
      providerSubscriptionId: sub,
      planKey: "starter",
      status: "active",
    });
    expect(row?.currentPeriodEnd).toEqual(new Date("2027-12-16"));
  });

  it("a saved plan rebuilds the person's feedback boards (badge and locks); a replay doesn't", async () => {
    const a = await customer();
    const [p] = await db
      .insert(schema.project)
      .values({ id: uuidv7(), workspaceId: a.ws, name: "Acme", slug: `p-${uuidv7().slice(-8)}` })
      .returning();
    const boardId = uuidv7();
    await db
      .insert(schema.board)
      .values({ id: boardId, workspaceId: a.ws, projectId: p?.id ?? "" });
    const boardJobs = () =>
      db
        .select()
        .from(schema.outbox)
        .where(and(eq(schema.outbox.workspaceId, a.ws), eq(schema.outbox.topic, "board.snapshot")));
    const sub = `sub_${uuidv7()}`;
    dodo.set(sub, { customer: a.cus, product: "pdt_sy", status: "active", next: "2027-12-16" });
    const id = `msg_${uuidv7()}`;
    expect(await subEvent("subscription.active", sub, id)).toBe(200);
    expect(await boardJobs()).toHaveLength(1);
    await db.update(schema.board).set({ snapshotQueuedAt: null }); // the job ran
    expect(await subEvent("subscription.active", sub, id)).toBe(200);
    expect(await boardJobs()).toHaveLength(1);
  });

  it("says a plan was saved once it is committed, not for a repeat, a failure or no change", async () => {
    const a = await customer();
    const plans: string[] = [];
    // Read on another connection, so an uncommitted plan would still be the old one.
    changed = async () => void plans.push(await workspacePlan(db, a.ws));
    try {
      const sub = `sub_${uuidv7()}`;
      const id = `msg_${uuidv7()}`;
      expect(await subEvent("subscription.active", `sub_${uuidv7()}`)).toBe(500); // not at Dodo
      expect(plans).toEqual([]);
      dodo.set(sub, { customer: a.cus, product: "pdt_sm", status: "active", next: "2027-01-16" });
      expect(await subEvent("subscription.active", sub, id)).toBe(200);
      expect(plans).toEqual(["starter"]);
      await subEvent("subscription.active", sub, id);
      await subEvent("subscription.updated", sub);
      expect(plans).toEqual(["starter"]);
      dodo.set(sub, { customer: a.cus, product: "pdt_pm", status: "active", next: "2027-01-16" });
      expect(await syncSubscription(syncDeps(), sub)).toBe(true);
      expect(plans).toEqual(["starter", "pro"]);
    } finally {
      changed = async () => {};
    }
  });

  it("renewal moves the period end; the plan stays", async () => {
    const a = await customer();
    const sub = `sub_${uuidv7()}`;
    dodo.set(sub, { customer: a.cus, product: "pdt_pm", status: "active", next: "2027-01-16" });
    await subEvent("subscription.active", sub);
    dodo.set(sub, { customer: a.cus, product: "pdt_pm", status: "active", next: "2027-02-16" });
    expect(await subEvent("subscription.renewed", sub)).toBe(200);
    expect((await stored(a.userId))?.currentPeriodEnd).toEqual(new Date("2027-02-16"));
    expect(await workspacePlan(db, a.ws)).toBe("pro");
  });

  it("upgrade and downgrade follow the product Dodo now has", async () => {
    const a = await customer();
    const sub = `sub_${uuidv7()}`;
    dodo.set(sub, { customer: a.cus, product: "pdt_sm", status: "active", next: "2027-01-16" });
    await subEvent("subscription.active", sub);
    dodo.set(sub, { customer: a.cus, product: "pdt_pm", status: "active", next: "2027-01-16" });
    await subEvent("subscription.plan_changed", sub);
    expect(await workspacePlan(db, a.ws)).toBe("pro");
    dodo.set(sub, { customer: a.cus, product: "pdt_sy", status: "active", next: "2027-01-16" });
    await subEvent("subscription.plan_changed", sub);
    expect(await workspacePlan(db, a.ws)).toBe("starter");
  });

  it("a failed payment keeps the plan, past due and then on hold (the week is tested below)", async () => {
    const a = await customer();
    const sub = `sub_${uuidv7()}`;
    dodo.set(sub, { customer: a.cus, product: "pdt_py", status: "past_due", next: "2027-01-16" });
    await subEvent("subscription.past_due", sub);
    expect(await workspacePlan(db, a.ws)).toBe("pro");
    dodo.set(sub, { customer: a.cus, product: "pdt_py", status: "on_hold", next: "2027-01-16" });
    await subEvent("subscription.on_hold", sub);
    expect(await workspacePlan(db, a.ws)).toBe("pro");
  });

  it("cancel and expiry put the person back on Free", async () => {
    const a = await customer();
    const sub = `sub_${uuidv7()}`;
    dodo.set(sub, { customer: a.cus, product: "pdt_pm", status: "active", next: "2027-01-16" });
    await subEvent("subscription.active", sub);
    dodo.set(sub, { customer: a.cus, product: "pdt_pm", status: "cancelled", next: "2027-01-16" });
    await subEvent("subscription.cancelled", sub);
    expect(await workspacePlan(db, a.ws)).toBe("free");
    dodo.set(sub, { customer: a.cus, product: "pdt_pm", status: "expired", next: "2027-01-16" });
    await subEvent("subscription.expired", sub);
    expect((await stored(a.userId))?.status).toBe("expired");
  });

  it("refund: the subscription is read again through its payment and mirrors Dodo", async () => {
    const a = await customer();
    const sub = `sub_${uuidv7()}`;
    const pay = `pay_${uuidv7()}`;
    payments.set(pay, sub);
    dodo.set(sub, { customer: a.cus, product: "pdt_sy", status: "active", next: "2027-12-16" });
    await subEvent("subscription.active", sub);
    dodo.set(sub, { customer: a.cus, product: "pdt_sy", status: "cancelled", next: "2027-12-16" });
    expect(await deliver("refund.succeeded", { payment_id: pay, refund_id: "ref_1" })).toBe(200);
    expect(await workspacePlan(db, a.ws)).toBe("free");
  });

  it("dispute: no downgrade of our own while Dodo keeps the subscription active", async () => {
    const a = await customer();
    const sub = `sub_${uuidv7()}`;
    const pay = `pay_${uuidv7()}`;
    payments.set(pay, sub);
    dodo.set(sub, { customer: a.cus, product: "pdt_pm", status: "active", next: "2027-01-16" });
    expect(await deliver("dispute.opened", { payment_id: pay, dispute_id: "dsp_1" })).toBe(200);
    expect(await workspacePlan(db, a.ws)).toBe("pro");
  });

  it("replay: the same delivery again changes nothing and asks Dodo nothing", async () => {
    const a = await customer();
    const sub = `sub_${uuidv7()}`;
    dodo.set(sub, { customer: a.cus, product: "pdt_sm", status: "active", next: "2027-01-16" });
    const id = `msg_${uuidv7()}`;
    expect(await subEvent("subscription.active", sub, id)).toBe(200);
    dodo.set(sub, { customer: a.cus, product: "pdt_pm", status: "active", next: "2027-01-16" });
    const before = reads;
    expect(await subEvent("subscription.active", sub, id)).toBe(200);
    expect(reads).toBe(before);
    expect(await workspacePlan(db, a.ws)).toBe("starter");
  });

  it("out of order: a late 'active' after the cancel leaves the cancel", async () => {
    const a = await customer();
    const sub = `sub_${uuidv7()}`;
    dodo.set(sub, { customer: a.cus, product: "pdt_pm", status: "cancelled", next: "2027-01-16" });
    await subEvent("subscription.cancelled", sub);
    // The activation, sent before the cancel, arrives last; Dodo now says cancelled.
    await subEvent("subscription.active", sub);
    expect((await stored(a.userId))?.status).toBe("cancelled");
    expect(await workspacePlan(db, a.ws)).toBe("free");
  });

  it("the same delivery twice at once is applied once", async () => {
    const a = await customer();
    const sub = `sub_${uuidv7()}`;
    dodo.set(sub, { customer: a.cus, product: "pdt_sm", status: "active", next: "2027-01-16" });
    const id = `msg_${uuidv7()}`;
    const before = reads;
    const statuses = await Promise.all([
      subEvent("subscription.active", sub, id),
      subEvent("subscription.active", sub, id),
    ]);
    expect(statuses).toEqual([200, 200]);
    expect(reads - before).toBe(1);
    const events = await db
      .select()
      .from(schema.billingEvent)
      .where(eq(schema.billingEvent.eventId, id));
    expect(events).toHaveLength(1);
  });

  it("many events at once for one subscription end on Dodo's latest state", async () => {
    const a = await customer();
    const sub = `sub_${uuidv7()}`;
    dodo.set(sub, { customer: a.cus, product: "pdt_py", status: "active", next: "2027-12-16" });
    await subEvent("subscription.active", sub);
    dodo.set(sub, { customer: a.cus, product: "pdt_py", status: "cancelled", next: "2027-12-16" });
    await Promise.all(
      ["subscription.updated", "subscription.renewed", "subscription.cancelled"].map((t) =>
        subEvent(t, sub),
      ),
    );
    expect((await stored(a.userId))?.status).toBe("cancelled");
  });

  it("a late event about an old subscription never replaces the person's new one", async () => {
    const a = await customer();
    const old = `sub_${uuidv7()}`;
    const next = `sub_${uuidv7()}`;
    dodo.set(old, { customer: a.cus, product: "pdt_sm", status: "cancelled", next: "2027-01-16" });
    await subEvent("subscription.cancelled", old);
    dodo.set(next, { customer: a.cus, product: "pdt_pm", status: "active", next: "2027-02-16" });
    await subEvent("subscription.active", next);
    dodo.set(old, { customer: a.cus, product: "pdt_sm", status: "expired", next: "2027-01-16" });
    expect(await subEvent("subscription.expired", old)).toBe(200);
    expect(await stored(a.userId)).toMatchObject({
      providerSubscriptionId: next,
      status: "active",
    });
    expect(await workspacePlan(db, a.ws)).toBe("pro");
  });

  it("person A's events never touch B, and a customer we did not make changes nothing", async () => {
    const a = await customer();
    const b = await customer();
    const sub = `sub_${uuidv7()}`;
    dodo.set(sub, { customer: a.cus, product: "pdt_pm", status: "active", next: "2027-01-16" });
    await subEvent("subscription.active", sub);
    expect(await workspacePlan(db, b.ws)).toBe("free");
    expect(await stored(b.userId)).toBeUndefined();
    const stranger = `sub_${uuidv7()}`;
    dodo.set(stranger, {
      customer: "cus_unknown",
      product: "pdt_pm",
      status: "active",
      next: "2027-01-16",
    });
    expect(await subEvent("subscription.active", stranger)).toBe(200);
    const rows = await db
      .select()
      .from(schema.subscription)
      .where(eq(schema.subscription.providerSubscriptionId, stranger));
    expect(rows).toHaveLength(0);
  });

  it("a subscription Dodo cannot find is a 500 and leaves no record, so it is retried", async () => {
    const id = `msg_${uuidv7()}`;
    expect(await subEvent("subscription.active", `sub_missing_${uuidv7()}`, id)).toBe(500);
    const events = await db
      .select()
      .from(schema.billingEvent)
      .where(eq(schema.billingEvent.eventId, id));
    expect(events).toHaveLength(0);
  });

  it("a cancel and a switch set for the period's end are saved, then cleared", async () => {
    const a = await customer();
    const sub = `sub_${uuidv7()}`;
    const base = { customer: a.cus, product: "pdt_py", status: "active", next: "2027-12-16" };
    dodo.set(sub, { ...base, cancelAtEnd: true });
    await subEvent("subscription.updated", sub);
    expect(await getSubscriptionDetails(a.userId, db)).toMatchObject({
      current: { plan: "pro", interval: "yearly" },
      cancelAtPeriodEnd: true,
      scheduledChange: null,
    });
    // The plan stays until the period's end.
    expect(await workspacePlan(db, a.ws)).toBe("pro");

    dodo.set(sub, { ...base, scheduled: { product: "pdt_sm", at: "2027-12-16" } });
    await subEvent("subscription.updated", sub);
    expect(await getSubscriptionDetails(a.userId, db)).toMatchObject({
      cancelAtPeriodEnd: false,
      scheduledChange: { plan: "starter", interval: "monthly", at: new Date("2027-12-16") },
    });
    expect(await workspacePlan(db, a.ws)).toBe("pro");

    dodo.set(sub, base);
    await subEvent("subscription.updated", sub);
    expect(await getSubscriptionDetails(a.userId, db)).toMatchObject({
      cancelAtPeriodEnd: false,
      scheduledChange: null,
    });
    const row = await stored(a.userId);
    expect([row?.scheduledPlanKey, row?.scheduledInterval, row?.scheduledAt]).toEqual([
      null,
      null,
      null,
    ]);
  });

  it("extra custom domains, and fewer set for the renewal, are saved", async () => {
    const a = await customer();
    const sub = `sub_${uuidv7()}`;
    const base = { customer: a.cus, product: "pdt_pm", status: "active", next: "2027-01-16" };
    dodo.set(sub, { ...base, extras: 2 });
    await subEvent("subscription.active", sub);
    expect(await getSubscriptionDetails(a.userId, db)).toMatchObject({
      extraDomains: 2,
      scheduledChange: null,
    });
    dodo.set(sub, {
      ...base,
      extras: 2,
      scheduled: { product: "pdt_pm", at: "2027-01-16", extras: 1 },
    });
    await subEvent("subscription.updated", sub);
    expect(await getSubscriptionDetails(a.userId, db)).toMatchObject({
      extraDomains: 2,
      scheduledChange: { plan: "pro", interval: "monthly", extraDomains: 1 },
    });
    dodo.set(sub, { ...base, extras: 1 });
    await subEvent("subscription.renewed", sub);
    const row = await stored(a.userId);
    expect([row?.extraDomains, row?.scheduledExtraDomains]).toEqual([1, null]);
  });

  it("extra seats, apart from domains, and fewer set for the renewal, are saved", async () => {
    const a = await customer();
    const sub = `sub_${uuidv7()}`;
    const base = { customer: a.cus, product: "pdt_sm", status: "active", next: "2027-01-16" };
    dodo.set(sub, {
      ...base,
      seats: 3,
      scheduled: { product: "pdt_sm", at: "2027-01-16", seats: 1 },
    });
    await subEvent("subscription.active", sub);
    expect(await getSubscriptionDetails(a.userId, db)).toMatchObject({
      extraDomains: 0,
      extraSeats: 3,
      scheduledChange: { plan: "starter", extraDomains: 0, extraSeats: 1 },
    });
    const row = await stored(a.userId);
    expect([row?.extraSeats, row?.scheduledExtraSeats]).toEqual([3, 1]);
  });

  it("sync: a switch made on the Plan page is saved without waiting for the webhook", async () => {
    const a = await customer();
    const sub = `sub_${uuidv7()}`;
    dodo.set(sub, { customer: a.cus, product: "pdt_sm", status: "active", next: "2027-01-16" });
    await subEvent("subscription.active", sub);
    dodo.set(sub, { customer: a.cus, product: "pdt_pm", status: "active", next: "2027-01-16" });
    expect(await syncSubscription(syncDeps(), sub)).toBe(true);
    expect(await workspacePlan(db, a.ws)).toBe("pro");
    expect((await getSubscriptionDetails(a.userId, db))?.current).toEqual({
      plan: "pro",
      interval: "monthly",
    });
  });

  it("sync: a subscription Dodo cannot find is false and changes nothing", async () => {
    const a = await customer();
    const sub = `sub_${uuidv7()}`;
    expect(await syncSubscription(syncDeps(), sub)).toBe(false);
    expect(await stored(a.userId)).toBeUndefined();
  });

  it("an unsigned delivery is refused before the database", async () => {
    const res = await handleBillingWebhook(
      deps,
      new Request("https://papertwig.com/api/billing/dodo", {
        method: "POST",
        body: JSON.stringify({ type: "subscription.active", data: { subscription_id: "sub_x" } }),
      }),
    );
    expect(res.status).toBe(401);
  });
});

// Owner, 2026-12-16: a plan is given while its payment processes (Indian cards and UPI wait
// about two days) and taken back if it fails; a failed payment keeps the plan a week.
describe("payments that wait, and payments that fail", () => {
  const DAY = 24 * 60 * 60 * 1000;
  const ago = (days: number) => new Date(Date.now() - days * DAY);
  const backdate = (userId: string, values: Partial<typeof schema.subscription.$inferInsert>) =>
    db.update(schema.subscription).set(values).where(eq(schema.subscription.userId, userId));
  const payEvent = (type: string, pay: string, id?: string) =>
    deliver(type, { payment_id: pay, customer: { email: "ada@example.test" } }, id);

  /** Starter monthly, active; then a switch to Pro monthly whose payment `pay` processes. */
  async function upgrading() {
    const a = await customer();
    const sub = `sub_${uuidv7()}`;
    const pay = `pay_${uuidv7()}`;
    payments.set(pay, sub);
    const starter = { customer: a.cus, product: "pdt_sm", status: "active", next: "2027-01-16" };
    dodo.set(sub, starter);
    await subEvent("subscription.active", sub);
    const pending = {
      plan: "pro",
      interval: "monthly",
      paymentId: pay,
      since: new Date(),
    } as const;
    expect(await syncSubscription(syncDeps(), sub, pending)).toBe(true);
    return { a, sub, pay, starter };
  }

  it("upgrade: Pro at once while the payment processes, then kept once it succeeds", async () => {
    const { a, sub, pay, starter } = await upgrading();
    expect(await workspacePlan(db, a.ws)).toBe("pro");
    expect((await stored(a.userId))?.pendingPaymentId).toBe(pay);
    // Any event meanwhile keeps waiting.
    await subEvent("subscription.updated", sub);
    expect(await workspacePlan(db, a.ws)).toBe("pro");

    paymentStatus.set(pay, "succeeded");
    dodo.set(sub, { ...starter, product: "pdt_pm" });
    expect(await payEvent("payment.succeeded", pay)).toBe(200);
    expect(await workspacePlan(db, a.ws)).toBe("pro");
    const row = await stored(a.userId);
    expect([row?.planKey, row?.pendingPlanKey, row?.upgradeFailedPlanKey]).toEqual([
      "pro",
      null,
      null,
    ]);
  });

  it("upgrade: back to exactly the old plan when its payment fails, and the page is told", async () => {
    const { a, pay } = await upgrading();
    paymentStatus.set(pay, "failed");
    const id = `msg_${uuidv7()}`;
    expect(await payEvent("payment.failed", pay, id)).toBe(200);
    expect(await workspacePlan(db, a.ws)).toBe("starter");
    const details = await getSubscriptionDetails(a.userId, db);
    expect(details?.current).toEqual({ plan: "starter", interval: "monthly" });
    expect(details?.entitlement.pendingUpgrade).toBeNull();
    expect(details?.upgradeFailed?.plan).toBe("pro");
    // The same delivery again changes nothing.
    expect(await payEvent("payment.failed", pay, id)).toBe(200);
    expect(await workspacePlan(db, a.ws)).toBe("starter");
  });

  it("upgrade: a payment that failed before the page saved the switch is settled at once", async () => {
    const a = await customer();
    const sub = `sub_${uuidv7()}`;
    const pay = `pay_${uuidv7()}`;
    payments.set(pay, sub);
    paymentStatus.set(pay, "failed");
    dodo.set(sub, { customer: a.cus, product: "pdt_sm", status: "active", next: "2027-01-16" });
    await subEvent("subscription.active", sub);
    // Dodo's payment.failed came first and found no upgrade to settle.
    expect(await payEvent("payment.failed", pay)).toBe(200);
    const pending = {
      plan: "pro",
      interval: "monthly",
      paymentId: pay,
      since: new Date(),
    } as const;
    await syncSubscription(syncDeps(), sub, pending);
    expect(await workspacePlan(db, a.ws)).toBe("starter");
    expect((await getSubscriptionDetails(a.userId, db))?.upgradeFailed?.plan).toBe("pro");
  });

  it("upgrade: given for four days at most while Dodo never answers", async () => {
    const { a } = await upgrading();
    await backdate(a.userId, { pendingSince: ago(4) });
    expect(await workspacePlan(db, a.ws)).toBe("starter");
  });

  it("upgrade: kept even when Dodo can't be read right after the switch", async () => {
    const a = await customer();
    const sub = `sub_${uuidv7()}`;
    dodo.set(sub, { customer: a.cus, product: "pdt_sm", status: "active", next: "2027-01-16" });
    await subEvent("subscription.active", sub);
    const saved = dodo.get(sub);
    dodo.delete(sub);
    const pending = {
      plan: "pro",
      interval: "yearly",
      paymentId: "pay_x",
      since: new Date(),
    } as const;
    expect(await syncSubscription(syncDeps(), sub, pending)).toBe(false);
    if (saved) dodo.set(sub, saved);
    expect(await workspacePlan(db, a.ws)).toBe("pro");
  });

  it("person B's failed payment never settles A's upgrade", async () => {
    const { a } = await upgrading();
    const b = await customer();
    const bSub = `sub_${uuidv7()}`;
    const bPay = `pay_${uuidv7()}`;
    payments.set(bPay, bSub);
    paymentStatus.set(bPay, "failed");
    dodo.set(bSub, { customer: b.cus, product: "pdt_sm", status: "active", next: "2027-01-16" });
    await subEvent("subscription.active", bSub);
    expect(await payEvent("payment.failed", bPay)).toBe(200);
    expect(await workspacePlan(db, a.ws)).toBe("pro");
    expect((await stored(a.userId))?.pendingPlanKey).toBe("pro");
  });

  it("first checkout still processing: its plan for three days", async () => {
    const a = await customer();
    const sub = `sub_${uuidv7()}`;
    dodo.set(sub, { customer: a.cus, product: "pdt_py", status: "pending", next: "2027-12-16" });
    await subEvent("subscription.updated", sub);
    expect(await workspacePlan(db, a.ws)).toBe("pro");
    await backdate(a.userId, { statusSince: ago(3) });
    expect(await workspacePlan(db, a.ws)).toBe("free");
    // Failed at Dodo: Free, nothing to undo.
    dodo.set(sub, { customer: a.cus, product: "pdt_py", status: "failed", next: "2027-12-16" });
    await subEvent("subscription.failed", sub);
    expect(await workspacePlan(db, a.ws)).toBe("free");
  });

  it("failed renewal: a week from the first failure, through on hold and Dodo's cancel", async () => {
    const a = await customer();
    const sub = `sub_${uuidv7()}`;
    const base = { customer: a.cus, product: "pdt_sm", next: "2027-01-16" };
    dodo.set(sub, { ...base, status: "active" });
    await subEvent("subscription.active", sub);
    dodo.set(sub, { ...base, status: "past_due" });
    await subEvent("subscription.past_due", sub);
    const first = (await stored(a.userId))?.paymentFailedAt;
    expect(first).toBeInstanceOf(Date);
    dodo.set(sub, { ...base, status: "on_hold" });
    await subEvent("subscription.on_hold", sub);
    dodo.set(sub, { ...base, status: "cancelled" });
    await subEvent("subscription.cancelled", sub);
    // Still counted from the first failure.
    expect((await stored(a.userId))?.paymentFailedAt).toEqual(first);
    expect(await workspacePlan(db, a.ws)).toBe("starter");
    await backdate(a.userId, { paymentFailedAt: ago(7) });
    expect(await workspacePlan(db, a.ws)).toBe("free");
  });

  it("failed renewal paid within the week: back to normal, the failure forgotten", async () => {
    const a = await customer();
    const sub = `sub_${uuidv7()}`;
    const base = { customer: a.cus, product: "pdt_sm", next: "2027-01-16" };
    dodo.set(sub, { ...base, status: "on_hold" });
    await subEvent("subscription.on_hold", sub);
    dodo.set(sub, { ...base, status: "active", next: "2027-02-16" });
    await subEvent("subscription.active", sub);
    expect((await stored(a.userId))?.paymentFailedAt).toBeNull();
    expect(await workspacePlan(db, a.ws)).toBe("starter");
  });

  it("a cancel the person chose: Free at the end, no week of grace", async () => {
    const a = await customer();
    const sub = `sub_${uuidv7()}`;
    const base = { customer: a.cus, product: "pdt_pm", next: "2027-01-16" };
    dodo.set(sub, { ...base, status: "active", cancelAtEnd: true });
    await subEvent("subscription.updated", sub);
    expect(await workspacePlan(db, a.ws)).toBe("pro");
    dodo.set(sub, { ...base, status: "cancelled" });
    await subEvent("subscription.cancelled", sub);
    expect(await workspacePlan(db, a.ws)).toBe("free");
  });

  it("a new subscription starts afresh: no old failure, upgrade or note", async () => {
    const { a, sub, pay } = await upgrading();
    paymentStatus.set(pay, "failed");
    await payEvent("payment.failed", pay);
    dodo.set(sub, { customer: a.cus, product: "pdt_sm", status: "cancelled", next: "2027-01-16" });
    await subEvent("subscription.cancelled", sub);
    const next = `sub_${uuidv7()}`;
    dodo.set(next, { customer: a.cus, product: "pdt_py", status: "active", next: "2027-12-16" });
    await subEvent("subscription.active", next);
    const row = await stored(a.userId);
    expect([row?.paymentFailedAt, row?.pendingPlanKey, row?.upgradeFailedPlanKey]).toEqual([
      null,
      null,
      null,
    ]);
    expect(await workspacePlan(db, a.ws)).toBe("pro");
  });
});

describe("the regular check (slice 5)", () => {
  const URL = "https://papertwig.com/api/billing/dodo";
  const HOUR = 3600_000;
  let alerts: Alert[];

  const check = (checkEndpoint = false): CheckDeps => ({
    ...syncDeps(),
    now: () => new Date(),
    webhookUrl: URL,
    checkEndpoint,
    subscriptionsToCheck: (now, limit) => subscriptionsToCheck(db, "dodo", now, limit),
    customersToCheck: (now, limit) => customersToCheck(db, "dodo", now, limit),
    markChecked: (target, at) => markChecked(db, "dodo", target, at),
    alert: async (alert) => {
      alerts.push(alert);
    },
  });

  // Earlier tests' rows were all checked just now and wait for nothing, so each test here
  // sees only its own rows first.
  beforeEach(async () => {
    alerts = [];
    endpoints.length = 0;
    await db.update(schema.subscription).set({
      checkedAt: new Date(),
      pendingPlanKey: null,
      pendingInterval: null,
      pendingPaymentId: null,
      pendingSince: null,
    });
    await db.update(schema.billingCustomer).set({ checkedAt: new Date() });
  });

  async function subscribed(product = "pdt_pm") {
    const a = await customer();
    const sub = `sub_${uuidv7()}`;
    dodo.set(sub, { customer: a.cus, product, status: "active", next: "2027-01-16" });
    await subEvent("subscription.active", sub);
    return { a, sub };
  }

  it("finds a change whose webhook never came, saves Dodo's state and tells the owner", async () => {
    const { a, sub } = await subscribed();
    // Dodo moves it on; the event is lost.
    dodo.set(sub, { customer: a.cus, product: "pdt_pm", status: "on_hold", next: "2027-01-16" });
    const report = await checkBilling(check());
    expect(report.fixed).toEqual([sub]);
    expect((await stored(a.userId))?.status).toBe("on_hold");
    expect((await stored(a.userId))?.checkedAt).not.toBeNull();
    expect(alerts.map((x) => x.kind)).toEqual(["missed_events"]);
    expect(alerts[0]?.lines.join(" ")).toContain(sub);
  });

  it("is quiet when every row matches Dodo, and takes those checked longest ago", async () => {
    const subs: string[] = [];
    for (let i = 0; i < 7; i++) subs.push((await subscribed()).sub);
    const first = await checkBilling(check());
    expect(first).toMatchObject({ checked: 5, fixed: [], alerts: [] });
    const rows = await db
      .select({ id: schema.subscription.providerSubscriptionId, at: schema.subscription.checkedAt })
      .from(schema.subscription)
      .where(inArray(schema.subscription.providerSubscriptionId, subs));
    const unchecked = rows.filter((r) => r.at === null).map((r) => r.id);
    expect(unchecked).toHaveLength(2);
    // The two not yet checked come first in the next run.
    const second = await subscriptionsToCheck(db, "dodo", new Date(), 5);
    expect(second.slice(0, 2).sort()).toEqual(unchecked.sort());
    expect(alerts).toEqual([]);
  });

  it("an upgrade waiting for its payment is checked first and settled once it succeeded", async () => {
    const { a, sub } = await subscribed("pdt_sm");
    const pay = `pay_${uuidv7()}`;
    payments.set(pay, sub);
    const pending = {
      plan: "pro",
      interval: "monthly",
      paymentId: pay,
      since: new Date(),
    } as const;
    expect(await syncSubscription(syncDeps(), sub, pending)).toBe(true);
    await db
      .update(schema.subscription)
      .set({ checkedAt: new Date() })
      .where(eq(schema.subscription.userId, a.userId));
    expect((await subscriptionsToCheck(db, "dodo", new Date(), 1))[0]).toBe(sub);
    // Paid and moved to Pro at Dodo; payment.succeeded and plan_changed were both lost.
    paymentStatus.set(pay, "succeeded");
    dodo.set(sub, { customer: a.cus, product: "pdt_pm", status: "active", next: "2027-01-16" });
    const report = await checkBilling(check());
    expect(report.fixed).toContain(sub);
    const row = await stored(a.userId);
    expect([row?.planKey, row?.pendingPlanKey]).toEqual(["pro", null]);
    expect(await workspacePlan(db, a.ws)).toBe("pro");
  });

  it("a checkout whose webhook never came is found through its customer", async () => {
    const a = await customer();
    await db
      .update(schema.billingCustomer)
      .set({ createdAt: new Date(Date.now() - HOUR), checkedAt: null })
      .where(eq(schema.billingCustomer.userId, a.userId));
    const sub = `sub_${uuidv7()}`;
    dodo.set(sub, {
      customer: a.cus,
      created: "2026-12-16T10:00:00Z",
      product: "pdt_py",
      status: "active",
      next: "2027-12-16",
    });
    expect(await workspacePlan(db, a.ws)).toBe("free");
    const report = await checkBilling(check());
    expect(report.found).toEqual([sub]);
    expect(await workspacePlan(db, a.ws)).toBe("pro");
    expect(alerts[0]?.lines.join(" ")).toContain(`Never saved after checkout: ${sub}`);
  });

  it("customers are looked for from 15 minutes to a week after their checkout began", async () => {
    const recent = await customer();
    const old = await customer();
    const due = await customer();
    const at = (userId: string, ms: number) =>
      db
        .update(schema.billingCustomer)
        .set({ createdAt: new Date(Date.now() - ms), checkedAt: null })
        .where(eq(schema.billingCustomer.userId, userId));
    await at(recent.userId, 5 * 60_000);
    await at(old.userId, 8 * 24 * HOUR);
    await at(due.userId, HOUR);
    expect(await customersToCheck(db, "dodo", new Date(), 10)).toEqual([due.cus]);
  });

  it("an ended subscription is checked for a week, then left alone", async () => {
    const { a, sub } = await subscribed();
    dodo.set(sub, { customer: a.cus, product: "pdt_pm", status: "cancelled", next: "2027-01-16" });
    await subEvent("subscription.cancelled", sub);
    await db
      .update(schema.subscription)
      .set({ checkedAt: null })
      .where(eq(schema.subscription.userId, a.userId));
    expect(await subscriptionsToCheck(db, "dodo", new Date(), 1)).toEqual([sub]);
    await db
      .update(schema.subscription)
      .set({ statusSince: new Date(Date.now() - 8 * 24 * HOUR) })
      .where(eq(schema.subscription.userId, a.userId));
    expect(await subscriptionsToCheck(db, "dodo", new Date(), 1000)).not.toContain(sub);
  });

  it("the endpoint check reads Dodo's endpoints and tells the owner when ours is off", async () => {
    // The endpoint alone: no rows checked.
    const only = (): CheckDeps => ({
      ...check(true),
      subscriptionsToCheck: async () => [],
      customersToCheck: async () => [],
    });
    endpoints.push({ url: URL, disabled: true });
    await checkBilling(only());
    expect(alerts).toEqual([
      expect.objectContaining({
        kind: "endpoint",
        subject: "Billing webhook endpoint is disabled",
      }),
    ]);
    alerts = [];
    endpoints.length = 0;
    endpoints.push({ url: URL, disabled: false, filter_types: null });
    await checkBilling(only());
    expect(alerts).toEqual([]);
  });
});
