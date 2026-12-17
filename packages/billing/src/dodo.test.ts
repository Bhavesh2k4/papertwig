import { webhookHeaders } from "@papertwig/core/webhook";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { BillingConfig } from "./config.ts";
import { createDodoProvider, type DodoApi, isDodoUrl } from "./dodo.ts";

const config: BillingConfig = {
  apiKey: "dodo_test_key.secret",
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

function fakeApi(overrides: Partial<DodoApi> = {}): DodoApi {
  return {
    createCustomer: vi.fn(async () => ({ customer_id: "cus_1" })),
    createCheckoutSession: vi.fn(async () => ({
      checkout_url: "https://test.checkout.dodopayments.com/session/cks_1",
    })),
    createPortalSession: vi.fn(async () => ({
      link: "https://customer.dodopayments.com/portal/abc",
    })),
    retrieveSubscription: vi.fn(async (id: string) => ({
      subscription_id: id,
      customer: { customer_id: "cus_1" },
      product_id: "pdt_py",
      status: "active",
      next_billing_date: "2027-12-16T00:00:00Z",
      cancel_at_next_billing_date: false,
    })),
    retrievePayment: vi.fn(async () => ({ subscription_id: "sub_1" })),
    changePlan: vi.fn(async () => ({ payment_id: "pay_up" })),
    previewChangePlan: vi.fn(async () => ({
      immediate_charge: { summary: { total_amount: 1234, currency: "USD" } },
    })),
    cancelChangePlan: vi.fn(async () => undefined),
    updateSubscription: vi.fn(async () => ({})),
    listSubscriptions: vi.fn(async () => []),
    listWebhooks: vi.fn(async () => []),
    ...overrides,
  };
}

const checkout = {
  userId: "user-1",
  customerId: "cus_1",
  plan: "pro",
  interval: "yearly",
  returnUrl: "https://papertwig.com/dashboard/settings/plan?checkout=done",
  cancelUrl: "https://papertwig.com/dashboard/settings/plan",
} as const;

afterEach(() => {
  vi.restoreAllMocks();
});

describe("isDodoUrl", () => {
  it.each([
    "https://checkout.dodopayments.com/buy/x",
    "https://test.checkout.dodopayments.com/session/x",
    "https://dodopayments.com/x",
  ])("accepts %s", (url) => {
    expect(isDodoUrl(url)).toBe(true);
  });

  it.each([
    null,
    undefined,
    "",
    "not a url",
    "http://checkout.dodopayments.com/x",
    "https://dodopayments.com.evil.test/x",
    "https://evildodopayments.com/x",
    "https://evil.test/?u=https://checkout.dodopayments.com",
    "javascript:alert(1)",
  ])("refuses %j", (url) => {
    expect(isDodoUrl(url)).toBe(false);
  });
});

describe("createCustomer", () => {
  it("makes a customer tagged with the person", async () => {
    const api = fakeApi();
    const result = await createDodoProvider(config, api, null).createCustomer({
      userId: "user-1",
      email: "ada@example.test",
      name: "Ada",
    });
    expect(result).toEqual({ ok: true, customerId: "cus_1" });
    expect(api.createCustomer).toHaveBeenCalledWith({
      email: "ada@example.test",
      name: "Ada",
      metadata: { user_id: "user-1" },
    });
  });

  it("names a customer without a name after their email", async () => {
    const api = fakeApi();
    await createDodoProvider(config, api, null).createCustomer({
      userId: "user-1",
      email: "ada@example.test",
      name: "  ",
    });
    expect(api.createCustomer).toHaveBeenCalledWith(expect.objectContaining({ name: "ada" }));
  });
});

describe("createCheckout", () => {
  it.each([
    ["starter", "monthly", "pdt_sm"],
    ["starter", "yearly", "pdt_sy"],
    ["pro", "monthly", "pdt_pm"],
    ["pro", "yearly", "pdt_py"],
  ] as const)("%s %s buys %s for the person's customer", async (plan, interval, product) => {
    const api = fakeApi();
    const result = await createDodoProvider(config, api, null).createCheckout({
      ...checkout,
      plan,
      interval,
    });
    expect(result).toEqual({
      ok: true,
      url: "https://test.checkout.dodopayments.com/session/cks_1",
    });
    expect(api.createCheckoutSession).toHaveBeenCalledWith({
      product_cart: [{ product_id: product, quantity: 1 }],
      customer: { customer_id: "cus_1" },
      return_url: checkout.returnUrl,
      cancel_url: checkout.cancelUrl,
      metadata: { user_id: "user-1", plan, interval },
      require_terms_acceptance: true,
      // An Indian card's e-mandate covers Pro yearly with tax (owner, 2026-12-16).
      mandate_min_amount_inr_paise: 2_500_000,
    });
  });

  it.each([null, undefined, "https://evil.test/pay", "http://checkout.dodopayments.com/x"])(
    "refuses a checkout link of %j",
    async (url) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const api = fakeApi({ createCheckoutSession: vi.fn(async () => ({ checkout_url: url })) });
      const result = await createDodoProvider(config, api, null).createCheckout(checkout);
      expect(result).toEqual({ ok: false, error: "unavailable" });
    },
  );
});

