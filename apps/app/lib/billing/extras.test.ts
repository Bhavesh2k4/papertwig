import { BILLING_ERRORS, type BillingProvider } from "@papertwig/core/billing";
import type { SubscriptionDetails } from "@papertwig/db/billing";
import { describe, expect, it, vi } from "vitest";
import { type ExtrasDeps, extraErrors, previewExtras, setExtraCount } from "./extras.ts";

const EXTRA_ERRORS = extraErrors("domains");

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
  extraSeats: 0,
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
    setExtras: vi.fn(async () => ({ ok: true as const, paymentId: null })),
    previewExtras: vi.fn(async () => ({ ok: true as const, amount: 1918, currency: "USD" })),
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
  extraSeats: 0,
  scheduledChange: { plan: "pro", interval: "monthly", at: END, extraDomains: 2, extraSeats: 0 },
};

describe("previewExtras, domains", () => {
  it("monthly, more: free until the renewal, then $3 a month each; asks Dodo nothing", async () => {
    const d = deps(PRO);
    expect(await previewExtras(d, "domains", 7)).toEqual({
      ok: true,
      kind: "free",
      more: 6,
      until: END,
      price: "$3.00 a month",
    });
    expect(d.provider?.previewExtras).not.toHaveBeenCalled();
  });

  it("yearly, more: Dodo's prorated charge for the new number now, then $25 a year", async () => {
    const d = deps(YEARLY);
    expect(await previewExtras(d, "domains", 3)).toEqual({
      ok: true,
      kind: "now",
      more: 2,
      amount: "$19.18",
      price: "$25.00 a year",
      period: "year",
    });
    expect(d.provider?.previewExtras).toHaveBeenCalledWith("sub_1", "domains", 3);
  });

  it("fewer: how many, from the renewal; back to today's number keeps them all", async () => {
    expect(
      await previewExtras(deps({ ...PRO, extraDomains: 7, extraSeats: 0 }), "domains", 5),
    ).toEqual({
      ok: true,
      kind: "fewer",
      fewer: 2,
      at: END,
    });
    expect(await previewExtras(deps(DROPPING), "domains", 3)).toEqual({
      ok: true,
      kind: "keep",
      count: 3,
    });
  });

  it("refuses anything but a whole number from 0, and the number already set", async () => {
    for (const bad of [-1, 1.5, "", "two", "1e1", null, undefined]) {
      expect(message(await previewExtras(deps(PRO), "domains", bad))).toBe(EXTRA_ERRORS.bad);
    }
    expect(message(await previewExtras(deps(PRO), "domains", 1))).toBe(EXTRA_ERRORS.same);
    expect(message(await previewExtras(deps(DROPPING), "domains", 2))).toBe(EXTRA_ERRORS.same);
  });
});

