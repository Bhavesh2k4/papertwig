import { describe, expect, it } from "vitest";
import {
  CheckoutChoice,
  changeKind,
  checkoutRefusal,
  hasLiveSubscription,
  isUpgrade,
  planOf,
  readInterval,
  readPaidPlan,
  readSubscriptionPlan,
  SUBSCRIPTION_STATUSES,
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

describe("planOf", () => {
  it("is Free without a subscription", () => {
    expect(planOf(null)).toBe("free");
  });

  it("is the subscription's plan while active", () => {
    expect(planOf({ planKey: "starter", status: "active" })).toBe("starter");
    expect(planOf({ planKey: "pro", status: "active" })).toBe("pro");
  });

  it("keeps the plan while a failed renewal is retried (past due)", () => {
    expect(planOf({ planKey: "pro", status: "past_due" })).toBe("pro");
  });

  it.each(SUBSCRIPTION_STATUSES.filter((s) => s !== "active" && s !== "past_due"))(
    "is Free when %s",
    (status) => {
      expect(planOf({ planKey: "pro", status })).toBe("free");
    },
  );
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
    },
    target: { plan: "pro" as const, interval: "monthly" as const },
  };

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
    for (const status of ["cancelled", "expired", "failed", "paused", "pending"] as const) {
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
