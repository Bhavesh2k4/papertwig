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

const SUB: SubscriptionDetails = {
  providerSubscriptionId: "sub_1",
  status: "active",
  planKey: "starter",
  current: { plan: "starter", interval: "monthly" },
  currentPeriodEnd: END,
  cancelAtPeriodEnd: false,
  scheduledChange: null,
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
    changePlan: vi.fn(async () => ({ ok: true as const })),
    cancelScheduledChange: vi.fn(async () => ({ ok: true as const })),
    resume: vi.fn(async () => ({ ok: true as const })),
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
    expect(d.sync).toHaveBeenCalledWith(p, "sub_1");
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
      scheduledChange: { plan: "starter" as const, interval: "yearly" as const, at: END },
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
    const d = deps({ ...SUB, scheduledChange: { plan: "starter", interval: "yearly", at: END } });
    expect(await keepCurrentPlan(d)).toEqual({ ok: true, message: "You’re staying on Starter." });
    expect((d.provider as BillingProvider).cancelScheduledChange).toHaveBeenCalledWith("sub_1");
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
