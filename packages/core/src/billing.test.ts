import { describe, expect, it } from "vitest";
import {
  CheckoutChoice,
  checkoutRefusal,
  hasLiveSubscription,
  isUpgrade,
  planOf,
  readSubscriptionPlan,
  SUBSCRIPTION_STATUSES,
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
