import { describe, expect, it } from "vitest";
import {
  activeUpgrade,
  CheckoutChoice,
  changeKind,
  checkoutRefusal,
  type Entitlement,
  endpointProblem,
  graceEnd,
  hasLiveSubscription,
  isUpgrade,
  NEEDED_BILLING_EVENTS,
  planOf,
  readInterval,
  readPaidPlan,
  readSubscriptionPlan,
  settleUpgrade,
  switchRefusal,
} from "./billing.ts";

describe("CheckoutChoice", () => {
  it.each([
    { plan: "starter", interval: "monthly" },
    { plan: "starter", interval: "yearly" },
    { plan: "pro", interval: "monthly" },
    { plan: "pro", interval: "yearly" },
  ])("accepts %j", (value) => {
    expect(CheckoutChoice.safeParse(value).success).toBe(true);
  });

  it.each([
    {},
    { plan: "free", interval: "yearly" },
    { plan: "enterprise", interval: "yearly" },
    { plan: "pro", interval: "weekly" },
    { plan: "Pro", interval: "yearly" },
    { plan: "pro" },
    { interval: "yearly" },
    { plan: ["pro"], interval: "yearly" },
    { plan: "pdt_123", interval: "yearly" },
  ])("refuses %j", (value) => {
    expect(CheckoutChoice.safeParse(value).success).toBe(false);
  });

  it("drops anything else sent with it, such as a product or workspace id", () => {
    const parsed = CheckoutChoice.parse({
      plan: "pro",
      interval: "yearly",
      productId: "pdt_cheap",
      workspaceId: "someone-else",
    });
    expect(parsed).toEqual({ plan: "pro", interval: "yearly" });
  });
});

