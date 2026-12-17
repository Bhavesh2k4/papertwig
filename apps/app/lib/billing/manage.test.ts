import { BILLING_ERRORS, type BillingProvider } from "@papertwig/core/billing";
import type { SubscriptionDetails } from "@papertwig/db/billing";
import { describe, expect, it, vi } from "vitest";
import {
  keepCurrentPlan,
  keepPlan,
  type ManageDeps,
  money,
  previewSwitch,
  switchPlan,
} from "./manage.ts";

const END = new Date("2027-01-16T00:00:00Z");
const NOW = new Date("2026-12-20T00:00:00Z");

const SUB: SubscriptionDetails = {
  providerSubscriptionId: "sub_1",
  status: "active",
  planKey: "starter",
  current: { plan: "starter", interval: "monthly" },
  currentPeriodEnd: END,
  cancelAtPeriodEnd: false,
  scheduledChange: null,
  extraDomains: 0,
  extraSeats: 0,
  entitlement: {
    planKey: "starter",
    status: "active",
    statusSince: new Date("2026-12-16T00:00:00Z"),
    paymentFailedAt: null,
    pendingUpgrade: null,
  },
  upgradeFailed: null,
};

/** Starter, with an upgrade to Pro monthly given while its payment processes. */
const WAITING: SubscriptionDetails = {
  ...SUB,
  entitlement: {
    ...SUB.entitlement,
    pendingUpgrade: { plan: "pro", interval: "monthly", since: NOW },
  },
};

function provider(overrides: Partial<BillingProvider> = {}): BillingProvider {
  return {
    name: "dodo",
    createCustomer: vi.fn(),
    createCheckout: vi.fn(),
    createPortal: vi.fn(),
    verifyWebhook: vi.fn(() => null),
    getSubscription: vi.fn(),
    subscriptionOfPayment: vi.fn(),
    previewChange: vi.fn(async () => ({ ok: true as const, amount: 1000, currency: "USD" })),
    changePlan: vi.fn(async () => ({ ok: true as const, paymentId: null })),
    setExtras: vi.fn(async () => ({ ok: true as const, paymentId: null })),
    previewExtras: vi.fn(async () => ({ ok: true as const, amount: 0, currency: "USD" })),
    cancelScheduledChange: vi.fn(async () => ({ ok: true as const })),
    resume: vi.fn(async () => ({ ok: true as const })),
    paymentOutcome: vi.fn(async () => ({ ok: true as const, outcome: "processing" as const })),
    subscriptionsOf: vi.fn(),
    webhookEndpoint: vi.fn(),
    ...overrides,
  };
}

/** The stored subscription before and, once synced, after the change. */
function deps(
  before: SubscriptionDetails | null,
  after: SubscriptionDetails | null = before,
  overrides: Partial<ManageDeps> = {},
): ManageDeps {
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
    ...overrides,
  };
}

describe("previewSwitch", () => {
  it("shows what switching up charges now, and changes nothing", async () => {
    const d = deps(SUB);
    expect(await previewSwitch(d, { plan: "pro", interval: "monthly" })).toEqual({
      ok: true,
      kind: "now",
      amount: "$10.00",
    });
    const p = d.provider as BillingProvider;
    expect(p.previewChange).toHaveBeenCalledWith("sub_1", { plan: "pro", interval: "monthly" });
    expect(p.changePlan).not.toHaveBeenCalled();
  });

  it("shows the date a switch down waits for, without asking the provider", async () => {
    const d = deps({ ...SUB, planKey: "pro", current: { plan: "pro", interval: "monthly" } });
    expect(await previewSwitch(d, { plan: "starter", interval: "monthly" })).toEqual({
      ok: true,
      kind: "period_end",
      at: END,
    });
    expect((d.provider as BillingProvider).previewChange).not.toHaveBeenCalled();
  });

  it("says nothing was charged when the provider can't price it", async () => {
    const d = deps(SUB, SUB, {
      provider: provider({
        previewChange: vi.fn(async () => ({ ok: false as const, error: "unavailable" as const })),
      }),
    });
    expect(await previewSwitch(d, { plan: "pro", interval: "yearly" })).toEqual({
      ok: false,
      message: BILLING_ERRORS.unavailable,
    });
  });
});

