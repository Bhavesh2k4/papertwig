import { BILLING_ERRORS, type BillingProvider } from "@papertwig/core/billing";
import type { SubscriptionDetails } from "@papertwig/db/billing";
import { describe, expect, it, vi } from "vitest";
import {
  addExtraDomain,
  EXTRA_ERRORS,
  type ExtrasDeps,
  previewExtraDomain,
  removeExtraDomain,
} from "./extra-domains.ts";

const END = new Date("2027-01-16T00:00:00Z");
const NOW = new Date("2026-12-20T00:00:00Z");

/** Pro monthly with one extra domain, active and paid. */
const PRO: SubscriptionDetails = {
  providerSubscriptionId: "sub_1",
  status: "active",
  planKey: "pro",
  current: { plan: "pro", interval: "monthly" },
  currentPeriodEnd: END,
  cancelAtPeriodEnd: false,
  scheduledChange: null,
  extraDomains: 1,
  entitlement: {
    planKey: "pro",
    status: "active",
    statusSince: new Date("2026-12-16T00:00:00Z"),
    paymentFailedAt: null,
    pendingUpgrade: null,
  },
  upgradeFailed: null,
};
const YEARLY: SubscriptionDetails = { ...PRO, current: { plan: "pro", interval: "yearly" } };

function provider(overrides: Partial<BillingProvider> = {}): BillingProvider {
  return {
    name: "dodo",
    createCustomer: vi.fn(),
    createCheckout: vi.fn(),
    createPortal: vi.fn(),
    verifyWebhook: vi.fn(() => null),
    getSubscription: vi.fn(),
    subscriptionOfPayment: vi.fn(),
    previewChange: vi.fn(),
    changePlan: vi.fn(),
    setExtraDomains: vi.fn(async () => ({ ok: true as const, paymentId: null })),
    previewExtraDomains: vi.fn(async () => ({ ok: true as const, amount: 1918, currency: "USD" })),
    cancelScheduledChange: vi.fn(),
    resume: vi.fn(),
    paymentOutcome: vi.fn(),
    subscriptionsOf: vi.fn(),
    webhookEndpoint: vi.fn(),
    ...overrides,
  };
}

function deps(
  before: SubscriptionDetails | null,
  after: SubscriptionDetails | null = before,
  overrides: Partial<ExtrasDeps> = {},
): ExtrasDeps {
  let synced = false;
  return {
    provider: provider(),
    workspace: { role: "owner" },
    subscription: vi.fn(async () => (synced ? after : before)),
    sync: vi.fn(async () => {
      synced = true;
      return true;
    }),
    now: () => NOW,
    sellsExtras: true,
    ...overrides,
  };
}

const message = (result: { ok: boolean; message?: string }) => result.message;

describe("previewExtraDomain", () => {
  it("monthly: free until the renewal, then $3 a month; asks Dodo nothing", async () => {
    const d = deps(PRO);
    expect(await previewExtraDomain(d)).toEqual({
      ok: true,
      kind: "free",
      until: END,
      price: "$3.00 a month",
    });
    expect(d.provider?.previewExtraDomains).not.toHaveBeenCalled();
  });

  it("yearly: Dodo's prorated charge for one more now, then $25 a year", async () => {
    const d = deps(YEARLY);
    expect(await previewExtraDomain(d)).toEqual({
      ok: true,
      kind: "now",
      amount: "$19.18",
      price: "$25.00 a year",
    });
    expect(d.provider?.previewExtraDomains).toHaveBeenCalledWith("sub_1", 2);
  });
});

