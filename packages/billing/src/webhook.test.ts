import type {
  BillingProvider,
  BillingWebhook,
  ProviderSubscription,
} from "@papertwig/core/billing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { handleBillingWebhook, WEBHOOK_BODY_MAX, type WebhookStore } from "./webhook.ts";

const SUB: ProviderSubscription = {
  subscriptionId: "sub_1",
  customerId: "cus_1",
  planKey: "pro",
  interval: "monthly",
  status: "active",
  currentPeriodEnd: new Date("2027-01-16T00:00:00Z"),
  cancelAtPeriodEnd: false,
  scheduledChange: null,
  extraDomains: 0,
  extraSeats: 0,
};

const EVENT: BillingWebhook = {
  id: "msg_1",
  type: "subscription.active",
  subject: { kind: "subscription", id: "sub_1" },
};

function fakeProvider(overrides: Partial<BillingProvider> = {}): BillingProvider {
  return {
    name: "dodo",
    createCustomer: vi.fn(),
    createCheckout: vi.fn(),
    createPortal: vi.fn(),
    verifyWebhook: vi.fn(() => EVENT),
    getSubscription: vi.fn(async () => ({ ok: true as const, subscription: SUB })),
    subscriptionOfPayment: vi.fn(async () => ({ ok: true as const, subscriptionId: "sub_1" })),
    previewChange: vi.fn(),
    changePlan: vi.fn(),
    setExtras: vi.fn(),
    previewExtras: vi.fn(),
    cancelScheduledChange: vi.fn(),
    resume: vi.fn(),
    paymentOutcome: vi.fn(async () => ({ ok: true as const, outcome: "processing" as const })),
    subscriptionsOf: vi.fn(),
    webhookEndpoint: vi.fn(),
    ...overrides,
  };
}

function fakeStore(overrides: Partial<WebhookStore> = {}): WebhookStore {
  return {
    record: vi.fn(async () => true),
    lock: vi.fn(async () => {}),
    userOf: vi.fn(async () => "user-1"),
    pendingUpgrade: vi.fn(async () => null),
    markPending: vi.fn(async () => {}),
    save: vi.fn(async () => "saved" as const),
    ...overrides,
  };
}

function deps(provider: BillingProvider | null, store: WebhookStore) {
  return { provider, transaction: <T>(fn: (s: WebhookStore) => Promise<T>) => fn(store) };
}

const post = (body = '{"type":"subscription.active"}', headers: Record<string, string> = {}) =>
  new Request("https://papertwig.com/api/billing/dodo", { method: "POST", body, headers });