const NOW = new Date("2027-01-20T12:00:00Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);

/** An active Starter subscription, its status unchanged for a month. */
function sub(over: Partial<Entitlement> = {}): Entitlement {
  return {
    planKey: "starter",
    status: "active",
    statusSince: daysAgo(30),
    paymentFailedAt: null,
    pendingUpgrade: null,
    ...over,
  };
}

describe("planOf", () => {
  it("is Free without a subscription", () => {
    expect(planOf(null, NOW)).toBe("free");
  });

  it("is the subscription's plan while active", () => {
    expect(planOf(sub(), NOW)).toBe("starter");
    expect(planOf(sub({ planKey: "pro" }), NOW)).toBe("pro");
  });

  describe("an upgrade waiting for its payment", () => {
    const toPro = { plan: "pro" as const, interval: "monthly" as const };

    it("gives the new plan at once, for four days", () => {
      expect(planOf(sub({ pendingUpgrade: { ...toPro, since: daysAgo(0) } }), NOW)).toBe("pro");
      expect(planOf(sub({ pendingUpgrade: { ...toPro, since: daysAgo(3.9) } }), NOW)).toBe("pro");
      expect(planOf(sub({ pendingUpgrade: { ...toPro, since: daysAgo(4) } }), NOW)).toBe("starter");
    });

    it("monthly to yearly on the same plan keeps the plan", () => {
      const yearly = { plan: "starter" as const, interval: "yearly" as const, since: daysAgo(0) };
      expect(planOf(sub({ pendingUpgrade: yearly }), NOW)).toBe("starter");
    });

    it("never lowers the plan, and gives nothing once the subscription is not active", () => {
      const down = { plan: "starter" as const, interval: "monthly" as const, since: daysAgo(0) };
      expect(planOf(sub({ planKey: "pro", pendingUpgrade: down }), NOW)).toBe("pro");
      const pending = { ...toPro, since: daysAgo(0) };
      expect(planOf(sub({ status: "cancelled", pendingUpgrade: pending }), NOW)).toBe("free");
    });
  });

  it("a first checkout still processing gives its plan for three days", () => {
    expect(planOf(sub({ status: "pending", statusSince: daysAgo(0) }), NOW)).toBe("starter");
    expect(planOf(sub({ status: "pending", statusSince: daysAgo(2.9) }), NOW)).toBe("starter");
    expect(planOf(sub({ status: "pending", statusSince: daysAgo(3) }), NOW)).toBe("free");
  });

  it.each(["past_due", "on_hold", "cancelled", "expired", "failed", "paused"] as const)(
    "after a failed payment, %s keeps the plan for seven days from the first failure",
    (status) => {
      expect(planOf(sub({ status, paymentFailedAt: daysAgo(0) }), NOW)).toBe("starter");
      expect(planOf(sub({ status, paymentFailedAt: daysAgo(6.9) }), NOW)).toBe("starter");
      expect(planOf(sub({ status, paymentFailedAt: daysAgo(7) }), NOW)).toBe("free");
    },
  );

  it.each(["cancelled", "expired", "failed", "paused", "on_hold", "past_due"] as const)(
    "without a failed payment, %s is Free: a cancel the person chose gets no grace",
    (status) => {
      expect(planOf(sub({ status }), NOW)).toBe("free");
    },
  );
});

describe("activeUpgrade and graceEnd", () => {
  it("an upgrade counts only while active and within four days", () => {
    const up = { plan: "pro" as const, interval: "yearly" as const, since: daysAgo(1) };
    expect(activeUpgrade(sub({ pendingUpgrade: up }), NOW)).toEqual(up);
    expect(activeUpgrade(sub({ pendingUpgrade: { ...up, since: daysAgo(5) } }), NOW)).toBeNull();
    expect(activeUpgrade(sub({ status: "past_due", pendingUpgrade: up }), NOW)).toBeNull();
  });

  it("the grace ends seven days after the first failed payment", () => {
    expect(graceEnd(sub())).toBeNull();
    expect(graceEnd(sub({ paymentFailedAt: new Date("2027-01-22T10:00:00Z") }))).toEqual(
      new Date("2027-01-29T10:00:00Z"),
    );
  });
});

describe("settleUpgrade", () => {
  const pending = { plan: "pro" as const, interval: "monthly" as const };
  const starter = {
    status: "active" as const,
    planKey: "starter" as const,
    interval: "monthly" as const,
  };
  const never = async (): Promise<"processing"> => {
    throw new Error("payment read when it need not be");
  };

  it("done once the processor has the new plan: the plan stays", async () => {
    const pro = { ...starter, planKey: "pro" as const };
    expect(await settleUpgrade(pending, pro, never)).toBe("clear");
  });

  it("back to the old plan when the payment failed", async () => {
    expect(await settleUpgrade(pending, starter, async () => "failed")).toBe("failed");
  });

  it("keeps waiting while the payment processes, or is paid but not yet applied", async () => {
    expect(await settleUpgrade(pending, starter, async () => "processing")).toBe("keep");
    expect(await settleUpgrade(pending, starter, async () => "succeeded")).toBe("keep");
  });

  it("drops the upgrade once the subscription is not active", async () => {
    expect(await settleUpgrade(pending, { ...starter, status: "cancelled" }, never)).toBe("clear");
  });
});

describe("hasLiveSubscription", () => {
  it.each([
    ["pending", true],
    ["active", true],
    ["past_due", true],
    ["on_hold", true],
    ["paused", true],
    ["cancelled", false],
    ["failed", false],
    ["expired", false],
  ] as const)("%s: %s", (status, live) => {
    expect(hasLiveSubscription(status)).toBe(live);
  });

  it("is false with no subscription", () => {
    expect(hasLiveSubscription(null)).toBe(false);
  });
});

describe("isUpgrade", () => {
  it.each([
    ["free", "starter", true],
    ["free", "pro", true],
    ["starter", "pro", true],
    ["free", "free", false],
    ["starter", "starter", false],
    ["starter", "free", false],
    ["pro", "pro", false],
    ["pro", "starter", false],
    ["pro", "free", false],
  ] as const)("%s to %s: %s", (from, to, upgrade) => {
    expect(isUpgrade(from, to)).toBe(upgrade);
  });
});

describe("checkoutRefusal", () => {
  const ok = {
    canManage: true,
    billingOn: true,
    plan: "free",
    subscriptionStatus: null,
    target: "starter",
  } as const;

  it("lets the owner of a Free workspace buy either paid plan", () => {
    expect(checkoutRefusal(ok)).toBeNull();
    expect(checkoutRefusal({ ...ok, target: "pro" })).toBeNull();
  });

  it("refuses anyone but the owner first", () => {
    expect(checkoutRefusal({ ...ok, canManage: false, billingOn: false })).toBe("not_allowed");
  });

  it("refuses while billing is off", () => {
    expect(checkoutRefusal({ ...ok, billingOn: false })).toBe("off");
  });

  it("refuses the current plan and lower ones", () => {
    expect(checkoutRefusal({ ...ok, plan: "starter" })).toBe("not_upgrade");
    expect(checkoutRefusal({ ...ok, plan: "pro", target: "starter" })).toBe("not_upgrade");
  });

  it("refuses a second checkout while a subscription can still charge", () => {
    for (const status of ["pending", "past_due", "on_hold", "paused"] as const) {
      expect(checkoutRefusal({ ...ok, subscriptionStatus: status })).toBe("subscribed");
    }
    expect(
      checkoutRefusal({ ...ok, plan: "starter", subscriptionStatus: "active", target: "pro" }),
    ).toBe("subscribed");
  });

  it("lets a person whose subscription ended buy again", () => {
    for (const status of ["cancelled", "failed", "expired"] as const) {
      expect(checkoutRefusal({ ...ok, subscriptionStatus: status })).toBeNull();
    }
  });
});

describe("readSubscriptionPlan", () => {
  it("reads a stored plan and status", () => {
    expect(readSubscriptionPlan("pro", "active")).toEqual({ planKey: "pro", status: "active" });
  });

  it.each([
    ["free", "active"],
    ["enterprise", "active"],
    ["pro", "trialing"],
    ["", ""],
  ])("reads %j with %j as no subscription", (plan, status) => {
    expect(readSubscriptionPlan(plan, status)).toBeNull();
  });
});

describe("changeKind", () => {
  const at = (plan: "starter" | "pro", interval: "monthly" | "yearly") => ({ plan, interval });

  it("is the same for the same plan and interval", () => {
    expect(changeKind(at("starter", "monthly"), at("starter", "monthly"))).toBe("same");
  });

  it("switches now up a plan, whatever the interval", () => {
    expect(changeKind(at("starter", "monthly"), at("pro", "monthly"))).toBe("now");
    expect(changeKind(at("starter", "yearly"), at("pro", "monthly"))).toBe("now");
    expect(changeKind(at("starter", "monthly"), at("pro", "yearly"))).toBe("now");
  });

  it("switches now from monthly to yearly on the same plan", () => {
    expect(changeKind(at("starter", "monthly"), at("starter", "yearly"))).toBe("now");
    expect(changeKind(at("pro", "monthly"), at("pro", "yearly"))).toBe("now");
  });

  it("waits for the period's end down a plan or from yearly to monthly", () => {
    expect(changeKind(at("pro", "monthly"), at("starter", "monthly"))).toBe("period_end");
    expect(changeKind(at("pro", "monthly"), at("starter", "yearly"))).toBe("period_end");
    expect(changeKind(at("starter", "yearly"), at("starter", "monthly"))).toBe("period_end");
  });
});

describe("switchRefusal", () => {
  const ok = {
    canManage: true,
    billingOn: true,
    subscription: {
      status: "active" as const,
      cancelAtPeriodEnd: false,
      current: { plan: "starter" as const, interval: "monthly" as const },
      upgradeWaiting: false,
    },
    target: { plan: "pro" as const, interval: "monthly" as const },
  };

  it("refuses while a payment is waiting: a first checkout or an upgrade", () => {
    expect(
      switchRefusal({ ...ok, subscription: { ...ok.subscription, upgradeWaiting: true } }),
    ).toBe("waiting");
    expect(switchRefusal({ ...ok, subscription: { ...ok.subscription, status: "pending" } })).toBe(
      "waiting",
    );
  });

  it("lets the owner switch an active subscription", () => {
    expect(switchRefusal(ok)).toBeNull();
  });

  it("refuses anyone but the owner, and while billing is off", () => {
    expect(switchRefusal({ ...ok, canManage: false })).toBe("not_allowed");
    expect(switchRefusal({ ...ok, billingOn: false })).toBe("off");
  });

  it("refuses without a subscription, or one of a product not ours", () => {
    expect(switchRefusal({ ...ok, subscription: null })).toBe("notSubscribed");
    expect(switchRefusal({ ...ok, subscription: { ...ok.subscription, current: null } })).toBe(
      "notSubscribed",
    );
  });

  it("asks for a new card first when a payment failed", () => {
    for (const status of ["past_due", "on_hold"] as const) {
      expect(switchRefusal({ ...ok, subscription: { ...ok.subscription, status } })).toBe(
        "paymentDue",
      );
    }
  });

  it("refuses an ended or paused subscription", () => {
    for (const status of ["cancelled", "expired", "failed", "paused"] as const) {
      expect(switchRefusal({ ...ok, subscription: { ...ok.subscription, status } })).toBe(
        "notSubscribed",
      );
    }
  });

  it("asks to keep a plan set to end before switching it", () => {
    expect(
      switchRefusal({ ...ok, subscription: { ...ok.subscription, cancelAtPeriodEnd: true } }),
    ).toBe("ending");
  });

  it("refuses the plan and interval already held", () => {
    expect(switchRefusal({ ...ok, target: { plan: "starter", interval: "monthly" } })).toBe("same");
  });
});

describe("readPaidPlan and readInterval", () => {
  it("read our own values and nothing else", () => {
    expect(readPaidPlan("pro")).toBe("pro");
    expect(readPaidPlan("free")).toBeNull();
    expect(readPaidPlan(null)).toBeNull();
    expect(readInterval("yearly")).toBe("yearly");
    expect(readInterval("weekly")).toBeNull();
    expect(readInterval(null)).toBeNull();
  });
});

describe("endpointProblem", () => {
  it("is missing without an endpoint", () => {
    expect(endpointProblem(null)).toEqual({ kind: "missing" });
  });

  it("is disabled when the processor stopped sending", () => {
    expect(endpointProblem({ disabled: true, eventTypes: null })).toEqual({ kind: "disabled" });
  });

  it("is fine with no filter (every event) or every needed event", () => {
    expect(endpointProblem({ disabled: false, eventTypes: null })).toBeNull();
    expect(endpointProblem({ disabled: false, eventTypes: [] })).toBeNull();
    expect(
      endpointProblem({ disabled: false, eventTypes: [...NEEDED_BILLING_EVENTS, "invoice.paid"] }),
    ).toBeNull();
  });

  it("names the needed events a filter leaves out", () => {
    const sent = NEEDED_BILLING_EVENTS.filter((t) => !t.startsWith("payment."));
    expect(endpointProblem({ disabled: false, eventTypes: sent })).toEqual({
      kind: "events",
      missing: ["payment.succeeded", "payment.failed", "payment.cancelled"],
    });
  });
});
