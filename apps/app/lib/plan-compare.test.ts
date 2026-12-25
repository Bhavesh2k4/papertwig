import { PLANS } from "@papertwig/core/plans";
import { describe, expect, it } from "vitest";
import { EXTRAS_LINE, linesOf, PLAN_ORDER, priceOf } from "./plan-compare.ts";

describe("priceOf", () => {
  it("shows Free as $0 for either period", () => {
    expect(priceOf(PLANS.free, "yearly")).toEqual({ amount: "$0", per: "forever", note: null });
    expect(priceOf(PLANS.free, "monthly")).toEqual({ amount: "$0", per: "forever", note: null });
  });

  it("shows the monthly price from plans.ts", () => {
    expect(priceOf(PLANS.starter, "monthly")).toEqual({
      amount: "$12",
      per: "a month",
      note: null,
    });
    expect(priceOf(PLANS.pro, "monthly")).toEqual({ amount: "$29", per: "a month", note: null });
  });

  it("shows the yearly price and what it comes to a month", () => {
    expect(priceOf(PLANS.starter, "yearly")).toEqual({
      amount: "$120",
      per: "a year",
      note: "$10 a month, billed yearly",
    });
    expect(priceOf(PLANS.pro, "yearly")).toEqual({
      amount: "$290",
      per: "a year",
      note: "$24.17 a month, billed yearly",
    });
  });

  it("keeps cents when a price has them", () => {
    const odd = { ...PLANS.starter, price: { monthly: 950, yearly: 9_999 } };
    expect(priceOf(odd, "monthly").amount).toBe("$9.50");
    expect(priceOf(odd, "yearly")).toMatchObject({
      amount: "$99.99",
      note: "$8.33 a month, billed yearly",
    });
  });
});

describe("linesOf", () => {
  it("gives every plan the same rows in the same order", () => {
    const labels = PLAN_ORDER.map((key) => linesOf(PLANS[key]).map((l) => l.label));
    expect(labels[1]).toEqual(labels[0]);
    expect(labels[2]).toEqual(labels[0]);
  });

  it("shows the owner's rows and no others, with the numbers of plans.ts", () => {
    const table = linesOf(PLANS.free).map(({ label }, i) => [
      label,
      ...PLAN_ORDER.map((key) => linesOf(PLANS[key])[i]?.value),
    ]);
    expect(table).toEqual([
      ["Projects", "1", "3", "20"],
      ["Responses a month, signups included", "1,000", "10,000", "25,000"],
      ["Testimonials", "15", "1,000", "10,000"],
      ["File storage", "1 GB", "10 GB", "100 GB"],
      ["Largest file", "10 MB", "25 MB", "25 MB"],
      ["Teammates", "None", "3", "10"],
      ["Custom domains", "None", "1", "5"],
      ["Webhooks", "1", "3", "5"],
      [
        "Remove badge, own branding (logo, button, redirect, share image, favicon), MCP",
        "No",
        "Yes",
        "Yes",
      ],
    ]);
  });

  it("marks what a plan doesn't have", () => {
    const missing = (key: "free" | "starter") =>
      linesOf(PLANS[key]).flatMap((l) => (l.included ? [] : [l.label.split(",")[0]]));
    expect(missing("free")).toEqual(["Teammates", "Custom domains", "Remove badge"]);
    expect(missing("starter")).toEqual([]);
  });
});

describe("EXTRAS_LINE", () => {
  it("says what more costs, and on which plans", () => {
    expect(EXTRAS_LINE).toBe(
      "Another teammate is $3 a month or $25 a year (Starter and Pro). Another custom domain is $3 a month or $25 a year (Pro only).",
    );
  });
});