describe("setExtraCount, domains", () => {
  it("monthly, more: all of them now in one change, then read again", async () => {
    const d = deps(PRO, { ...PRO, extraDomains: 7, extraSeats: 0 });
    expect(await setExtraCount(d, "domains", "7")).toEqual({
      ok: true,
      message: "You now have 7 extra domains.",
    });
    expect(d.provider?.setExtras).toHaveBeenCalledOnce();
    expect(d.provider?.setExtras).toHaveBeenCalledWith("sub_1", "domains", 7, "now");
    expect(d.sync).toHaveBeenCalledWith(d.provider, "sub_1");
  });

  it("yearly with the payment still processing: counts once paid", async () => {
    expect(message(await setExtraCount(deps(YEARLY), "domains", "2"))).toBe(
      "Your extra domains are added once the payment goes through. Indian cards and UPI can take up to 2 days.",
    );
  });

  it("fewer from the renewal; those paid for keep working", async () => {
    const d = deps({ ...PRO, extraDomains: 7, extraSeats: 0 });
    expect(message(await setExtraCount(d, "domains", "5"))).toBe(
      "You go to 5 extra domains on 16 January 2027. Until then, all 7 keep working.",
    );
    expect(d.provider?.setExtras).toHaveBeenCalledWith("sub_1", "domains", 5, "period_end");
    const one = deps(PRO);
    expect(message(await setExtraCount(one, "domains", "0"))).toBe(
      "You go to no extra domains on 16 January 2027. Until then, yours keeps working.",
    );
  });

  it("fewer replaces fewer already waiting; today's number keeps them all", async () => {
    const d = deps(DROPPING);
    expect(message(await setExtraCount(d, "domains", "1"))).toBe(
      "You go to 1 extra domain on 16 January 2027. Until then, all 3 keep working.",
    );
    expect(d.provider?.setExtras).toHaveBeenCalledWith("sub_1", "domains", 1, "period_end");
    const keep = deps(DROPPING);
    expect(message(await setExtraCount(keep, "domains", "3"))).toBe(
      "You keep your 3 extra domains.",
    );
    expect(keep.provider?.cancelScheduledChange).toHaveBeenCalledWith("sub_1");
    expect(keep.provider?.setExtras).not.toHaveBeenCalled();
  });

  it("refuses anyone but the owner, and changes nothing", async () => {
    const d = deps(PRO, PRO, { workspace: { role: "admin" } });
    expect(message(await setExtraCount(d, "domains", "2"))).toBe(BILLING_ERRORS.not_allowed);
    expect(d.provider?.setExtras).not.toHaveBeenCalled();
  });

  it("refuses while add-ons aren't on sale, or billing is off", async () => {
    expect(
      message(await setExtraCount(deps(PRO, PRO, { sellsExtras: false }), "domains", "2")),
    ).toBe(EXTRA_ERRORS.off);
    expect(message(await setExtraCount(deps(PRO, PRO, { provider: null }), "domains", "2"))).toBe(
      BILLING_ERRORS.off,
    );
  });

  it("refuses on Starter, with no subscription, or a plan set to end", async () => {
    const starter: SubscriptionDetails = {
      ...PRO,
      planKey: "starter",
      current: { plan: "starter", interval: "monthly" },
    };
    expect(message(await setExtraCount(deps(starter), "domains", "2"))).toBe(EXTRA_ERRORS.notSold);
    expect(message(await setExtraCount(deps(null), "domains", "2"))).toBe(
      BILLING_ERRORS.notSubscribed,
    );
    expect(
      message(await setExtraCount(deps({ ...PRO, cancelAtPeriodEnd: true }), "domains", "0")),
    ).toBe(EXTRA_ERRORS.ending);
  });

  it("refuses while an upgrade's payment is processing", async () => {
    const waiting: SubscriptionDetails = {
      ...PRO,
      entitlement: {
        ...PRO.entitlement,
        pendingUpgrade: { plan: "pro", interval: "yearly", since: NOW },
      },
    };
    expect(message(await setExtraCount(deps(waiting), "domains", "2"))).toBe(
      BILLING_ERRORS.waiting,
    );
  });

  it("refuses more while a switch or a drop waits, and fewer while a switch waits", async () => {
    const switching: SubscriptionDetails = {
      ...PRO,
      scheduledChange: { plan: "pro", interval: "yearly", at: END, extraDomains: 1, extraSeats: 0 },
    };
    expect(message(await setExtraCount(deps(switching), "domains", "2"))).toBe(
      EXTRA_ERRORS.switching,
    );
    expect(message(await setExtraCount(deps(switching), "domains", "0"))).toBe(
      EXTRA_ERRORS.switching,
    );
    expect(message(await setExtraCount(deps(DROPPING), "domains", "4"))).toBe(
      EXTRA_ERRORS.dropping,
    );
  });

  it("refuses past one domain per project (15 extras on Pro) and asks Dodo nothing", async () => {
    const d = deps(PRO);
    expect(message(await setExtraCount(d, "domains", "16"))).toBe(EXTRA_ERRORS.full);
    expect(message(await previewExtras(deps(YEARLY), "domains", 16))).toBe(EXTRA_ERRORS.full);
    expect(d.provider?.setExtras).not.toHaveBeenCalled();
    const room = deps(PRO, { ...PRO, extraDomains: 15, extraSeats: 0 });
    expect((await setExtraCount(room, "domains", "15")).ok).toBe(true);
  });

  it("says so when Dodo refuses, and saves nothing", async () => {
    const d = deps(PRO, PRO, {
      provider: provider({
        setExtras: vi.fn(async () => ({ ok: false as const, error: "unavailable" as const })),
      }),
    });
    expect(message(await setExtraCount(d, "domains", "2"))).toBe(BILLING_ERRORS.unavailable);
    expect(d.sync).not.toHaveBeenCalled();
  });
});

