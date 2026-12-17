import { describe, expect, it } from "vitest";
import { BILLING_VARS, parseBillingConfig } from "./config.ts";

const full = {
  DODO_PAYMENTS_API_KEY: "dodo_test_abc.secret",
  DODO_PAYMENTS_ENVIRONMENT: "test_mode",
  DODO_PRODUCT_STARTER_MONTHLY: "pdt_sm",
  DODO_PRODUCT_STARTER_YEARLY: "pdt_sy",
  DODO_PRODUCT_PRO_MONTHLY: "pdt_pm",
  DODO_PRODUCT_PRO_YEARLY: "pdt_py",
};

describe("parseBillingConfig", () => {
  it("is off with none of the variables", () => {
    expect(parseBillingConfig({})).toEqual({ status: "off" });
  });

  it("is off when every variable is blank", () => {
    const blank = Object.fromEntries(BILLING_VARS.map((name) => [name, ""]));
    expect(parseBillingConfig(blank)).toEqual({ status: "off" });
  });

  it("maps each plan and interval to its product", () => {
    expect(parseBillingConfig(full)).toEqual({
      status: "on",
      config: {
        apiKey: "dodo_test_abc.secret",
        environment: "test_mode",
        products: {
          starter: { monthly: "pdt_sm", yearly: "pdt_sy" },
          pro: { monthly: "pdt_pm", yearly: "pdt_py" },
        },
        addons: { domains: null, seats: null },
      },
    });
  });

  it("sells extra domains with both add-ons, and is invalid with one", () => {
    const both = parseBillingConfig({
      ...full,
      DODO_ADDON_DOMAIN_MONTHLY: "adn_m",
      DODO_ADDON_DOMAIN_YEARLY: "adn_y",
    });
    expect(both.status === "on" && both.config.addons).toEqual({
      domains: { monthly: "adn_m", yearly: "adn_y" },
      seats: null,
    });
    const one = parseBillingConfig({ ...full, DODO_ADDON_DOMAIN_MONTHLY: "adn_m" });
    expect(one.status).toBe("invalid");
    expect(one.status === "invalid" && one.error).toContain("DODO_ADDON_DOMAIN_YEARLY");
    const wrong = parseBillingConfig({
      ...full,
      DODO_ADDON_DOMAIN_MONTHLY: "pdt_m",
      DODO_ADDON_DOMAIN_YEARLY: "adn_y",
    });
    expect(wrong.status).toBe("invalid");
  });

  it("sells extra seats with both of theirs, apart from domains", () => {
    const seats = parseBillingConfig({
      ...full,
      DODO_ADDON_SEAT_MONTHLY: "adn_sm",
      DODO_ADDON_SEAT_YEARLY: "adn_sy",
    });
    expect(seats.status === "on" && seats.config.addons).toEqual({
      domains: null,
      seats: { monthly: "adn_sm", yearly: "adn_sy" },
    });
    const one = parseBillingConfig({ ...full, DODO_ADDON_SEAT_YEARLY: "adn_sy" });
    expect(one.status === "invalid" && one.error).toContain("DODO_ADDON_SEAT_MONTHLY");
  });

  it.each(BILLING_VARS)("is invalid without %s, naming it and no value", (name) => {
    const result = parseBillingConfig({ ...full, [name]: undefined });
    expect(result.status).toBe("invalid");
    if (result.status !== "invalid") return;
    expect(result.error).toContain(name);
    expect(result.error).not.toContain("dodo_test_abc");
  });

  it.each([
    ["DODO_PAYMENTS_ENVIRONMENT", "live"],
    ["DODO_PAYMENTS_ENVIRONMENT", "production"],
    ["DODO_PRODUCT_PRO_YEARLY", "prod_123"],
    ["DODO_PRODUCT_PRO_YEARLY", "pdt_ bad"],
  ])("refuses %s=%j", (name, value) => {
    expect(parseBillingConfig({ ...full, [name]: value }).status).toBe("invalid");
  });

  it("refuses a live key in test mode and a test key in live mode", () => {
    const liveKeyInTest = parseBillingConfig({ ...full, DODO_PAYMENTS_API_KEY: "dodo_live_x.y" });
    expect(liveKeyInTest.status).toBe("invalid");
    const testKeyInLive = parseBillingConfig({ ...full, DODO_PAYMENTS_ENVIRONMENT: "live_mode" });
    expect(testKeyInLive.status).toBe("invalid");
  });

  it("takes a live key in live mode, and an older untagged key in either", () => {
    const live = { ...full, DODO_PAYMENTS_ENVIRONMENT: "live_mode" };
    expect(parseBillingConfig({ ...live, DODO_PAYMENTS_API_KEY: "dodo_live_x.y" }).status).toBe(
      "on",
    );
    expect(parseBillingConfig({ ...live, DODO_PAYMENTS_API_KEY: "untagged" }).status).toBe("on");
    expect(parseBillingConfig({ ...full, DODO_PAYMENTS_API_KEY: "untagged" }).status).toBe("on");
  });
});
