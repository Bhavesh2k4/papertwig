import { importSealKey } from "@papertwig/core";
import { openGoogleAsk } from "@papertwig/core/google-email";
import { parsePagesUrl } from "@papertwig/core/pages-url";
import { describe, expect, it } from "vitest";
import { type GoogleWindowDeps, handleGoogleWindow } from "./google-window.ts";

const pages = parsePagesUrl("https://{project}.papertwig.link");
if (!pages) throw new Error("bad setting");
const site = {
  ...pages,
  customHost: async (h: string) => (h === "feedback.acme.com" ? "acme" : null),
};
const key = await importSealKey(btoa("k".repeat(32)));
const NOW = new Date("2026-12-26T10:00:00Z");
const nonce = "a".repeat(32);
const deps = (over: Partial<GoogleWindowDeps> = {}): GoogleWindowDeps => ({
  site,
  allow: async () => true,
  key: async () => key,
  app: "https://papertwig.test",
  now: () => NOW,
  ...over,
});
const go = (host: string, n = nonce, d = deps()) =>
  handleGoogleWindow(new Request(`https://${host}/verify/google?n=${n}`, { headers: { host } }), d);

describe("handleGoogleWindow", () => {
  it("sends the window to the app with the host that asked", async () => {
    const res = await go("acme.papertwig.link");
    expect(res.status).toBe(302);
    const to = new URL(res.headers.get("location") ?? "");
    expect(to.origin + to.pathname).toBe("https://papertwig.test/visitor/google");
    expect(await openGoogleAsk(key, to.searchParams.get("ask"), NOW)).toMatchObject({
      origin: "https://acme.papertwig.link",
      nonce,
    });
  });

  it("asks for a customer's own domain as itself", async () => {
    const to = new URL((await go("feedback.acme.com")).headers.get("location") ?? "");
    const ask = await openGoogleAsk(key, to.searchParams.get("ask"), NOW);
    expect(ask?.origin).toBe("https://feedback.acme.com");
  });

  it("sends nobody from another host, without a nonce, too often or with no app", async () => {
    expect((await go("evil.example")).status).toBe(404);
    expect((await go("acme.papertwig.link", "x")).status).toBe(404);
    const often = deps({ allow: async () => false });
    expect((await go("acme.papertwig.link", nonce, often)).status).toBe(429);
    expect((await go("acme.papertwig.link", nonce, deps({ app: null }))).status).toBe(404);
  });
});