describe("createPortal", () => {
  it("opens the portal for the customer, coming back to the given page", async () => {
    const api = fakeApi();
    const result = await createDodoProvider(config, api, null).createPortal({
      customerId: "cus_1",
      returnUrl: checkout.cancelUrl,
    });
    expect(result).toEqual({ ok: true, url: "https://customer.dodopayments.com/portal/abc" });
    expect(api.createPortalSession).toHaveBeenCalledWith("cus_1", {
      return_url: checkout.cancelUrl,
    });
  });

  it("refuses a portal link that is not Dodo's", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const api = fakeApi({
      createPortalSession: vi.fn(async () => ({ link: "https://evil.test" })),
    });
    const result = await createDodoProvider(config, api, null).createPortal({
      customerId: "cus_1",
      returnUrl: checkout.cancelUrl,
    });
    expect(result).toEqual({ ok: false, error: "unavailable" });
  });
});

describe("when Dodo fails", () => {
  const boom = Object.assign(new Error("customer ada@example.test is blocked"), {
    status: 422,
    name: "UnprocessableEntityError",
  });

  it.each(["customer", "checkout", "portal"] as const)(
    "%s: a typed failure, logged without the message",
    async (op) => {
      const logged = vi.spyOn(console, "error").mockImplementation(() => {});
      const reject = vi.fn(async () => {
        throw boom;
      });
      const provider = createDodoProvider(
        config,
        fakeApi({
          createCustomer: reject,
          createCheckoutSession: reject,
          createPortalSession: reject,
        }),
        null,
      );
      const result =
        op === "customer"
          ? await provider.createCustomer({
              userId: "user-1",
              email: "ada@example.test",
              name: "Ada",
            })
          : op === "checkout"
            ? await provider.createCheckout(checkout)
            : await provider.createPortal({ customerId: "cus_1", returnUrl: checkout.cancelUrl });
      expect(result).toEqual({ ok: false, error: "unavailable" });
      const line = String(logged.mock.calls[0]?.[0]);
      expect(JSON.parse(line)).toEqual({
        level: "error",
        event: "billing.dodo",
        op,
        status: 422,
        error: "UnprocessableEntityError",
      });
      expect(line).not.toContain("ada@example.test");
    },
  );
});

const KEY = `whsec_${btoa("0123456789abcdef0123456789abcdef")}`;

function delivery(body: unknown, id = "msg_1"): { raw: string; headers: Headers } {
  const raw = JSON.stringify(body);
  return { raw, headers: new Headers(webhookHeaders(KEY, id, new Date(), raw)) };
}