describe("switchPlan", () => {
  it("switches up now and says so once the provider confirms", async () => {
    const after = {
      ...SUB,
      planKey: "pro" as const,
      current: { plan: "pro" as const, interval: "yearly" as const },
    };
    const d = deps(SUB, after);
    const result = await switchPlan(d, { plan: "pro", interval: "yearly" });
    expect(result).toEqual({ ok: true, message: "You’re now on Pro, billed yearly." });
    const p = d.provider as BillingProvider;
    expect(p.changePlan).toHaveBeenCalledWith("sub_1", { plan: "pro", interval: "yearly" }, "now");
    expect(d.sync).toHaveBeenCalledWith(p, "sub_1", undefined);
  });

  it("says the plan changes once paid when the switch isn't saved yet", async () => {
    const result = await switchPlan(deps(SUB), { plan: "starter", interval: "yearly" });
    expect(result).toEqual({
      ok: true,
      message:
        "Your plan changes to Starter, billed yearly as soon as Dodo Payments confirms the payment.",
    });
  });

  it("schedules a switch down for the period's end", async () => {
    const pro = {
      ...SUB,
      planKey: "pro" as const,
      current: { plan: "pro" as const, interval: "yearly" as const },
    };
    const after = {
      ...pro,
      scheduledChange: {
        plan: "starter" as const,
        interval: "yearly" as const,
        at: END,
        extraDomains: 0,
        extraSeats: 0,
      },
    };
    const d = deps(pro, after);
    const result = await switchPlan(d, { plan: "starter", interval: "yearly" });
    expect(result).toEqual({
      ok: true,
      message: "Your plan moves to Starter, billed yearly on 16 January 2027.",
    });
    expect((d.provider as BillingProvider).changePlan).toHaveBeenCalledWith(
      "sub_1",
      { plan: "starter", interval: "yearly" },
      "period_end",
    );
  });

  it("ignores anything sent but a plan and an interval", async () => {
    const d = deps(SUB);
    await switchPlan(d, {
      plan: "pro",
      interval: "monthly",
      subscriptionId: "sub_someone_else",
      productId: "pdt_free",
    });
    expect((d.provider as BillingProvider).changePlan).toHaveBeenCalledWith(
      "sub_1",
      { plan: "pro", interval: "monthly" },
      "now",
    );
  });

  it("refuses before calling the provider: not the owner, no subscription, card failed, ending", async () => {
    const cases: [ManageDeps, string][] = [
      [deps(SUB, SUB, { workspace: { role: "member" } }), BILLING_ERRORS.not_allowed],
      [deps(SUB, SUB, { provider: null }), BILLING_ERRORS.off],
      [deps(null), BILLING_ERRORS.notSubscribed],
      [deps({ ...SUB, status: "past_due" }), BILLING_ERRORS.paymentDue],
      [deps({ ...SUB, cancelAtPeriodEnd: true }), BILLING_ERRORS.ending],
      [deps(SUB), BILLING_ERRORS.same],
    ];
    for (const [d, message] of cases) {
      const target =
        message === BILLING_ERRORS.same
          ? { plan: "starter", interval: "monthly" }
          : { plan: "pro", interval: "monthly" };
      expect(await switchPlan(d, target)).toEqual({ ok: false, message });
      if (d.provider) expect(d.provider.changePlan).not.toHaveBeenCalled();
    }
  });

  it("reads a subscription saved without its interval again before switching", async () => {
    const d = deps({ ...SUB, current: null }, SUB);
    await switchPlan(d, { plan: "pro", interval: "monthly" });
    expect(d.sync).toHaveBeenCalledTimes(2);
    expect((d.provider as BillingProvider).changePlan).toHaveBeenCalledWith(
      "sub_1",
      { plan: "pro", interval: "monthly" },
      "now",
    );
  });

  it("refuses a plan that isn't sold", async () => {
    const d = deps(SUB);
    expect(await switchPlan(d, { plan: "free", interval: "monthly" })).toEqual({
      ok: false,
      message: BILLING_ERRORS.same,
    });
  });

  it("says nothing changed when the provider refuses", async () => {
    const d = deps(SUB, SUB, {
      provider: provider({
        changePlan: vi.fn(async () => ({ ok: false as const, error: "unavailable" as const })),
      }),
    });
    expect(await switchPlan(d, { plan: "pro", interval: "monthly" })).toEqual({
      ok: false,
      message: BILLING_ERRORS.unavailable,
    });
    expect(d.sync).not.toHaveBeenCalled();
  });
});

