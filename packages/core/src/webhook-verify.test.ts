import { Webhook } from "standardwebhooks";
import { describe, expect, it } from "vitest";
import { verifyStandardWebhook, WEBHOOK_SECRET_PATTERN } from "./webhook-verify.ts";

const SECRET = `whsec_${btoa("0123456789abcdef0123456789abcdef")}`;
const OTHER = `whsec_${btoa("fedcba9876543210fedcba9876543210")}`;
const BODY = JSON.stringify({ type: "subscription.active", data: { subscription_id: "sub_1" } });

function signed(body: string, opts: { secret?: string; at?: Date; id?: string } = {}): Headers {
  const id = opts.id ?? "msg_1";
  const at = opts.at ?? new Date();
  const signature = new Webhook(opts.secret ?? SECRET).sign(id, at, body);
  return new Headers({
    "webhook-id": id,
    "webhook-timestamp": String(Math.floor(at.getTime() / 1000)),
    "webhook-signature": signature,
  });
}

describe("verifyStandardWebhook", () => {
  it("gives the delivery id for a body signed with the secret", () => {
    expect(verifyStandardWebhook(BODY, signed(BODY, { id: "msg_42" }), SECRET)).toEqual({
      id: "msg_42",
    });
  });

  it("refuses a body changed after signing", () => {
    const headers = signed(BODY);
    expect(verifyStandardWebhook(BODY.replace("sub_1", "sub_2"), headers, SECRET)).toBeNull();
  });

  it("refuses a signature made with another secret", () => {
    expect(verifyStandardWebhook(BODY, signed(BODY, { secret: OTHER }), SECRET)).toBeNull();
  });

  it("refuses a delivery more than five minutes old, or from the future", () => {
    const old = new Date(Date.now() - 6 * 60_000);
    const later = new Date(Date.now() + 6 * 60_000);
    expect(verifyStandardWebhook(BODY, signed(BODY, { at: old }), SECRET)).toBeNull();
    expect(verifyStandardWebhook(BODY, signed(BODY, { at: later }), SECRET)).toBeNull();
  });

  it("refuses a replay under another id", () => {
    const headers = signed(BODY, { id: "msg_1" });
    headers.set("webhook-id", "msg_2");
    expect(verifyStandardWebhook(BODY, headers, SECRET)).toBeNull();
  });

  it.each(["webhook-id", "webhook-timestamp", "webhook-signature"])(
    "refuses without %s",
    (name) => {
      const headers = signed(BODY);
      headers.delete(name);
      expect(verifyStandardWebhook(BODY, headers, SECRET)).toBeNull();
    },
  );

  it("refuses everything when the secret is not a valid one", () => {
    expect(verifyStandardWebhook(BODY, signed(BODY), "whsec_!!")).toBeNull();
  });
});

describe("WEBHOOK_SECRET_PATTERN", () => {
  it("accepts a provider's secret and nothing else", () => {
    expect(WEBHOOK_SECRET_PATTERN.test(SECRET)).toBe(true);
    expect(WEBHOOK_SECRET_PATTERN.test("dodo_test_abc")).toBe(false);
    expect(WEBHOOK_SECRET_PATTERN.test("whsec_")).toBe(false);
  });
});
