import { importSealKey } from "@papertwig/core";
import { sealGoogleTicket } from "@papertwig/core/google-email";
import { parsePagesUrl } from "@papertwig/core/pages-url";
import { importVoterKey, readVoterCookie } from "@papertwig/core/vote";
import { describe, expect, it, vi } from "vitest";
import { handleVoterGoogle } from "./voter-google.ts";

const site = parsePagesUrl("https://{project}.papertwig.link");
if (!site) throw new Error("bad setting");
const key = await importSealKey(btoa("k".repeat(32)));
const voterKey = await importVoterKey(btoa("v".repeat(32)));
const NOW = new Date("2026-12-26T10:00:00Z");
const VOTER = "0193b0a0-0000-7000-8000-0000000000d1";
const origin = "https://acme.papertwig.link";
const nonce = "a".repeat(32);

const deps = (voterId: string | null = VOTER, allowed = true) => ({
  site,
  allow: async () => allowed,
  key: async () => key,
  voterKey: async () => voterKey,
  voter: vi.fn(async () => voterId),
  now: () => NOW,
});
const post = async (
  d: ReturnType<typeof deps>,
  over: { from?: string; at?: string; n?: string } = {},
) => {
  const ticket = await sealGoogleTicket(
    key,
    { origin: over.at ?? origin, nonce, email: "ada@gmail.com" },
    NOW,
  );
  return handleVoterGoogle(
    new Request(`${origin}/feedback/google`, {
      method: "POST",
      headers: { host: "acme.papertwig.link", origin: over.from ?? origin },
      body: JSON.stringify({ ticket, nonce: over.n ?? nonce }),
    }),
    d,
  );
};

describe("handleVoterGoogle", () => {
  it("remembers the browser as the email's confirmed voter", async () => {
    const d = deps();
    const res = await post(d);
    expect(await res.json()).toEqual({ ok: true });
    expect(d.voter).toHaveBeenCalledWith("acme", "ada@gmail.com");
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toContain("HttpOnly");
    const [, value] = /^pt_voter=([^;]+)/.exec(cookie) ?? [];
    expect(await readVoterCookie(voterKey, value)).toBe(VOTER);
  });

  it("remembers nobody for another site, host or press, too often, or on a closed board", async () => {
    const refused = async (
      status: number,
      d: ReturnType<typeof deps>,
      over?: Parameters<typeof post>[1],
    ) => {
      const res = await post(d, over);
      expect(res.status).toBe(status);
      expect(res.headers.get("set-cookie")).toBeNull();
    };
    const d = deps();
    await refused(403, d, { from: "https://evil.example" });
    await refused(400, d, { at: "https://other.papertwig.link" });
    await refused(400, d, { n: "b".repeat(32) });
    await refused(429, deps(VOTER, false));
    expect(d.voter).not.toHaveBeenCalled();
    await refused(403, deps(null));
  });
});
