import { describe, expect, it, vi } from "vitest";
import { SITEVERIFY_URL, verifyTurnstile } from "./turnstile.ts";

const SECRET = "real-secret";
const TEST_SECRET = "1x0000000000000000000000000000000AA";

function reply(body: unknown, status = 200) {
  return vi.fn(async () => Response.json(body, { status }));
}

const base = {
  secret: SECRET,
  token: "tok",
  remoteIp: "203.0.113.9",
  hostname: "acme.papertwig.link",
};

describe("verifyTurnstile", () => {
  it("passes a success for this host, and sends secret, token and address", async () => {
    const fetchFn = reply({ success: true, hostname: "acme.papertwig.link" });
    expect(await verifyTurnstile({ ...base, fetchFn })).toEqual({ ok: true });
    const [url, init] = fetchFn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(SITEVERIFY_URL);
    expect(JSON.parse(String(init.body))).toEqual({
      secret: SECRET,
      response: "tok",
      remoteip: "203.0.113.9",
    });
  });

  it("compares hosts without the port and case", async () => {
    const fetchFn = reply({ success: true, hostname: "acme.localhost" });
    const r = await verifyTurnstile({ ...base, hostname: "ACME.localhost:4302", fetchFn });
    expect(r).toEqual({ ok: true });
  });

  it("refuses a token made on another host", async () => {
    const fetchFn = reply({ success: true, hostname: "other.papertwig.link" });
    expect(await verifyTurnstile({ ...base, fetchFn })).toEqual({
      ok: false,
      reason: "hostname_mismatch",
    });
  });

  it("refuses a reply with no hostname", async () => {
    const fetchFn = reply({ success: true });
    expect((await verifyTurnstile({ ...base, fetchFn })).ok).toBe(false);
  });

  it("skips the host only for Cloudflare's test secrets (they answer example.com)", async () => {
    const fetchFn = reply({ success: true, hostname: "example.com" });
    expect(await verifyTurnstile({ ...base, secret: TEST_SECRET, fetchFn })).toEqual({ ok: true });
  });

  it("refuses what Cloudflare rejects", async () => {
    const fetchFn = reply({ success: false, "error-codes": ["timeout-or-duplicate"] });
    expect(await verifyTurnstile({ ...base, fetchFn })).toEqual({ ok: false, reason: "rejected" });
  });

  it.each([
    ["no token", undefined],
    ["an empty token", ""],
    ["a token too long", "t".repeat(2049)],
    ["a token that is not text", 42],
  ])("refuses %s without asking Cloudflare", async (_n, token) => {
    const fetchFn = reply({ success: true, hostname: base.hostname });
    expect(await verifyTurnstile({ ...base, token, fetchFn })).toEqual({
      ok: false,
      reason: "missing_token",
    });
    expect(fetchFn).not.toHaveBeenCalled();
  });

  it.each([
    ["no secret", { secret: "" }, reply({ success: true, hostname: base.hostname })],
    ["a 500", {}, reply({ success: true, hostname: base.hostname }, 500)],
    ["a redirect", {}, vi.fn(async () => new Response(null, { status: 302 }))],
    ["a broken body", {}, vi.fn(async () => new Response("<html>"))],
    ["an odd shape", {}, reply({ success: "yes" })],
    [
      "a network error",
      {},
      vi.fn(async () => {
        throw new TypeError("network");
      }),
    ],
  ])("fails closed on %s", async (_n, over, fetchFn) => {
    expect(await verifyTurnstile({ ...base, ...over, fetchFn })).toEqual({
      ok: false,
      reason: "unavailable",
    });
  });
});
