import type { SubscriptionDetails } from "@papertwig/db/billing";
import { describe, expect, it } from "vitest";
import { noticeOf } from "./notice.ts";

const NOW = new Date("2027-01-23T12:00:00Z");
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 24 * 60 * 60 * 1000);
const END = new Date("2027-02-20T00:00:00Z");

/** Starter monthly, active and paid. */
function sub(over: Partial<SubscriptionDetails> = {}): SubscriptionDetails {
  const base: SubscriptionDetails = {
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
      statusSince: daysAgo(30),
      paymentFailedAt: null,
      pendingUpgrade: null,
    },
    upgradeFailed: null,
  };
  const merged = { ...base, ...over };
  return { ...merged, entitlement: { ...merged.entitlement, status: merged.status } };
}

const failedOn = (at: Date, status: SubscriptionDetails["status"]) =>
  sub({ status, entitlement: { ...sub().entitlement, paymentFailedAt: at } });

describe("noticeOf", () => {
  it("says nothing for a paid, active plan, or no subscription", () => {
    expect(noticeOf(sub(), NOW)).toBeNull();
    expect(noticeOf(null, NOW)).toBeNull();
  });

  it("a failed payment: the plan stays a week, with the date, until the card is fixed", () => {
    expect(noticeOf(failedOn(new Date("2027-01-22T10:00:00Z"), "past_due"), NOW)).toEqual({
      text: "Your payment didn’t go through. You keep Starter until 29 January 2027; update your card in Manage billing to carry on.",
      urgent: true,
      keep: null,
    });
  });

  it("after the week: Free, nothing deleted, the card can still bring it back", () => {
    expect(noticeOf(failedOn(daysAgo(8), "on_hold"), NOW)?.text).toBe(
      "Your payment didn’t go through, so this workspace is on Free. Nothing is deleted. Update your card in Manage billing to get Starter back.",
    );
  });

  it("ended by the processor after a failed payment: the week still holds, then nothing", () => {
    expect(noticeOf(failedOn(new Date("2027-01-22T10:00:00Z"), "cancelled"), NOW)?.text).toBe(
      "Your Starter plan ended because a payment didn’t go through. You keep it until 29 January 2027.",
    );
    expect(noticeOf(failedOn(daysAgo(8), "cancelled"), NOW)).toBeNull();
  });

  it("a first payment still processing: the plan meanwhile, for three days", () => {
    const pending = (since: Date) =>
      sub({ status: "pending", entitlement: { ...sub().entitlement, statusSince: since } });
    expect(noticeOf(pending(daysAgo(1)), NOW)?.text).toBe(
      "Your payment for Starter is processing. Indian cards and UPI can take up to 2 days. You have Starter meanwhile.",
    );
    expect(noticeOf(pending(daysAgo(3)), NOW)).toBeNull();
  });

  it("an upgrade waiting for its payment: the new plan meanwhile, and what happens if it fails", () => {
    const waiting = sub({
      entitlement: {
        ...sub().entitlement,
        pendingUpgrade: { plan: "pro", interval: "yearly", since: daysAgo(1) },
      },
    });
    expect(noticeOf(waiting, NOW)).toEqual({
      text: "Switching to Pro, billed yearly: your payment is processing. Indian cards and UPI can take up to 2 days. You have Pro meanwhile; if the payment doesn’t go through, you’ll be back on Starter, billed monthly.",
      urgent: false,
      keep: null,
    });
  });

  it("an upgrade whose payment failed, for a week", () => {
    const failed = (at: Date) => sub({ upgradeFailed: { plan: "pro", at } });
    expect(noticeOf(failed(daysAgo(1)), NOW)).toEqual({
      text: "Your switch to Pro didn’t go through, so you’re still on Starter, billed monthly. Nothing was charged.",
      urgent: true,
      keep: null,
    });
    expect(noticeOf(failed(daysAgo(7)), NOW)).toBeNull();
  });

  it("a cancel set for the period's end, with Keep", () => {
    expect(noticeOf(sub({ cancelAtPeriodEnd: true }), NOW)).toEqual({
      text: "Your Starter plan ends on 20 February 2027. This workspace then moves to Free; nothing is deleted.",
      urgent: false,
      keep: { kind: "plan", plan: "Starter" },
    });
  });

  it("a switch down waiting for the period's end, with Keep", () => {
    const pro = sub({
      planKey: "pro",
      current: { plan: "pro", interval: "yearly" },
      scheduledChange: {
        plan: "starter",
        interval: "yearly",
        at: END,
        extraDomains: 0,
        extraSeats: 0,
      },
    });
    expect(noticeOf(pro, NOW)).toEqual({
      text: "Your plan moves to Starter, billed yearly on 20 February 2027. You keep Pro until then.",
      urgent: false,
      keep: { kind: "current", plan: "Pro" },
    });
  });

  it("a switch to Starter says the extra domains end with Pro", () => {
    const pro = sub({
      planKey: "pro",
      current: { plan: "pro", interval: "monthly" },
      extraDomains: 2,
      extraSeats: 0,
      scheduledChange: {
        plan: "starter",
        interval: "monthly",
        at: END,
        extraDomains: 0,
        extraSeats: 0,
      },
    });
    expect(noticeOf(pro, NOW)?.text).toBe(
      "Your plan moves to Starter, billed monthly on 20 February 2027. You keep Pro until then. Your 2 extra domains end then too.",
    );
  });

  it("fewer extra domains at the renewal, with Keep", () => {
    const pro = sub({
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
    });
    expect(noticeOf(pro, NOW)).toEqual({
      text: "You go from 2 extra domains to 1 extra domain on 20 February 2027. All of them keep working until then.",
      urgent: false,
      keep: { kind: "current", plan: "2 extra domains" },
    });
  });

  it("fewer domains and seats at the renewal; seats carry to Starter", () => {
    const both = sub({
      planKey: "pro",
      current: { plan: "pro", interval: "monthly" },
      extraDomains: 2,
      extraSeats: 3,
      scheduledChange: {
        plan: "pro",
        interval: "monthly",
        at: END,
        extraDomains: 1,
        extraSeats: 0,
      },
    });
    expect(noticeOf(both, NOW)).toEqual({
      text: "You go from 2 extra domains to 1 extra domain, and from 3 extra seats to no extra seats on 20 February 2027. All of them keep working until then.",
      urgent: false,
      keep: { kind: "current", plan: "2 extra domains and 3 extra seats" },
    });
    const toStarter = sub({
      ...both,
      scheduledChange: {
        plan: "starter",
        interval: "monthly",
        at: END,
        extraDomains: 0,
        extraSeats: 3,
      },
    });
    expect(noticeOf(toStarter, NOW)?.text).toBe(
      "Your plan moves to Starter, billed monthly on 20 February 2027. You keep Pro until then. Your 2 extra domains end then too.",
    );
  });

  it("a failed payment comes before anything else", () => {
    const both = sub({
      status: "past_due",
      cancelAtPeriodEnd: true,
      entitlement: { ...sub().entitlement, paymentFailedAt: daysAgo(1) },
    });
    expect(noticeOf(both, NOW)?.urgent).toBe(true);
  });
});