describe("addExtraDomain", () => {
  it("monthly: one more now, then read again", async () => {
    const d = deps(PRO, { ...PRO, extraDomains: 2 });
    expect(await addExtraDomain(d)).toEqual({ ok: true, message: "You now have 2 extra domains." });
    expect(d.provider?.setExtraDomains).toHaveBeenCalledWith("sub_1", 2, "now");
    expect(d.sync).toHaveBeenCalledWith(d.provider, "sub_1");
  });

  it("yearly with the payment still processing: counts once paid", async () => {
    const d = deps(YEARLY);
    expect(message(await addExtraDomain(d))).toBe(
      "Your extra domain is added once the payment goes through. Indian cards and UPI can take up to 2 days.",
    );
  });

  it("refuses anyone but the owner, and changes nothing", async () => {
    const d = deps(PRO, PRO, { workspace: { role: "admin" } });
    expect(message(await addExtraDomain(d))).toBe(BILLING_ERRORS.not_allowed);
    expect(d.provider?.setExtraDomains).not.toHaveBeenCalled();
  });

  it("refuses while add-ons aren't on sale, or billing is off", async () => {
    expect(message(await addExtraDomain(deps(PRO, PRO, { sellsExtras: false })))).toBe(
      EXTRA_ERRORS.off,
    );
    expect(message(await addExtraDomain(deps(PRO, PRO, { provider: null })))).toBe(
      BILLING_ERRORS.off,
    );
  });

  it("refuses on Starter, with no subscription, or a plan set to end", async () => {
    const starter: SubscriptionDetails = {
      ...PRO,
      planKey: "starter",
      current: { plan: "starter", interval: "monthly" },
    };
    expect(message(await addExtraDomain(deps(starter)))).toBe(EXTRA_ERRORS.notPro);
    expect(message(await addExtraDomain(deps(null)))).toBe(BILLING_ERRORS.notSubscribed);
    expect(message(await addExtraDomain(deps({ ...PRO, cancelAtPeriodEnd: true })))).toBe(
      EXTRA_ERRORS.ending,
    );
  });

  it("refuses while an upgrade's payment is processing", async () => {
    const waiting: SubscriptionDetails = {
      ...PRO,
      entitlement: {
        ...PRO.entitlement,
        pendingUpgrade: { plan: "pro", interval: "yearly", since: NOW },
      },
    };
    expect(message(await addExtraDomain(deps(waiting)))).toBe(BILLING_ERRORS.waiting);
  });

  it("refuses while a switch or a drop waits for the renewal", async () => {
    const switching: SubscriptionDetails = {
      ...PRO,
      scheduledChange: { plan: "starter", interval: "monthly", at: END, extraDomains: 0 },
    };
    const dropping: SubscriptionDetails = {
      ...PRO,
      scheduledChange: { plan: "pro", interval: "monthly", at: END, extraDomains: 0 },
    };
    expect(message(await addExtraDomain(deps(switching)))).toBe(EXTRA_ERRORS.switching);
    expect(message(await addExtraDomain(deps(dropping)))).toBe(EXTRA_ERRORS.dropping);
  });

  it("refuses past one domain per project (15 extras on Pro) and asks Dodo nothing", async () => {
    const full: SubscriptionDetails = { ...PRO, extraDomains: 15 };
    const dodo = provider();
    expect(message(await addExtraDomain(deps(full, full, { provider: dodo })))).toBe(
      EXTRA_ERRORS.full,
    );
    expect(message(await previewExtraDomain(deps({ ...YEARLY, extraDomains: 15 })))).toBe(
      EXTRA_ERRORS.full,
    );
    expect(dodo.setExtraDomains).not.toHaveBeenCalled();
    const room = deps({ ...PRO, extraDomains: 14 }, { ...PRO, extraDomains: 15 });
    expect((await addExtraDomain(room)).ok).toBe(true);
  });

  it("says so when Dodo refuses, and saves nothing", async () => {
    const d = deps(PRO, PRO, {
      provider: provider({
        setExtraDomains: vi.fn(async () => ({ ok: false as const, error: "unavailable" as const })),
      }),
    });
    expect(message(await addExtraDomain(d))).toBe(BILLING_ERRORS.unavailable);
    expect(d.sync).not.toHaveBeenCalled();
  });
});

describe("removeExtraDomain", () => {
  it("one fewer from the renewal; the one paid for keeps working", async () => {
    const d = deps(PRO);
    expect(message(await removeExtraDomain(d))).toBe(
      "You go to no extra domains on 16 January 2027. Until then, yours keeps working.",
    );
    expect(d.provider?.setExtraDomains).toHaveBeenCalledWith("sub_1", 0, "period_end");
  });

  it("counts down from a drop already waiting", async () => {
    const d = deps({
      ...PRO,
      extraDomains: 3,
      scheduledChange: { plan: "pro", interval: "monthly", at: END, extraDomains: 2 },
    });
    expect(message(await removeExtraDomain(d))).toBe(
      "You go to 1 extra domain on 16 January 2027. Until then, all 3 keep working.",
    );
    expect(d.provider?.setExtraDomains).toHaveBeenCalledWith("sub_1", 1, "period_end");
  });

  it("refuses with none left, or while a plan switch waits", async () => {
    expect(message(await removeExtraDomain(deps({ ...PRO, extraDomains: 0 })))).toBe(
      EXTRA_ERRORS.none,
    );
    const switching: SubscriptionDetails = {
      ...PRO,
      scheduledChange: { plan: "pro", interval: "yearly", at: END, extraDomains: 1 },
    };
    expect(message(await removeExtraDomain(deps(switching)))).toBe(EXTRA_ERRORS.switching);
  });
});