describe("verifyWebhook", () => {
  const provider = createDodoProvider(config, fakeApi(), KEY);

  it("names the subscription of a subscription event", () => {
    const { raw, headers } = delivery({
      type: "subscription.renewed",
      timestamp: "2026-12-16T10:00:00Z",
      data: { subscription_id: "sub_9", customer: { email: "ada@example.test" } },
    });
    expect(provider.verifyWebhook(raw, headers)).toEqual({
      id: "msg_1",
      type: "subscription.renewed",
      subject: { kind: "subscription", id: "sub_9" },
    });
  });

  // Dodo sends payment_id: null on every subscription event but subscription.renewed.
  it.each(["subscription.active", "subscription.updated", "subscription.cancelled"])(
    "names the subscription of %s, whose payment_id is null",
    (type) => {
      const { raw, headers } = delivery({
        type,
        data: { subscription_id: "sub_9", payment_id: null },
      });
      expect(provider.verifyWebhook(raw, headers)?.subject).toEqual({
        kind: "subscription",
        id: "sub_9",
      });
    },
  );

  it("has no subject for a subscription event whose subscription_id is null", () => {
    const { raw, headers } = delivery({
      type: "subscription.updated",
      data: { subscription_id: null },
    });
    expect(provider.verifyWebhook(raw, headers)?.subject).toBeNull();
  });

  it.each([
    "refund.succeeded",
    "dispute.opened",
    "dispute.lost",
    "payment.succeeded",
    "payment.failed",
    "payment.cancelled",
    "payment.processing",
  ])("names the payment of %s", (type) => {
    const { raw, headers } = delivery({ type, data: { payment_id: "pay_3" } });
    expect(provider.verifyWebhook(raw, headers)?.subject).toEqual({
      kind: "payment",
      id: "pay_3",
    });
  });

  it.each(["invoice.paid", "dunning.started", "license_key.created"])(
    "has no subject for %s",
    (type) => {
      const { raw, headers } = delivery({ type, data: { payment_id: "pay_3" } });
      expect(provider.verifyWebhook(raw, headers)?.subject).toBeNull();
    },
  );

  it("refuses a bad signature, a body that is not an event, and everything without a key", () => {
    const good = delivery({ type: "subscription.active", data: { subscription_id: "sub_1" } });
    good.headers.set("webhook-signature", "v1,AAAA");
    expect(provider.verifyWebhook(good.raw, good.headers)).toBeNull();
    const notEvent = delivery({ hello: "world" });
    expect(provider.verifyWebhook(notEvent.raw, notEvent.headers)).toBeNull();
    const signed = delivery({ type: "subscription.active", data: { subscription_id: "sub_1" } });
    expect(
      createDodoProvider(config, fakeApi(), null).verifyWebhook(signed.raw, signed.headers),
    ).toBeNull();
  });
});

describe("getSubscription", () => {
  it("maps Dodo's subscription onto ours, the product onto its plan", async () => {
    const result = await createDodoProvider(config, fakeApi(), KEY).getSubscription("sub_1");
    expect(result).toEqual({
      ok: true,
      subscription: {
        subscriptionId: "sub_1",
        customerId: "cus_1",
        planKey: "pro",
        interval: "yearly",
        status: "active",
        currentPeriodEnd: new Date("2027-12-16T00:00:00Z"),
        cancelAtPeriodEnd: false,
        scheduledChange: null,
        extraDomains: 0,
        extraSeats: 0,
      },
    });
  });

  it("gives no plan for a product that is not one of ours", async () => {
    const api = fakeApi({
      retrieveSubscription: vi.fn(async () => ({
        subscription_id: "sub_1",
        customer: { customer_id: "cus_1" },
        product_id: "pdt_other",
        status: "active",
        next_billing_date: "2027-12-16T00:00:00Z",
        cancel_at_next_billing_date: false,
      })),
    });
    const result = await createDodoProvider(config, api, KEY).getSubscription("sub_1");
    expect(result.ok && result.subscription.planKey).toBeNull();
  });

  it("fails on a status we do not know, so the event is tried again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const api = fakeApi({
      retrieveSubscription: vi.fn(async () => ({
        subscription_id: "sub_1",
        customer: { customer_id: "cus_1" },
        product_id: "pdt_py",
        status: "something_new",
        next_billing_date: "2027-12-16T00:00:00Z",
        cancel_at_next_billing_date: false,
      })),
    });
    expect(await createDodoProvider(config, api, KEY).getSubscription("sub_1")).toEqual({
      ok: false,
      error: "unavailable",
    });
  });
});