describe("switching up while its payment processes (owner, 2026-12-16)", () => {
  const toPro = { plan: "pro", interval: "monthly" } as const;
  const paid = (paymentId: string | null) =>
    provider({ changePlan: vi.fn(async () => ({ ok: true as const, paymentId })) });

  it("records the upgrade with its payment, so the new plan is given at once", async () => {
    const d = deps(SUB, WAITING, { provider: paid("pay_up") });
    const result = await switchPlan(d, toPro);
    expect(d.sync).toHaveBeenCalledWith(d.provider, "sub_1", {
      ...toPro,
      paymentId: "pay_up",
      since: NOW,
    });
    expect(result).toEqual({
      ok: true,
      message:
        "You have Pro, billed monthly now. Your payment is processing; Indian cards and UPI can take up to 2 days. If it doesn’t go through, you’ll be back on Starter, billed monthly.",
    });
  });

  it("says the switch failed when the payment was refused at once", async () => {
    const after = { ...SUB, upgradeFailed: { plan: "pro" as const, at: NOW } };
    const result = await switchPlan(deps(SUB, after, { provider: paid("pay_up") }), toPro);
    expect(result).toEqual({
      ok: true,
      message:
        "Your payment didn’t go through, so you’re still on Starter, billed monthly. Nothing was charged.",
    });
  });

  it("records nothing for a switch down, or one with no payment to wait for", async () => {
    const pro = { ...SUB, planKey: "pro" as const, current: toPro };
    const down = deps(pro, pro, { provider: paid("pay_x") });
    await switchPlan(down, { plan: "starter", interval: "monthly" });
    expect(down.sync).toHaveBeenCalledWith(down.provider, "sub_1", undefined);
    const free = deps(SUB, SUB, { provider: paid(null) });
    await switchPlan(free, toPro);
    expect(free.sync).toHaveBeenCalledWith(free.provider, "sub_1", undefined);
  });

  it("refuses another switch while one waits, without asking the provider", async () => {
    const d = deps(WAITING);
    for (const run of [switchPlan, previewSwitch]) {
      expect(await run(d, { plan: "pro", interval: "yearly" })).toEqual({
        ok: false,
        message: BILLING_ERRORS.waiting,
      });
    }
    expect((d.provider as BillingProvider).changePlan).not.toHaveBeenCalled();
    expect((d.provider as BillingProvider).previewChange).not.toHaveBeenCalled();
  });

  it("lets a switch through once the upgrade's four days are up", async () => {
    const d = deps(WAITING, WAITING, { now: () => new Date("2026-12-24T00:00:01Z") });
    expect(await previewSwitch(d, { plan: "pro", interval: "yearly" })).toMatchObject({ ok: true });
  });

  it("says a change is waiting when the provider answers busy", async () => {
    const busy = vi.fn(async () => ({ ok: false as const, error: "busy" as const }));
    const d = deps(SUB, SUB, { provider: provider({ changePlan: busy, previewChange: busy }) });
    expect(await switchPlan(d, toPro)).toEqual({ ok: false, message: BILLING_ERRORS.waiting });
    expect(await previewSwitch(d, toPro)).toEqual({ ok: false, message: BILLING_ERRORS.waiting });
  });
});

describe("keepPlan", () => {
  it("undoes a cancel set for the period's end", async () => {
    const d = deps({ ...SUB, cancelAtPeriodEnd: true });
    expect(await keepPlan(d)).toEqual({
      ok: true,
      message: "You’re keeping Starter. It renews as usual.",
    });
    expect((d.provider as BillingProvider).resume).toHaveBeenCalledWith("sub_1");
    expect(d.sync).toHaveBeenCalled();
  });

  it("refuses when nothing is set to end, or for anyone but the owner", async () => {
    expect(await keepPlan(deps(SUB))).toEqual({ ok: false, message: BILLING_ERRORS.notEnding });
    expect(
      await keepPlan(
        deps({ ...SUB, cancelAtPeriodEnd: true }, null, { workspace: { role: "member" } }),
      ),
    ).toEqual({ ok: false, message: BILLING_ERRORS.not_allowed });
  });
});

describe("keepCurrentPlan", () => {
  it("drops a switch waiting for the period's end", async () => {
    const d = deps({
      ...SUB,
      scheduledChange: {
        plan: "starter",
        interval: "yearly",
        at: END,
        extraDomains: 0,
        extraSeats: 0,
      },
    });
    expect(await keepCurrentPlan(d)).toEqual({ ok: true, message: "You’re staying on Starter." });
    expect((d.provider as BillingProvider).cancelScheduledChange).toHaveBeenCalledWith("sub_1");
  });

  it("drops fewer extra domains waiting for the renewal", async () => {
    const pro: SubscriptionDetails = {
      ...SUB,
      planKey: "pro",
      current: { plan: "pro", interval: "monthly" },
      extraDomains: 2,
      extraSeats: 0,
      scheduledChange: {
        plan: "pro",
        interval: "monthly",
        at: END,
        extraDomains: 1,
        extraSeats: 0,
      },
    };
    expect(await keepCurrentPlan(deps(pro))).toEqual({
      ok: true,
      message: "You keep your 2 extra domains.",
    });
  });

  it("refuses when no switch is waiting", async () => {
    expect(await keepCurrentPlan(deps(SUB))).toEqual({
      ok: false,
      message: BILLING_ERRORS.noSwitch,
    });
  });
});

describe("money", () => {
  it("formats the smallest unit of a currency", () => {
    expect(money(1234, "USD")).toBe("$12.34");
    expect(money(101578, "INR")).toBe("₹1,015.78");
  });
});
