import { importSealKey } from "@papertwig/core";
import { googleEmail, sealGoogleAsk } from "@papertwig/core/google-email";
import { describe, expect, it, vi } from "vitest";
import {
  closing,
  finishVisitorGoogle,
  startVisitorGoogle,
  type VisitorGoogleDeps,
} from "./visitor-google.ts";

const key = await importSealKey(btoa("k".repeat(32)));
const NOW = new Date("2026-12-26T10:00:00Z");
const page = "https://acme.papertwig.link";
const nonce = "a".repeat(32);
const app = "https://papertwig.test";

const claims = {
  iss: "https://accounts.google.com",
  aud: "client",
  exp: NOW.getTime() / 1000 + 3600,
  email: "ada@gmail.com",
  email_verified: true,
};
const idToken = (over: object) =>
  `h.${Buffer.from(JSON.stringify({ ...claims, name: "Zoë", ...over })).toString("base64url")}.s`;

const deps = (over: object = {}, status = 200) => ({
  key,
  origin: app,
  clientId: "client",
  clientSecret: "secret",
  fetch: vi.fn<typeof fetch>(async () => Response.json({ id_token: idToken(over) }, { status })),
  now: () => NOW,
  onError: vi.fn(),
});

/** Presses the button: what Google is asked, and the cookie the browser keeps. */
async function start(d: VisitorGoogleDeps) {
  const ask = await sealGoogleAsk(key, { origin: page, nonce }, NOW);
  const res = await startVisitorGoogle(new Request(`${app}/visitor/google?ask=${ask}`), d);
  const cookie = res.headers.get("set-cookie") ?? "";
  return { res, cookie, url: new URL(res.headers.get("location") ?? "") };
}
/** Comes back from Google with `query`, in the browser that has `cookie`. */
async function back(d: VisitorGoogleDeps, query: Record<string, string>, cookie: string) {
  const url = `${app}/visitor/google/callback?${new URLSearchParams(query)}`;
  const res = await finishVisitorGoogle(
    new Request(url, { headers: { cookie: cookie.split(";")[0] ?? "" } }),
    d,
  );
  const html = await res.text();
  const [, message] = /postMessage\((.*), origin\)/.exec(html) ?? [];
  const [, origin] = /const origin = (.*);/.exec(html) ?? [];
  return { res, message: JSON.parse(message ?? "null"), origin: JSON.parse(origin ?? "null") };
}

describe("startVisitorGoogle", () => {
  it("asks Google only for the email, with a cookie of its own", async () => {
    const { res, cookie, url } = await start(deps());
    expect(res.status).toBe(302);
    expect(url.origin + url.pathname).toBe("https://accounts.google.com/o/oauth2/v2/auth");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      client_id: "client",
      redirect_uri: `${app}/visitor/google/callback`,
      response_type: "code",
      scope: "openid email",
      code_challenge_method: "S256",
      prompt: "select_account",
    });
    expect(cookie).toMatch(/^pt_visitor_google=[\w-]+; Path=\/visitor\/google; Max-Age=600; /);
    expect(cookie).toContain("HttpOnly; SameSite=Lax; Secure");
    expect(cookie).not.toContain(url.searchParams.get("state") ?? "?");
  });

  it("goes nowhere unless one of our pages asked", async () => {
    for (const ask of ["", "?ask=", "?ask=eyJ2IjoxfQ"]) {
      const res = await startVisitorGoogle(new Request(`${app}/visitor/google${ask}`), deps());
      expect(res.headers.get("location")).toBeNull();
      expect(await res.text()).toContain("const origin = null;");
    }
  });
});

describe("finishVisitorGoogle", () => {
  it("hands the page a ticket for the email, and drops the cookie", async () => {
    const d = deps();
    const { cookie, url } = await start(d);
    const state = url.searchParams.get("state") ?? "";
    const done = await back(d, { code: "c0de", state }, cookie);
    expect(done.origin).toBe(page);
    const { ticket } = done.message;
    expect(await googleEmail(key, { ticket, nonce }, page, NOW)).toBe("ada@gmail.com");
    expect(done.res.headers.get("set-cookie")).toContain("Max-Age=0");
    const [address, init] = d.fetch.mock.calls[0] ?? [];
    expect(address).toBe("https://oauth2.googleapis.com/token");
    const sent = Object.fromEntries(new URLSearchParams(String(init?.body)));
    expect(sent).toMatchObject({ code: "c0de", grant_type: "authorization_code" });
    // The verifier sent is the one the challenge was made from.
    const hash = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(sent.code_verifier),
    );
    expect(Buffer.from(hash).toString("base64url")).toBe(url.searchParams.get("code_challenge"));
  });

  it("answers no browser but the one that started", async () => {
    const d = deps();
    const { cookie, url } = await start(d);
    const state = url.searchParams.get("state") ?? "";
    const mine = await start(d);
    for (const [s, c] of [
      [state, ""],
      ["other", cookie],
      [state, mine.cookie],
    ] as const) {
      const done = await back(d, { code: "c0de", state: s }, c);
      expect(done.origin).toBeNull();
      expect(done.message).toMatchObject({ error: "failed" });
    }
    expect(d.fetch).not.toHaveBeenCalled();
  });

  it("gives no ticket for a refusal, a bad token or an address Google can't vouch for", async () => {
    const result = async (
      d: VisitorGoogleDeps,
      query: Record<string, string> = { code: "c0de" },
    ) => {
      const { cookie, url } = await start(d);
      const state = url.searchParams.get("state") ?? "";
      return (await back(d, { ...query, state }, cookie)).message;
    };
    const error = (e: string) => ({ type: "papertwig:google", error: e });
    expect(await result(deps(), { error: "access_denied" })).toEqual(error("cancelled"));
    expect(await result(deps(), { error: "server_error" })).toEqual(error("failed"));
    expect(await result(deps({ email: "ada@acme.com" }))).toEqual(error("unproved"));
    expect(await result(deps({ email_verified: false }))).toEqual(error("unproved"));
    expect(await result(deps({ aud: "someone-else" }))).toEqual(error("failed"));
    expect(await result(deps({ iss: "https://evil.example" }))).toEqual(error("failed"));
    expect(await result(deps({ exp: NOW.getTime() / 1000 - 1 }))).toEqual(error("failed"));
    const broken = deps({}, 400);
    expect(await result(broken)).toEqual(error("failed"));
    expect(broken.onError).toHaveBeenCalledWith("token 400");
  });
});

describe("closing", () => {
  it("can't be broken out of by what it carries", async () => {
    const html = await closing("https://a.test/</script><b>", {
      type: "papertwig:google",
      ticket: "</script>",
    }).text();
    expect(html.match(/<\/script>/g)).toHaveLength(1);
  });
});