describe("subscriptionOfPayment", () => {
  it("gives the payment's subscription, or null for a one-off payment", async () => {
    const one = createDodoProvider(config, fakeApi(), KEY);
    expect(await one.subscriptionOfPayment("pay_1")).toEqual({ ok: true, subscriptionId: "sub_1" });
    const none = createDodoProvider(
      config,
      fakeApi({ retrievePayment: vi.fn(async () => ({ subscription_id: null })) }),
      KEY,
    );
    expect(await none.subscriptionOfPayment("pay_2")).toEqual({ ok: true, subscriptionId: null });
  });
});

describe("a cancel or a switch set for the period's end", () => {
  const sub = {
    subscription_id: "sub_1",
    customer: { customer_id: "cus_1" },
    product_id: "pdt_py",
    status: "active",
    next_billing_date: "2027-12-16T00:00:00Z",
    cancel_at_next_billing_date: true,
    scheduled_change: { product_id: "pdt_sy", effective_at: "2027-12-16T00:00:00Z" },
  };

  it("maps both onto the subscription", async () => {
    const api = fakeApi({ retrieveSubscription: vi.fn(async () => sub) });
    const result = await createDodoProvider(config, api, KEY).getSubscription("sub_1");
    expect(result.ok && result.subscription).toMatchObject({
      cancelAtPeriodEnd: true,
      scheduledChange: {
        plan: "starter",
        interval: "yearly",
        at: new Date("2027-12-16T00:00:00Z"),
      },
    });
  });

  it("ignores a switch to a product that is not ours, or without a date", async () => {
    for (const scheduled_change of [
      { product_id: "pdt_other", effective_at: "2027-12-16T00:00:00Z" },
      { product_id: "pdt_sy", effective_at: "not a date" },
      null,
    ]) {
      const api = fakeApi({
        retrieveSubscription: vi.fn(async () => ({ ...sub, scheduled_change })),
      });
      const result = await createDodoProvider(config, api, KEY).getSubscription("sub_1");
      expect(result.ok && result.subscription.scheduledChange).toBeNull();
    }
  });
});

