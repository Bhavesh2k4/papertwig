import { keyCheckMessage, missingMessage, PAYMENT_ERRORS } from "@papertwig/core/purchase";
import { describe, expect, it, vi } from "vitest";
import { type ConnectPaymentsDeps, connectPaymentKey } from "./connect-payments.ts";

const PROJECT = "0193b0a0-0000-7000-8000-0000000000a1";
const LIVE = "rk_live_notarealkey0000";
const input = { projectId: PROJECT, provider: "stripe", key: ` ${LIVE} ` };

/** Stripe answering each address with a status: 200 unless `paths` says otherwise. */
const stripe = (paths: Record<string, number> = {}) =>
  vi.fn(async (url: string) => {
    const hit = Object.entries(paths).find(([path]) => new URL(url).pathname.endsWith(path));
    return Response.json({ data: [] }, { status: hit?.[1] ?? 200 });
  });
const deps = (over: Partial<ConnectPaymentsDeps> = {}) => ({
  workspace: { role: "owner", plan: "starter" } as ConnectPaymentsDeps["workspace"],
  allowTest: false,
  fetch: stripe(),
  save: vi.fn(async () => true),
  ...over,
});

describe("connectPaymentKey", () => {
  it("keeps a key that can read what is needed", async () => {
    const d = deps();
    expect(await connectPaymentKey(input, d)).toBeNull();
    expect(d.save).toHaveBeenCalledWith(PROJECT, { provider: "stripe", key: LIVE });
  });

  it("is the owner's, on a paid plan: nobody else's key reaches Stripe", async () => {
    for (const [workspace, message] of [
      [{ role: "member", plan: "pro" }, PAYMENT_ERRORS.owner],
      [{ role: "owner", plan: "free" }, PAYMENT_ERRORS.plan],
    ] as const) {
      const d = deps({ workspace });
      expect(await connectPaymentKey(input, d)).toBe(message);
      expect(d.fetch).not.toHaveBeenCalled();
      expect(d.save).not.toHaveBeenCalled();
    }
  });

  it("refuses a secret key and a test key without sending either to Stripe", async () => {
    for (const key of ["sk_live_notarealkey0000", "rk_test_notarealkey0000", "hello", ""]) {
      const d = deps();
      expect(await connectPaymentKey({ ...input, key }, d)).toEqual(expect.any(String));
      expect(d.fetch).not.toHaveBeenCalled();
      expect(d.save).not.toHaveBeenCalled();
    }
    const local = deps({ allowTest: true });
    expect(await connectPaymentKey({ ...input, key: "rk_test_notarealkey0000" }, local)).toBeNull();
  });

  it("says what a key can't read, that it was refused, or that Stripe is away", async () => {
    for (const [paths, message] of [
      [{ "/charges": 403 }, missingMessage("stripe", ["Charges"])],
      [{ "/customers": 401 }, keyCheckMessage("stripe", { ok: false, problem: "refused" })],
      [{ "/customers": 500 }, keyCheckMessage("stripe", { ok: false, problem: "unavailable" })],
    ] as const) {
      const d = deps({ fetch: stripe(paths) });
      expect(await connectPaymentKey(input, d)).toBe(message);
      expect(d.save).not.toHaveBeenCalled();
    }
  });

  it("says when the project is gone", async () => {
    expect(await connectPaymentKey(input, deps({ save: async () => false }))).toBe(
      PAYMENT_ERRORS.notFound,
    );
  });
});