let logs: string[];
beforeEach(() => {
  logs = [];
  for (const level of ["log", "warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation((line: string) => logs.push(line));
  }
});
afterEach(() => vi.restoreAllMocks());

describe("handleBillingWebhook", () => {
  it("saves the subscription as the provider has it now, for the customer's person", async () => {
    const store = fakeStore();
    const provider = fakeProvider();
    const res = await handleBillingWebhook(deps(provider, store), post());
    expect(res.status).toBe(200);
    expect(store.record).toHaveBeenCalledWith({ eventId: "msg_1", type: "subscription.active" });
    expect(store.lock).toHaveBeenCalledWith("sub_1");
    expect(provider.getSubscription).toHaveBeenCalledWith("sub_1");
    expect(store.save).toHaveBeenCalledWith(
      "user-1",
      {
        providerCustomerId: "cus_1",
        providerSubscriptionId: "sub_1",
        planKey: "pro",
        interval: "monthly",
        status: "active",
        currentPeriodEnd: SUB.currentPeriodEnd,
        cancelAtPeriodEnd: false,
        scheduledChange: null,
        extraDomains: 0,
        extraSeats: 0,
      },
      "keep",
    );
  });

  it("saves a cancel and a switch set for the period's end (Phase 6 slice 4)", async () => {
    const store = fakeStore();
    const at = new Date("2027-01-16T00:00:00Z");
    const provider = fakeProvider({
      getSubscription: vi.fn(async () => ({
        ok: true as const,
        subscription: {
          ...SUB,
          cancelAtPeriodEnd: true,
          scheduledChange: {
            plan: "starter" as const,
            interval: "monthly" as const,
            at,
            extraDomains: 0,
            extraSeats: 0,
          },
        },
      })),
    });
    await handleBillingWebhook(deps(provider, store), post());
    expect(store.save).toHaveBeenCalledWith(
      "user-1",
      expect.objectContaining({
        cancelAtPeriodEnd: true,
        scheduledChange: {
          plan: "starter",
          interval: "monthly",
          at,
          extraDomains: 0,
          extraSeats: 0,
        },
        extraDomains: 0,
        extraSeats: 0,
      }),
      "keep",
    );
  });

  describe("an upgrade waiting for its payment (owner, 2026-12-16)", () => {
    const waiting = {
      providerSubscriptionId: "sub_1",
      plan: "pro" as const,
      interval: "monthly" as const,
      paymentId: "pay_up",
      since: new Date("2027-01-05T00:00:00Z"),
    };
    const onStarter = {
      getSubscription: vi.fn(async () => ({
        ok: true as const,
        subscription: { ...SUB, planKey: "starter" as const },
      })),
    };

    it("is done once the provider has the new plan, without reading the payment", async () => {
      const store = fakeStore({ pendingUpgrade: vi.fn(async () => waiting) });
      const provider = fakeProvider();
      await handleBillingWebhook(deps(provider, store), post());
      expect(store.save).toHaveBeenCalledWith("user-1", expect.anything(), "clear");
      expect(provider.paymentOutcome).not.toHaveBeenCalled();
    });

    it("goes back to the old plan when its payment failed", async () => {
      const store = fakeStore({ pendingUpgrade: vi.fn(async () => waiting) });
      const provider = fakeProvider({
        ...onStarter,
        paymentOutcome: vi.fn(async () => ({ ok: true as const, outcome: "failed" as const })),
      });
      await handleBillingWebhook(deps(provider, store), post());
      expect(provider.paymentOutcome).toHaveBeenCalledWith("pay_up");
      expect(store.save).toHaveBeenCalledWith(
        "user-1",
        expect.objectContaining({ planKey: "starter" }),
        "failed",
      );
    });

    it("keeps waiting while the payment processes", async () => {
      const store = fakeStore({ pendingUpgrade: vi.fn(async () => waiting) });
      await handleBillingWebhook(deps(fakeProvider(onStarter), store), post());
      expect(store.save).toHaveBeenCalledWith("user-1", expect.anything(), "keep");
    });

    it("answers 500 when the payment can't be read, so the event comes again", async () => {
      const store = fakeStore({ pendingUpgrade: vi.fn(async () => waiting) });
      const provider = fakeProvider({
        ...onStarter,
        paymentOutcome: vi.fn(async () => ({ ok: false as const, error: "unavailable" as const })),
      });
      const res = await handleBillingWebhook(deps(provider, store), post());
      expect(res.status).toBe(500);
      expect(store.save).not.toHaveBeenCalled();
    });

    it("leaves another subscription's upgrade to the save", async () => {
      const store = fakeStore({
        pendingUpgrade: vi.fn(async () => ({ ...waiting, providerSubscriptionId: "sub_old" })),
      });
      const provider = fakeProvider(onStarter);
      await handleBillingWebhook(deps(provider, store), post());
      expect(provider.paymentOutcome).not.toHaveBeenCalled();
      expect(store.save).toHaveBeenCalledWith("user-1", expect.anything(), "keep");
    });
  });

  it("locks the subscription before reading it from the provider", async () => {
    const order: string[] = [];
    const store = fakeStore({ lock: vi.fn(async () => void order.push("lock")) });
    const provider = fakeProvider({
      getSubscription: vi.fn(async () => {
        order.push("read");
        return { ok: true as const, subscription: SUB };
      }),
    });
    await handleBillingWebhook(deps(provider, store), post());
    expect(order).toEqual(["lock", "read"]);
  });

  it("does nothing more for an event handled before (a retry or a replay)", async () => {
    const store = fakeStore({ record: vi.fn(async () => false) });
    const provider = fakeProvider();
    const res = await handleBillingWebhook(deps(provider, store), post());
    expect(res.status).toBe(200);
    expect(provider.getSubscription).not.toHaveBeenCalled();
    expect(store.save).not.toHaveBeenCalled();
  });

  it("refuses a delivery that fails verification, touching nothing", async () => {
    const store = fakeStore();
    const res = await handleBillingWebhook(
      deps(fakeProvider({ verifyWebhook: vi.fn(() => null) }), store),
      post(),
    );
    expect(res.status).toBe(401);
    expect(store.record).not.toHaveBeenCalled();
  });

  it("refuses a body over the limit unread, declared or not", async () => {
    const provider = fakeProvider();
    const declared = post("{}", { "content-length": String(WEBHOOK_BODY_MAX + 1) });
    expect((await handleBillingWebhook(deps(provider, fakeStore()), declared)).status).toBe(413);
    const sent = post("x".repeat(WEBHOOK_BODY_MAX + 1));
    expect((await handleBillingWebhook(deps(provider, fakeStore()), sent)).status).toBe(413);
    expect(provider.verifyWebhook).not.toHaveBeenCalled();
  });

  it("answers 503 while billing is not set up, so the provider sends it again later", async () => {
    expect((await handleBillingWebhook(deps(null, fakeStore()), post())).status).toBe(503);
  });

  it("answers and drops events that change no plan", async () => {
    const store = fakeStore();
    const provider = fakeProvider({
      verifyWebhook: vi.fn(() => ({ id: "msg_2", type: "payment.succeeded", subject: null })),
    });
    expect((await handleBillingWebhook(deps(provider, store), post())).status).toBe(200);
    expect(store.record).not.toHaveBeenCalled();
  });

  it("follows a refund or dispute to its payment's subscription, and logs it to notice", async () => {
    const store = fakeStore();
    const provider = fakeProvider({
      verifyWebhook: vi.fn(() => ({
        id: "msg_3",
        type: "refund.succeeded",
        subject: { kind: "payment" as const, id: "pay_1" },
      })),
    });
    expect((await handleBillingWebhook(deps(provider, store), post())).status).toBe(200);
    expect(provider.subscriptionOfPayment).toHaveBeenCalledWith("pay_1");
    expect(provider.getSubscription).toHaveBeenCalledWith("sub_1");
    expect(store.save).toHaveBeenCalled();
    expect(JSON.parse(logs.at(-1) ?? "{}")).toMatchObject({
      level: "warn",
      type: "refund.succeeded",
    });
  });

  it("drops a refund of a payment that was no subscription's", async () => {
    const store = fakeStore();
    const provider = fakeProvider({
      verifyWebhook: vi.fn(() => ({
        id: "msg_4",
        type: "dispute.opened",
        subject: { kind: "payment" as const, id: "pay_2" },
      })),
      subscriptionOfPayment: vi.fn(async () => ({ ok: true as const, subscriptionId: null })),
    });
    expect((await handleBillingWebhook(deps(provider, store), post())).status).toBe(200);
    expect(store.save).not.toHaveBeenCalled();
  });

  it("answers 500 when the provider cannot be read, and keeps no record of the event", async () => {
    let recorded = false;
    const store = fakeStore({ record: vi.fn(async () => (recorded = true)) });
    const provider = fakeProvider({
      getSubscription: vi.fn(async () => ({ ok: false as const, error: "unavailable" as const })),
    });
    // A real transaction throws away the record on rollback; this one says it was thrown.
    const rollingBack = {
      provider,
      transaction: async <T>(fn: (s: WebhookStore) => Promise<T>) => {
        try {
          return await fn(store);
        } catch (err) {
          recorded = false;
          throw err;
        }
      },
    };
    expect((await handleBillingWebhook(rollingBack, post())).status).toBe(500);
    expect(recorded).toBe(false);
    expect(store.save).not.toHaveBeenCalled();
  });

  it("answers 500 when the payment of a refund cannot be read", async () => {
    const provider = fakeProvider({
      verifyWebhook: vi.fn(() => ({
        id: "msg_5",
        type: "refund.succeeded",
        subject: { kind: "payment" as const, id: "pay_1" },
      })),
      subscriptionOfPayment: vi.fn(async () => ({
        ok: false as const,
        error: "unavailable" as const,
      })),
    });
    expect((await handleBillingWebhook(deps(provider, fakeStore()), post())).status).toBe(500);
  });

  it("answers 500 and logs the error's name only when the database fails", async () => {
    const store = fakeStore({
      save: vi.fn(async () => {
        throw new TypeError("insert into subscription ... ada@example.test");
      }),
    });
    expect((await handleBillingWebhook(deps(fakeProvider(), store), post())).status).toBe(500);
    expect(logs.join("\n")).not.toContain("ada@example.test");
    expect(logs.some((l) => l.includes('"error":"TypeError"'))).toBe(true);
  });

  it.each([
    ["a product that is not ours", { planKey: null }, "user-1"],
    ["a customer we did not make", {}, null],
  ] as const)("records and drops %s", async (_, change, userId) => {
    const store = fakeStore({ userOf: vi.fn(async () => userId) });
    const provider = fakeProvider({
      getSubscription: vi.fn(async () => ({
        ok: true as const,
        subscription: { ...SUB, ...change },
      })),
    });
    expect((await handleBillingWebhook(deps(provider, store), post())).status).toBe(200);
    expect(store.record).toHaveBeenCalled();
    expect(store.save).not.toHaveBeenCalled();
  });
});