describe("changing plan", () => {
  const base = {
    quantity: 1,
    addons: [],
    cancel_scheduled_change_plan: true,
  };

  it("switches up now, waiting for its payment; down at the period's end, whatever the payment", async () => {
    const api = fakeApi();
    const provider = createDodoProvider(config, api, KEY);
    expect(await provider.changePlan("sub_1", { plan: "pro", interval: "yearly" }, "now")).toEqual({
      ok: true,
      paymentId: "pay_up",
    });
    await provider.changePlan("sub_1", { plan: "starter", interval: "monthly" }, "period_end");
    expect(api.changePlan).toHaveBeenNthCalledWith(1, "sub_1", {
      ...base,
      product_id: "pdt_py",
      proration_billing_mode: "prorated_immediately",
      effective_at: "immediately",
      on_payment_failure: "prevent_change",
    });
    // A failed payment must not renew the plan the person asked to leave.
    expect(api.changePlan).toHaveBeenNthCalledWith(2, "sub_1", {
      ...base,
      product_id: "pdt_sm",
      // Dodo refuses any other mode at the renewal; its payment replaces the renewal's.
      proration_billing_mode: "full_immediately",
      effective_at: "next_billing_date",
      on_payment_failure: "apply_change",
    });
  });

  it("has no payment to wait for when Dodo charges nothing", async () => {
    const api = fakeApi({ changePlan: vi.fn(async () => ({ payment_id: null })) });
    expect(
      await createDodoProvider(config, api, KEY).changePlan(
        "sub_1",
        { plan: "pro", interval: "monthly" },
        "now",
      ),
    ).toEqual({ ok: true, paymentId: null });
  });

  it("answers busy, not unavailable, while another change waits for its payment (409)", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const conflict = vi.fn(async () => {
      throw Object.assign(new Error("conflict"), { status: 409 });
    });
    const provider = createDodoProvider(
      config,
      fakeApi({
        changePlan: conflict,
        previewChangePlan: conflict,
        cancelChangePlan: conflict,
        updateSubscription: conflict,
      }),
      KEY,
    );
    const target = { plan: "pro", interval: "monthly" } as const;
    const busy = { ok: false, error: "busy" };
    expect(await provider.changePlan("sub_1", target, "now")).toEqual(busy);
    expect(await provider.previewChange("sub_1", target)).toEqual(busy);
    expect(await provider.cancelScheduledChange("sub_1")).toEqual(busy);
    expect(await provider.resume("sub_1")).toEqual(busy);
  });

  it.each([
    ["succeeded", "succeeded"],
    ["failed", "failed"],
    ["cancelled", "failed"],
    ["processing", "processing"],
    ["requires_customer_action", "processing"],
    [null, "processing"],
  ] as const)("reads a payment that is %s as %s", async (status, outcome) => {
    const api = fakeApi({
      retrievePayment: vi.fn(async () => ({ subscription_id: "sub_1", status })),
    });
    expect(await createDodoProvider(config, api, KEY).paymentOutcome("pay_up")).toEqual({
      ok: true,
      outcome,
    });
  });

  it("prices a switch with the same terms as making it", async () => {
    const api = fakeApi();
    const result = await createDodoProvider(config, api, KEY).previewChange("sub_1", {
      plan: "pro",
      interval: "monthly",
    });
    expect(result).toEqual({ ok: true, amount: 1234, currency: "USD" });
    expect(api.previewChangePlan).toHaveBeenCalledWith("sub_1", {
      ...base,
      product_id: "pdt_pm",
      proration_billing_mode: "prorated_immediately",
      effective_at: "immediately",
      on_payment_failure: "prevent_change",
    });
  });

  it("drops a waiting switch, and undoes a cancel", async () => {
    const api = fakeApi();
    const provider = createDodoProvider(config, api, KEY);
    expect(await provider.cancelScheduledChange("sub_1")).toEqual({ ok: true });
    expect(await provider.resume("sub_1")).toEqual({ ok: true });
    expect(api.cancelChangePlan).toHaveBeenCalledWith("sub_1");
    expect(api.updateSubscription).toHaveBeenCalledWith("sub_1", {
      cancel_at_next_billing_date: false,
    });
  });

  it("gives a typed failure for each when Dodo refuses", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const reject = vi.fn(async () => {
      throw new Error("refused");
    });
    const provider = createDodoProvider(
      config,
      fakeApi({
        changePlan: reject,
        previewChangePlan: reject,
        cancelChangePlan: reject,
        updateSubscription: reject,
      }),
      KEY,
    );
    const target = { plan: "pro", interval: "monthly" } as const;
    const failure = { ok: false, error: "unavailable" };
    expect(await provider.changePlan("sub_1", target, "now")).toEqual(failure);
    expect(await provider.previewChange("sub_1", target)).toEqual(failure);
    expect(await provider.cancelScheduledChange("sub_1")).toEqual(failure);
    expect(await provider.resume("sub_1")).toEqual(failure);
  });
});

