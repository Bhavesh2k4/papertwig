import { describe, expect, it } from "vitest";
import { type Action, can, canCreateWorkspace, isLocked } from "./entitlements.ts";
import {
  currentPeriod,
  type Limits,
  locksExtra,
  MAX_WORKSPACES,
  nextPlan,
  PAID_FEATURES,
  PERIOD_PATTERN,
  PLANS,
  type PlanKey,
  USAGE_METRICS,
} from "./plans.ts";

const MB = 1024 * 1024;
const GB = 1024 * MB;
const plans = Object.keys(PLANS) as PlanKey[];
const actions: [Action, keyof Limits][] = [
  ["project.create", "projects"],
  ["response.accept", "responses"],
  ["view.count", "views"],
  ["testimonial.create", "testimonials"],
  ["domain.add", "customDomains"],
  ["webhook.create", "webhooks"],
];

describe("plans", () => {
  it("offer the next one up as the upgrade, and none past the largest", () => {
    expect(plans.map((k) => nextPlan(k)?.name ?? null)).toEqual(["Starter", "Pro", null]);
    // So past its month's responses only the largest shows the extra ones.
    expect(plans.map((k) => locksExtra(k))).toEqual([true, true, false]);
  });

  // The owner's numbers (PRODUCT.md, 2026-12-24; MB = 2^20 bytes). A change here should be deliberate.
  it("match PRODUCT.md", () => {
    const table = Object.fromEntries(plans.map((k) => [k, PLANS[k].limits]));
    expect(table).toEqual({
      free: {
        invites: 0,
        projects: 1,
        responses: 1_000,
        extraResponses: 5_000,
        views: 50_000,
        testimonials: 15,
        customDomains: 0,
        webhooks: 1,
        storageBytes: 1 * GB,
        fileBytes: 10 * MB,
        submissionFileBytes: 25 * MB,
        mcpCallsPerMinute: 0,
        mcpCallsPerDay: 0,
      },
      starter: {
        invites: 3,
        projects: 3,
        responses: 10_000,
        extraResponses: 25_000,
        views: 250_000,
        testimonials: 1_000,
        customDomains: 1,
        webhooks: 3,
        storageBytes: 10 * GB,
        fileBytes: 25 * MB,
        submissionFileBytes: 100 * MB,
        // Phase 8b's starting points (phase file), to measure during the phase.
        mcpCallsPerMinute: 30,
        mcpCallsPerDay: 1_000,
      },
      pro: {
        invites: 10,
        projects: 20,
        responses: 25_000,
        extraResponses: 50_000,
        views: 1_000_000,
        testimonials: 10_000,
        customDomains: 5,
        webhooks: 5,
        storageBytes: 100 * GB,
        fileBytes: 25 * MB,
        submissionFileBytes: 100 * MB,
        mcpCallsPerMinute: 60,
        mcpCallsPerDay: 5_000,
      },
    });
    expect(plans.map((k) => PLANS[k].price)).toEqual([
      { monthly: 0, yearly: 0 },
      { monthly: 1_200, yearly: 12_000 },
      { monthly: 2_900, yearly: 29_000 },
    ]);
    expect(plans.map((k) => PLANS[k].badgeRemovable)).toEqual([false, true, true]);
    const extra = { monthly: 300, yearly: 2_500 };
    expect(plans.map((k) => PLANS[k].extraDomainPrice)).toEqual([null, null, extra]);
    expect(plans.map((k) => PLANS[k].extraSeatPrice)).toEqual([null, extra, extra]);
  });

  it("Free has none of the paid features, Starter and Pro all of them", () => {
    // Form passwords and QR designs are on every plan, so they are not in this list (owner,
    // 2026-12-23); an email on every response is paid again (owner, 2026-12-24),
    // and so is a form's logo (owner, 2026-12-25).
    expect(PAID_FEATURES).toEqual([
      "logo",
      "redirect",
      "previewImage",
      "favicon",
      "savedAnswers",
      "responseAlert",
      "thankYouEmail",
      "verifyEmail",
      "verifiedPurchase",
      "testimonialInvites",
      "ownLoader",
      "shippedEmails",
      "feedbackDigest",
      "banners",
      "mcp",
    ]);
    expect(plans.map((k) => PLANS[k].features)).toEqual([[], PAID_FEATURES, PAID_FEATURES]);
  });

  it("each plan's key matches its entry", () => {
    for (const k of plans) expect(PLANS[k].key).toBe(k);
  });

  it("monthly metrics are limits", () => {
    for (const m of USAGE_METRICS) expect(PLANS.free.limits).toHaveProperty(m);
  });
});