describe("extra seats (Phase 6b slice 4)", () => {
  const SEATS = extraErrors("seats");
  /** Starter monthly with no extras. */
  const STARTER: SubscriptionDetails = {
    ...PRO,
    planKey: "starter",
    current: { plan: "starter", interval: "monthly" },
    extraDomains: 0,
  };

  it("monthly, more: Dodo's charge for the rest of the month now, then $10 a month", async () => {
    const d = deps(STARTER);
    expect(await previewExtras(d, "seats", 2)).toEqual({
      ok: true,
      kind: "now",
      more: 2,
      amount: "$19.18",
      price: "$10.00 a month",
      period: "month",
    });
    expect(d.provider?.previewExtras).toHaveBeenCalledWith("sub_1", "seats", 2);
    const set = deps(STARTER, { ...STARTER, extraSeats: 2 });
    expect(message(await setExtraCount(set, "seats", "2"))).toBe("You now have 2 extra seats.");
    expect(set.provider?.setExtras).toHaveBeenCalledWith("sub_1", "seats", 2, "now");
  });

  it("sells $100 a year on yearly, and at most 20", async () => {
    const yearly = {
      ...STARTER,
      current: { plan: "starter" as const, interval: "yearly" as const },
    };
    expect(await previewExtras(deps(yearly), "seats", 1)).toMatchObject({
      price: "$100.00 a year",
      period: "year",
    });
    const d = deps(STARTER);
    expect(message(await setExtraCount(d, "seats", "21"))).toBe(SEATS.full);
    expect(d.provider?.setExtras).not.toHaveBeenCalled();
    expect(
      message(await setExtraCount(deps(STARTER, null, { sellsExtras: false }), "seats", "1")),
    ).toBe(SEATS.off);
  });

  it("keeping seats leaves fewer domains set for the renewal; with only seats dropping, nothing waits", async () => {
    const both: SubscriptionDetails = {
      ...PRO,
      extraDomains: 3,
      extraSeats: 2,
      scheduledChange: {
        plan: "pro",
        interval: "monthly",
        at: END,
        extraDomains: 2,
        extraSeats: 1,
      },
    };
    const keepSeats = deps(both);
    expect(message(await setExtraCount(keepSeats, "seats", "2"))).toBe(
      "You keep your 2 extra seats.",
    );
    expect(keepSeats.provider?.setExtras).toHaveBeenCalledWith("sub_1", "seats", 2, "period_end");
    expect(keepSeats.provider?.cancelScheduledChange).not.toHaveBeenCalled();

    const seatsOnly: SubscriptionDetails = {
      ...both,
      scheduledChange: {
        plan: "pro",
        interval: "monthly",
        at: END,
        extraDomains: 3,
        extraSeats: 1,
      },
    };
    const keepAll = deps(seatsOnly);
    expect(message(await setExtraCount(keepAll, "seats", "2"))).toBe(
      "You keep your 2 extra seats.",
    );
    expect(keepAll.provider?.cancelScheduledChange).toHaveBeenCalledWith("sub_1");
    // Today's domains while only seats drop: nothing to keep.
    expect(message(await setExtraCount(deps(seatsOnly), "domains", "3"))).toBe(SEATS.same);
    // More seats wait until the drop is kept.
    expect(message(await setExtraCount(deps(seatsOnly), "seats", "3"))).toBe(SEATS.dropping);
  });
});