describe("the regular check's reads (slice 5)", () => {
  it("lists a customer's subscriptions newest first", async () => {
    const api = fakeApi({
      listSubscriptions: vi.fn(async () => [
        { subscription_id: "sub_old", created_at: "2026-11-01T00:00:00Z" },
        { subscription_id: "sub_new", created_at: "2026-12-01T00:00:00Z" },
      ]),
    });
    const result = await createDodoProvider(config, api, null).subscriptionsOf("cus_1");
    expect(result).toEqual({ ok: true, subscriptionIds: ["sub_new", "sub_old"] });
    expect(api.listSubscriptions).toHaveBeenCalledWith("cus_1");
  });

  it("finds our webhook endpoint by its URL", async () => {
    const url = "https://papertwig.com/api/billing/dodo";
    const api = fakeApi({
      listWebhooks: vi.fn(async () => [
        { url: "https://elsewhere.example/hook", disabled: false },
        { url, disabled: true, filter_types: ["subscription.active"] },
      ]),
    });
    const provider = createDodoProvider(config, api, null);
    expect(await provider.webhookEndpoint(url)).toEqual({
      ok: true,
      problem: { kind: "disabled" },
    });
    expect(await provider.webhookEndpoint("https://papertwig.com/other")).toEqual({
      ok: true,
      problem: { kind: "missing" },
    });
  });

  it("reads no filter as every event, and fails typed when Dodo can't be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const url = "https://papertwig.com/api/billing/dodo";
    const open = createDodoProvider(
      config,
      fakeApi({ listWebhooks: vi.fn(async () => [{ url, filter_types: null }]) }),
      null,
    );
    expect(await open.webhookEndpoint(url)).toEqual({ ok: true, problem: null });
    const reject = vi.fn(async () => {
      throw Object.assign(new Error("forbidden"), { status: 403 });
    });
    const down = createDodoProvider(
      config,
      fakeApi({ listWebhooks: reject, listSubscriptions: reject }),
      null,
    );
    const failure = { ok: false, error: "unavailable" };
    expect(await down.webhookEndpoint(url)).toEqual(failure);
    expect(await down.subscriptionsOf("cus_1")).toEqual(failure);
  });
});

