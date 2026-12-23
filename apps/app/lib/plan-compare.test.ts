import { PLANS } from "@papertwig/core/plans";
import { describe, expect, it } from "vitest";
import { linesOf, PLAN_ORDER, priceOf } from "./plan-compare.ts";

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

  it("reads Free's limits from plans.ts", () => {
    const free = Object.fromEntries(linesOf(PLANS.free).map((l) => [l.label, l]));
    expect(free.Projects?.value).toBe("1");
    expect(free["Responses a month"]?.value).toBe("1,000");
    expect(free["Emails a month"]?.value).toBe("250");
    expect(free.Workspaces?.value).toBe("1");
    expect(free["People you invite"]).toMatchObject({ value: "None", included: false });
    expect(free.Webhooks).toEqual({ label: "Webhooks", value: "1", included: true });
    expect(free["Custom domains"]?.included).toBe(false);
    expect(free["File storage"]?.value).toBe("1 GB");
    expect(free["Largest file"]?.value).toBe("10 MB");
    expect(free["“Made with papertwig” badge"]?.value).toBe("Always shown");
    expect(free.Favicon).toEqual({ label: "Favicon", value: "Not included", included: false });
  });

  it("lists what every plan has as included on each", () => {
    for (const key of PLAN_ORDER) {
      const lines = Object.fromEntries(linesOf(PLANS[key]).map((l) => [l.label, l]));
      for (const label of ["Password on a form", "QR code design", "Email on every response"]) {
        expect(lines[label], `${key}: ${label}`).toEqual({
          label,
          value: "Included",
          included: true,
        });
      }
    }
  });

  it("reads Starter's limits and the price of more people from plans.ts", () => {
    const starter = Object.fromEntries(linesOf(PLANS.starter).map((l) => [l.label, l]));
    expect(starter["People you invite"]).toMatchObject({
      value: "3, then $3 a month or $25 a year each",
      included: true,
    });
    expect(starter["Custom domains"]?.value).toBe("1");
    expect(starter.Webhooks?.value).toBe("3");
  });

  it("reads Pro's limits from plans.ts", () => {
    const pro = Object.fromEntries(linesOf(PLANS.pro).map((l) => [l.label, l]));
    expect(pro["Custom domains"]?.value).toBe("5, then $3 a month or $25 a year each");
    expect(pro.Projects?.value).toBe("20");
    expect(pro["People you invite"]?.value).toBe("10, then $3 a month or $25 a year each");
    expect(pro["Page and widget views a month"]?.value).toBe("1,000,000");
    expect(pro["Emails a month"]?.value).toBe("10,000");
    expect(pro["File storage"]?.value).toBe("100 GB");
    expect(pro["“Made with papertwig” badge"]).toMatchObject({
      value: "Removable",
      included: true,
    });
    expect(pro.Favicon).toMatchObject({ value: "Included", included: true });
  });
});
