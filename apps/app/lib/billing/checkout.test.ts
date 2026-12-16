import { BILLING_ERRORS, type BillingProvider } from "@papertwig/core/billing";
import { describe, expect, it, vi } from "vitest";
import { type BillingDeps, openPortal, startCheckout } from "./checkout.ts";

function provider(overrides: Partial<BillingProvider> = {}): BillingProvider {
  return {
    name: "dodo",
    createCustomer: vi.fn(async () => ({ ok: true as const, customerId: "cus_new" })),
    createCheckout: vi.fn(async () => ({
      ok: true as const,
      url: "https://test.checkout.dodopayments.com/s/1",
    })),
    createPortal: vi.fn(async () => ({
      ok: true as const,
      url: "https://customer.dodopayments.com/p/1",
    })),
    // Webhooks are not part of checkout (webhook.test.ts).
    verifyWebhook: vi.fn(() => null),
    getSubscription: vi.fn(),
    subscriptionOfPayment: vi.fn(),
    previewChange: vi.fn(),
    changePlan: vi.fn(),
    setExtraDomains: vi.fn(),
    previewExtraDomains: vi.fn(),
    cancelScheduledChange: vi.fn(),
    resume: vi.fn(),
    paymentOutcome: vi.fn(),
    subscriptionsOf: vi.fn(),
    webhookEndpoint: vi.fn(),
    ...overrides,
  };
}

function deps(overrides: Partial<BillingDeps> = {}): BillingDeps {
  return {
    provider: provider(),
    workspace: { role: "owner", plan: "free" },
    user: { id: "user-mine", email: "ada@example.test", name: "Ada" },
    appOrigin: "https://papertwig.com",
    subscription: vi.fn(async () => null),
    getCustomer: vi.fn(async () => null),
    saveCustomer: vi.fn(async (c) => c),
    ...overrides,
  };
}

const PRO_YEARLY = { plan: "pro", interval: "yearly" };