describe("extra custom domains (Phase 6 slice 6)", () => {
  const sub = (over: Record<string, unknown> = {}) =>
    vi.fn(async (id: string) => ({
      subscription_id: id,
      customer: { customer_id: "cus_1" },
      product_id: "pdt_pm",
      status: "active",
      next_billing_date: "2027-01-16T00:00:00Z",
      cancel_at_next_billing_date: false,
      addons: [
        { addon_id: "adn_m", quantity: 2 },
        { addon_id: "adn_other", quantity: 1 },
      ],
      ...over,
    }));

  it("reads the extras now and in a waiting change", async () => {
    const api = fakeApi({
      retrieveSubscription: sub({
        scheduled_change: {
          product_id: "pdt_pm",
          effective_at: "2027-01-16T00:00:00Z",
          addons: [{ addon_id: "adn_m", quantity: 1 }],
        },
      }),
    });
    const result = await createDodoProvider(config, api, KEY).getSubscription("sub_1");
    expect(result.ok && result.subscription.extraDomains).toBe(2);
    expect(result.ok && result.subscription.scheduledChange).toEqual({
      plan: "pro",
      interval: "monthly",
      at: new Date("2027-01-16T00:00:00Z"),
      extraDomains: 1,
      extraSeats: 0,
    });
  });

  it("carries the extras to the other interval, keeping add-ons not ours, and drops them for Starter", async () => {
    const api = fakeApi({ retrieveSubscription: sub() });
    const provider = createDodoProvider(config, api, KEY);
    await provider.changePlan("sub_1", { plan: "pro", interval: "yearly" }, "now");
    expect(api.changePlan).toHaveBeenLastCalledWith(
      "sub_1",
      expect.objectContaining({
        product_id: "pdt_py",
        addons: [
          { addon_id: "adn_other", quantity: 1 },
          { addon_id: "adn_y", quantity: 2 },
        ],
      }),
    );
    await provider.changePlan("sub_1", { plan: "starter", interval: "monthly" }, "period_end");
    expect(api.changePlan).toHaveBeenLastCalledWith(
      "sub_1",
      expect.objectContaining({
        product_id: "pdt_sm",
        addons: [{ addon_id: "adn_other", quantity: 1 }],
      }),
    );
    await provider.previewChange("sub_1", { plan: "pro", interval: "yearly" });
    expect(api.previewChangePlan).toHaveBeenLastCalledWith(
      "sub_1",
      expect.objectContaining({
        addons: expect.arrayContaining([{ addon_id: "adn_y", quantity: 2 }]),
      }),
    );
  });

  it("keeps the extras a waiting change to Pro will have", async () => {
    const api = fakeApi({
      retrieveSubscription: sub({
        scheduled_change: {
          product_id: "pdt_pm",
          effective_at: "2027-01-16T00:00:00Z",
          addons: [{ addon_id: "adn_m", quantity: 1 }],
        },
      }),
    });
    await createDodoProvider(config, api, KEY).changePlan(
      "sub_1",
      { plan: "pro", interval: "yearly" },
      "period_end",
    );
    expect(api.changePlan).toHaveBeenLastCalledWith(
      "sub_1",
      expect.objectContaining({
        addons: expect.arrayContaining([{ addon_id: "adn_y", quantity: 1 }]),
      }),
    );
  });

  it("adds monthly extras free until the renewal, yearly ones charged now, fewer at the renewal", async () => {
    const monthly = fakeApi({ retrieveSubscription: sub() });
    const p = createDodoProvider(config, monthly, KEY);
    expect(await p.setExtras("sub_1", "domains", 3, "now")).toEqual({
      ok: true,
      paymentId: "pay_up",
    });
    expect(monthly.changePlan).toHaveBeenLastCalledWith("sub_1", {
      product_id: "pdt_pm",
      quantity: 1,
      addons: [
        { addon_id: "adn_other", quantity: 1 },
        { addon_id: "adn_m", quantity: 3 },
      ],
      proration_billing_mode: "do_not_bill",
      effective_at: "immediately",
      on_payment_failure: "prevent_change",
      cancel_scheduled_change_plan: false,
    });
    await p.setExtras("sub_1", "domains", 1, "period_end");
    expect(monthly.changePlan).toHaveBeenLastCalledWith(
      "sub_1",
      expect.objectContaining({
        addons: [
          { addon_id: "adn_other", quantity: 1 },
          { addon_id: "adn_m", quantity: 1 },
        ],
        proration_billing_mode: "full_immediately",
        effective_at: "next_billing_date",
        on_payment_failure: "apply_change",
        cancel_scheduled_change_plan: true,
      }),
    );
    const yearly = fakeApi({ retrieveSubscription: sub({ product_id: "pdt_py", addons: [] }) });
    const y = createDodoProvider(config, yearly, KEY);
    expect(await y.previewExtras("sub_1", "domains", 1)).toEqual({
      ok: true,
      amount: 1234,
      currency: "USD",
    });
    await y.setExtras("sub_1", "domains", 1, "now");
    expect(yearly.changePlan).toHaveBeenLastCalledWith(
      "sub_1",
      expect.objectContaining({
        addons: [{ addon_id: "adn_y", quantity: 1 }],
        proration_billing_mode: "prorated_immediately",
      }),
    );
    await y.setExtras("sub_1", "domains", 0, "period_end");
    expect(yearly.changePlan).toHaveBeenLastCalledWith(
      "sub_1",
      expect.objectContaining({ addons: [], proration_billing_mode: "full_immediately" }),
    );
  });

  it("refuses extras on Starter or while they are not on sale", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const starter = fakeApi({ retrieveSubscription: sub({ product_id: "pdt_sm" }) });
    expect(
      await createDodoProvider(config, starter, KEY).setExtras("sub_1", "domains", 1, "now"),
    ).toEqual({
      ok: false,
      error: "unavailable",
    });
    expect(starter.changePlan).not.toHaveBeenCalled();
    const off = fakeApi({ retrieveSubscription: sub() });
    const noSale = createDodoProvider(
      { ...config, addons: { ...config.addons, domains: null } },
      off,
      KEY,
    );
    expect((await noSale.setExtras("sub_1", "domains", 1, "now")).ok).toBe(false);
    expect((await noSale.previewExtras("sub_1", "domains", 1)).ok).toBe(false);
  });
});