describe("can", () => {
  for (const plan of plans) {
    for (const [action, key] of actions) {
      const limit = PLANS[plan].limits[key];
      it(`${plan} ${action}: allowed below ${limit}, refused at and above it`, () => {
        if (limit > 0) expect(can(plan, action, limit - 1)).toEqual({ ok: true });
        expect(can(plan, action, limit)).toEqual({
          ok: false,
          reason: "limit_reached",
          limit,
          used: limit,
        });
        expect(can(plan, action, limit + 1)).toEqual({
          ok: false,
          reason: "limit_reached",
          limit,
          used: limit + 1,
        });
      });
    }
  }

  it("a limit of 0 refuses the first one", () => {
    expect(can("free", "domain.add", 0)).toMatchObject({ ok: false, limit: 0 });
  });

  it("refuses a count that is not a count", () => {
    for (const used of [-1, 0.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => can("pro", "project.create", used)).toThrow(RangeError);
    }
  });
});

describe("canCreateWorkspace", () => {
  it("allows 20 for one account, whatever the plan", () => {
    expect(MAX_WORKSPACES).toBe(20);
    expect(canCreateWorkspace(0)).toEqual({ ok: true });
    expect(canCreateWorkspace(19)).toEqual({ ok: true });
    for (const used of [20, 25]) {
      expect(canCreateWorkspace(used)).toEqual({
        ok: false,
        reason: "limit_reached",
        limit: 20,
        used,
      });
    }
  });
});

describe("currentPeriod", () => {
  it("is the UTC calendar month", () => {
    expect(currentPeriod(new Date("2026-12-07T10:00:00Z"))).toBe("2026-12");
    expect(currentPeriod(new Date("2026-01-01T00:00:00Z"))).toBe("2026-01");
  });

  it("changes at midnight UTC, not local time", () => {
    expect(currentPeriod(new Date("2026-12-31T23:59:59.999Z"))).toBe("2026-12");
    expect(currentPeriod(new Date("2027-01-01T00:00:00Z"))).toBe("2027-01");
    // 05:30 on 1 January in India is still December in UTC.
    expect(currentPeriod(new Date("2027-01-01T05:29:59+05:30"))).toBe("2026-12");
  });

  it("matches the pattern the database checks", () => {
    for (const p of ["2026-01", "2026-09", "2026-12"]) expect(p).toMatch(PERIOD_PATTERN);
    for (const p of ["2026-00", "2026-13", "2026-1", "26-01"])
      expect(p).not.toMatch(PERIOD_PATTERN);
  });
});

describe("isLocked", () => {
  it("keeps the oldest items up to the limit live and locks the newer ones", () => {
    // Free allows 1 project: the oldest stays, every later one is locked.
    const limit = PLANS.free.limits.projects;
    expect([0, 1, 2].map((older) => isLocked(older, limit))).toEqual([false, true, true]);
    expect(isLocked(2, PLANS.starter.limits.projects)).toBe(false);
    expect(isLocked(3, PLANS.starter.limits.projects)).toBe(true);
  });

  it("locks everything when the plan allows none", () => {
    expect(isLocked(0, 0)).toBe(true);
  });
});
