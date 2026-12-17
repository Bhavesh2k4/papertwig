import { BILLING_ERRORS, type BillingProvider } from "@papertwig/core/billing";
import type { SubscriptionDetails } from "@papertwig/db/billing";
import { describe, expect, it, vi } from "vitest";
import {
  EXTRA_ERRORS,
  type ExtrasDeps,
  previewExtraDomains,
  setExtraDomainCount,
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
    cancelScheduledChange: vi.fn(async () => ({ ok: true as const })),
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

/** Pro monthly with 3 extras, 1 of them set to go at the renewal. */
const DROPPING: SubscriptionDetails = {
  ...PRO,
  extraDomains: 3,
  scheduledChange: { plan: "pro", interval: "monthly", at: END, extraDomains: 2 },
};

describe("previewExtraDomains", () => {
  it("monthly, more: free until the renewal, then $3 a month each; asks Dodo nothing", async () => {
    const d = deps(PRO);
    expect(await previewExtraDomains(d, 7)).toEqual({
      ok: true,
      kind: "free",
      more: 6,
      until: END,
      price: "$3.00 a month",
    });
    expect(d.provider?.previewExtraDomains).not.toHaveBeenCalled();
  });

  it("yearly, more: Dodo's prorated charge for the new number now, then $25 a year", async () => {
    const d = deps(YEARLY);
    expect(await previewExtraDomains(d, 3)).toEqual({
      ok: true,
      kind: "now",
      more: 2,
      amount: "$19.18",
      price: "$25.00 a year",
    });
    expect(d.provider?.previewExtraDomains).toHaveBeenCalledWith("sub_1", 3);
  });

  it("fewer: how many, from the renewal; back to today's number keeps them all", async () => {
    expect(await previewExtraDomains(deps({ ...PRO, extraDomains: 7 }), 5)).toEqual({
      ok: true,
      kind: "fewer",
      fewer: 2,
      at: END,
    });
    expect(await previewExtraDomains(deps(DROPPING), 3)).toEqual({
      ok: true,
      kind: "keep",
      count: 3,
    });
  });

  it("refuses anything but a whole number from 0, and the number already set", async () => {
    for (const bad of [-1, 1.5, "", "two", "1e1", null, undefined]) {
      expect(message(await previewExtraDomains(deps(PRO), bad))).toBe(EXTRA_ERRORS.bad);
    }
    expect(message(await previewExtraDomains(deps(PRO), 1))).toBe(EXTRA_ERRORS.same);
    expect(message(await previewExtraDomains(deps(DROPPING), 2))).toBe(EXTRA_ERRORS.same);
  });
});

describe("setExtraDomainCount", () => {
  it("monthly, more: all of them now in one change, then read again", async () => {
    const d = deps(PRO, { ...PRO, extraDomains: 7 });
    expect(await setExtraDomainCount(d, "7")).toEqual({
      ok: true,
      message: "You now have 7 extra domains.",
    });
    expect(d.provider?.setExtraDomains).toHaveBeenCalledOnce();
    expect(d.provider?.setExtraDomains).toHaveBeenCalledWith("sub_1", 7, "now");
    expect(d.sync).toHaveBeenCalledWith(d.provider, "sub_1");
  });

  it("yearly with the payment still processing: counts once paid", async () => {
    expect(message(await setExtraDomainCount(deps(YEARLY), "2"))).toBe(
      "Your extra domains are added once the payment goes through. Indian cards and UPI can take up to 2 days.",
    );
  });

  it("fewer from the renewal; those paid for keep working", async () => {
    const d = deps({ ...PRO, extraDomains: 7 });
    expect(message(await setExtraDomainCount(d, "5"))).toBe(
      "You go to 5 extra domains on 16 January 2027. Until then, all 7 keep working.",
    );
    expect(d.provider?.setExtraDomains).toHaveBeenCalledWith("sub_1", 5, "period_end");
    const one = deps(PRO);
    expect(message(await setExtraDomainCount(one, "0"))).toBe(
      "You go to no extra domains on 16 January 2027. Until then, yours keeps working.",
    );
  });

  it("fewer replaces fewer already waiting; today's number keeps them all", async () => {
    const d = deps(DROPPING);
    expect(message(await setExtraDomainCount(d, "1"))).toBe(
      "You go to 1 extra domain on 16 January 2027. Until then, all 3 keep working.",
    );
    expect(d.provider?.setExtraDomains).toHaveBeenCalledWith("sub_1", 1, "period_end");
    const keep = deps(DROPPING);
    expect(message(await setExtraDomainCount(keep, "3"))).toBe("You keep your 3 extra domains.");
    expect(keep.provider?.cancelScheduledChange).toHaveBeenCalledWith("sub_1");
    expect(keep.provider?.setExtraDomains).not.toHaveBeenCalled();
  });

  it("refuses anyone but the owner, and changes nothing", async () => {
    const d = deps(PRO, PRO, { workspace: { role: "admin" } });
    expect(message(await setExtraDomainCount(d, "2"))).toBe(BILLING_ERRORS.not_allowed);
    expect(d.provider?.setExtraDomains).not.toHaveBeenCalled();
  });

  it("refuses while add-ons aren't on sale, or billing is off", async () => {
    expect(message(await setExtraDomainCount(deps(PRO, PRO, { sellsExtras: false }), "2"))).toBe(
      EXTRA_ERRORS.off,
    );
    expect(message(await setExtraDomainCount(deps(PRO, PRO, { provider: null }), "2"))).toBe(
      BILLING_ERRORS.off,
    );
  });

  it("refuses on Starter, with no subscription, or a plan set to end", async () => {
    const starter: SubscriptionDetails = {
      ...PRO,
      planKey: "starter",
      current: { plan: "starter", interval: "monthly" },
    };
    expect(message(await setExtraDomainCount(deps(starter), "2"))).toBe(EXTRA_ERRORS.notPro);
    expect(message(await setExtraDomainCount(deps(null), "2"))).toBe(BILLING_ERRORS.notSubscribed);
    expect(message(await setExtraDomainCount(deps({ ...PRO, cancelAtPeriodEnd: true }), "0"))).toBe(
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
    expect(message(await setExtraDomainCount(deps(waiting), "2"))).toBe(BILLING_ERRORS.waiting);
  });

  it("refuses more while a switch or a drop waits, and fewer while a switch waits", async () => {
    const switching: SubscriptionDetails = {
      ...PRO,
      scheduledChange: { plan: "pro", interval: "yearly", at: END, extraDomains: 1 },
    };
    expect(message(await setExtraDomainCount(deps(switching), "2"))).toBe(EXTRA_ERRORS.switching);
    expect(message(await setExtraDomainCount(deps(switching), "0"))).toBe(EXTRA_ERRORS.switching);
    expect(message(await setExtraDomainCount(deps(DROPPING), "4"))).toBe(EXTRA_ERRORS.dropping);
  });

  it("refuses past one domain per project (15 extras on Pro) and asks Dodo nothing", async () => {
    const d = deps(PRO);
    expect(message(await setExtraDomainCount(d, "16"))).toBe(EXTRA_ERRORS.full);
    expect(message(await previewExtraDomains(deps(YEARLY), 16))).toBe(EXTRA_ERRORS.full);
    expect(d.provider?.setExtraDomains).not.toHaveBeenCalled();
    const room = deps(PRO, { ...PRO, extraDomains: 15 });
    expect((await setExtraDomainCount(room, "15")).ok).toBe(true);
  });

  it("says so when Dodo refuses, and saves nothing", async () => {
    const d = deps(PRO, PRO, {
      provider: provider({
        setExtraDomains: vi.fn(async () => ({ ok: false as const, error: "unavailable" as const })),
      }),
    });
    expect(message(await setExtraDomainCount(d, "2"))).toBe(BILLING_ERRORS.unavailable);
    expect(d.sync).not.toHaveBeenCalled();
  });
});