describe("extra seats (Phase 6b slice 4)", () => {
  const sub = (over: Record<string, unknown> = {}) =>
    vi.fn(async (id: string) => ({
      subscription_id: id,
      customer: { customer_id: "cus_1" },
      product_id: "pdt_pm",
      status: "active",
      next_billing_date: "2027-01-16T00:00:00Z",
      cancel_at_next_billing_date: false,
      addons: [
        { addon_id: "adn_m", quantity: 2 },
        { addon_id: "adn_sm", quantity: 3 },
        { addon_id: "adn_other", quantity: 1 },
      ],
      ...over,
    }));

  it("reads seats apart from domains", async () => {
    const api = fakeApi({ retrieveSubscription: sub() });
    const result = await createDodoProvider(config, api, KEY).getSubscription("sub_1");
    expect(result.ok && result.subscription).toMatchObject({ extraDomains: 2, extraSeats: 3 });
  });

  it("charges the rest of the month now for more seats, keeping the domains", async () => {
    const api = fakeApi({ retrieveSubscription: sub() });
    const p = createDodoProvider(config, api, KEY);
    expect(await p.previewExtras("sub_1", "seats", 4)).toEqual({
      ok: true,
      amount: 1234,
      currency: "USD",
    });
    await p.setExtras("sub_1", "seats", 4, "now");
    expect(api.changePlan).toHaveBeenLastCalledWith("sub_1", {
      product_id: "pdt_pm",
      quantity: 1,
      addons: [
        { addon_id: "adn_other", quantity: 1 },
        { addon_id: "adn_m", quantity: 2 },
        { addon_id: "adn_sm", quantity: 4 },
      ],
      proration_billing_mode: "prorated_immediately",
      effective_at: "immediately",
      on_payment_failure: "prevent_change",
      cancel_scheduled_change_plan: false,
    });
  });

  it("sells seats on Starter, and a switch to Starter keeps them but drops the domains", async () => {
    const starter = fakeApi({
      retrieveSubscription: sub({ product_id: "pdt_sy", addons: [] }),
    });
    await createDodoProvider(config, starter, KEY).setExtras("sub_1", "seats", 1, "now");
    expect(starter.changePlan).toHaveBeenLastCalledWith(
      "sub_1",
      expect.objectContaining({ addons: [{ addon_id: "adn_sy", quantity: 1 }] }),
    );
    const pro = fakeApi({ retrieveSubscription: sub() });
    await createDodoProvider(config, pro, KEY).changePlan(
      "sub_1",
      { plan: "starter", interval: "yearly" },
      "period_end",
    );
    expect(pro.changePlan).toHaveBeenLastCalledWith(
      "sub_1",
      expect.objectContaining({
        product_id: "pdt_sy",
        addons: [
          { addon_id: "adn_other", quantity: 1 },
          { addon_id: "adn_sy", quantity: 3 },
        ],
      }),
    );
  });

  it("fewer seats at the renewal keep fewer domains already set for it", async () => {
    const api = fakeApi({
      retrieveSubscription: sub({
        scheduled_change: {
          product_id: "pdt_pm",
          effective_at: "2027-01-16T00:00:00Z",
          addons: [
            { addon_id: "adn_m", quantity: 1 },
            { addon_id: "adn_sm", quantity: 3 },
            { addon_id: "adn_other", quantity: 1 },
          ],
        },
      }),
    });
    await createDodoProvider(config, api, KEY).setExtras("sub_1", "seats", 1, "period_end");
    expect(api.changePlan).toHaveBeenLastCalledWith(
      "sub_1",
      expect.objectContaining({
        addons: [
          { addon_id: "adn_other", quantity: 1 },
          { addon_id: "adn_m", quantity: 1 },
          { addon_id: "adn_sm", quantity: 1 },
        ],
        effective_at: "next_billing_date",
        cancel_scheduled_change_plan: true,
      }),
    );
  });

  it("refuses seats while they are not on sale", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const api = fakeApi({ retrieveSubscription: sub() });
    const off = createDodoProvider(
      { ...config, addons: { ...config.addons, seats: null } },
      api,
      KEY,
    );
    expect((await off.setExtras("sub_1", "seats", 4, "now")).ok).toBe(false);
    expect(api.changePlan).not.toHaveBeenCalled();
  });
});
