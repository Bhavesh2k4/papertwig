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
    const result = await createDodoProvider(config, api).createCustomer({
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
    await createDodoProvider(config, api).createCustomer({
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
    const result = await createDodoProvider(config, api).createCheckout({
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
    });
  });

  it.each([null, undefined, "https://evil.test/pay", "http://checkout.dodopayments.com/x"])(
    "refuses a checkout link of %j",
    async (url) => {
      vi.spyOn(console, "error").mockImplementation(() => {});
      const api = fakeApi({ createCheckoutSession: vi.fn(async () => ({ checkout_url: url })) });
      const result = await createDodoProvider(config, api).createCheckout(checkout);
      expect(result).toEqual({ ok: false, error: "unavailable" });
    },
  );
});

describe("createPortal", () => {
  it("opens the portal for the customer, coming back to the given page", async () => {
    const api = fakeApi();
    const result = await createDodoProvider(config, api).createPortal({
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
    const result = await createDodoProvider(config, api).createPortal({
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