describe("startCheckout", () => {
  it("makes the person's customer once, then a checkout for them", async () => {
    const d = deps();
    const result = await startCheckout(d, PRO_YEARLY);
    expect(result).toEqual({ ok: true, url: "https://test.checkout.dodopayments.com/s/1" });
    expect(d.provider?.createCustomer).toHaveBeenCalledWith({
      userId: "user-mine",
      email: "ada@example.test",
      name: "Ada",
    });
    expect(d.saveCustomer).toHaveBeenCalledWith({
      provider: "dodo",
      providerCustomerId: "cus_new",
    });
    expect(d.provider?.createCheckout).toHaveBeenCalledWith({
      userId: "user-mine",
      customerId: "cus_new",
      plan: "pro",
      interval: "yearly",
      returnUrl: "https://papertwig.com/dashboard/settings/plan?checkout=done",
      cancelUrl: "https://papertwig.com/dashboard/settings/plan",
    });
  });

  it("reuses the person's saved customer", async () => {
    const d = deps({
      getCustomer: vi.fn(async () => ({ provider: "dodo", providerCustomerId: "cus_saved" })),
    });
    await startCheckout(d, { plan: "starter", interval: "monthly" });
    expect(d.provider?.createCustomer).not.toHaveBeenCalled();
    expect(d.provider?.createCheckout).toHaveBeenCalledWith(
      expect.objectContaining({ customerId: "cus_saved", plan: "starter", interval: "monthly" }),
    );
  });

  it("uses the customer kept when another request saved one first", async () => {
    const d = deps({
      saveCustomer: vi.fn(async () => ({ provider: "dodo", providerCustomerId: "cus_winner" })),
    });
    await startCheckout(d, PRO_YEARLY);
    expect(d.provider?.createCheckout).toHaveBeenCalledWith(
      expect.objectContaining({ customerId: "cus_winner" }),
    );
  });

  it("ignores a user, workspace, customer or product sent with the choice", async () => {
    const d = deps();
    await startCheckout(d, {
      ...PRO_YEARLY,
      userId: "user-theirs",
      workspaceId: "ws-theirs",
      customerId: "cus_theirs",
      productId: "pdt_cheap",
    });
    expect(d.provider?.createCheckout).toHaveBeenCalledWith(
      expect.objectContaining({ userId: "user-mine", customerId: "cus_new" }),
    );
  });

  it("refuses anyone but the owner before calling the provider", async () => {
    const d = deps({ workspace: { role: "member", plan: "free" } });
    expect(await startCheckout(d, PRO_YEARLY)).toEqual({
      ok: false,
      message: BILLING_ERRORS.not_allowed,
    });
    expect(d.provider?.createCustomer).not.toHaveBeenCalled();
    expect(d.provider?.createCheckout).not.toHaveBeenCalled();
  });

  it.each([{}, { plan: "free", interval: "yearly" }, { plan: "pro", interval: "daily" }, null])(
    "refuses a choice of %j",
    async (input) => {
      const d = deps();
      expect((await startCheckout(d, input)).ok).toBe(false);
      expect(d.provider?.createCheckout).not.toHaveBeenCalled();
    },
  );

  it("refuses while billing is off", async () => {
    expect(await startCheckout(deps({ provider: null }), PRO_YEARLY)).toEqual({
      ok: false,
      message: BILLING_ERRORS.off,
    });
  });

  it("refuses the current plan or a lower one", async () => {
    const d = deps({ workspace: { role: "owner", plan: "pro" } });
    expect(await startCheckout(d, { plan: "starter", interval: "yearly" })).toEqual({
      ok: false,
      message: BILLING_ERRORS.not_upgrade,
    });
    expect(d.provider?.createCheckout).not.toHaveBeenCalled();
  });

  it("refuses a second checkout while a subscription can still charge", async () => {
    const d = deps({
      workspace: { role: "owner", plan: "starter" },
      subscription: vi.fn(async () => ({ planKey: "starter" as const, status: "active" as const })),
    });
    expect(await startCheckout(d, PRO_YEARLY)).toEqual({
      ok: false,
      message: BILLING_ERRORS.subscribed,
    });
    expect(d.provider?.createCheckout).not.toHaveBeenCalled();
  });

  it("says nothing was charged when the customer cannot be made", async () => {
    const d = deps({
      provider: provider({
        createCustomer: vi.fn(async () => ({ ok: false as const, error: "unavailable" as const })),
      }),
    });
    expect(await startCheckout(d, PRO_YEARLY)).toEqual({
      ok: false,
      message: BILLING_ERRORS.unavailable,
    });
    expect(d.saveCustomer).not.toHaveBeenCalled();
  });

  it("says nothing was charged when the checkout cannot be made", async () => {
    const d = deps({
      provider: provider({
        createCheckout: vi.fn(async () => ({ ok: false as const, error: "unavailable" as const })),
      }),
    });
    expect(await startCheckout(d, PRO_YEARLY)).toEqual({
      ok: false,
      message: BILLING_ERRORS.unavailable,
    });
  });
});

describe("openPortal", () => {
  const saved = vi.fn(async () => ({ provider: "dodo", providerCustomerId: "cus_saved" }));

  it("opens the portal for the signed-in person's customer", async () => {
    const d = deps({ getCustomer: saved });
    expect(await openPortal(d)).toEqual({ ok: true, url: "https://customer.dodopayments.com/p/1" });
    expect(d.provider?.createPortal).toHaveBeenCalledWith({
      customerId: "cus_saved",
      returnUrl: "https://papertwig.com/dashboard/settings/plan",
    });
  });

  it("refuses anyone but the owner", async () => {
    const d = deps({
      getCustomer: saved,
      workspace: { role: "member", plan: "pro" },
    });
    expect(await openPortal(d)).toEqual({ ok: false, message: BILLING_ERRORS.not_allowed });
    expect(d.provider?.createPortal).not.toHaveBeenCalled();
  });

  it("says there is no billing account before the first checkout", async () => {
    const d = deps();
    expect(await openPortal(d)).toEqual({ ok: false, message: BILLING_ERRORS.noCustomer });
    expect(d.provider?.createCustomer).not.toHaveBeenCalled();
  });

  it("refuses while billing is off", async () => {
    expect(await openPortal(deps({ provider: null, getCustomer: saved }))).toEqual({
      ok: false,
      message: BILLING_ERRORS.off,
    });
  });
});
