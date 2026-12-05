import { describe, expect, it } from "vitest";
import { authRequest, isSameOrigin, redirectWithCookies } from "./forward.ts";

const base = "https://app.example";

function post(headers: Record<string, string>): Request {
  return new Request(`${base}/sign-in/email`, { method: "POST", headers });
}

describe("isSameOrigin", () => {
  it("accepts the app's own origin", () => {
    expect(isSameOrigin(post({ origin: base }), base)).toBe(true);
    expect(isSameOrigin(post({ origin: base }), `${base}/`)).toBe(true);
  });

  it.each([
    ["missing", {}],
    ["another site", { origin: "https://evil.example" }],
    ["a look-alike", { origin: "https://app.example.evil.example" }],
    ["another scheme", { origin: "http://app.example" }],
    ["another port", { origin: "https://app.example:8443" }],
    ["null", { origin: "null" }],
  ])("refuses %s", (_name, headers) => {
    expect(isSameOrigin(post(headers), base)).toBe(false);
  });
});

describe("authRequest", () => {
  it("posts JSON to the Better Auth path with only the needed headers", async () => {
    const incoming = post({
      origin: base,
      cookie: "a=b",
      "cf-connecting-ip": "203.0.113.9",
      "user-agent": "test",
      "x-forwarded-host": "evil.example",
      authorization: "Bearer x",
    });
    const req = authRequest(incoming, base, "/sign-in/magic-link", { email: "a@example.test" });
    expect(req.url).toBe(`${base}/api/auth/sign-in/magic-link`);
    expect(req.method).toBe("POST");
    expect([...req.headers.keys()].sort()).toEqual([
      "cf-connecting-ip",
      "content-type",
      "cookie",
      "origin",
      "user-agent",
    ]);
    expect(await req.json()).toEqual({ email: "a@example.test" });
  });
});

describe("redirectWithCookies", () => {
  it("is a 303 that is never cached", () => {
    const res = redirectWithCookies("/sign-in?error=rate");
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/sign-in?error=rate");
    expect(res.headers.get("cache-control")).toBe("no-store");
  });

  it("keeps every cookie the auth response set", () => {
    const from = new Response(null, {
      headers: [
        ["set-cookie", "a=1; Path=/; HttpOnly"],
        ["set-cookie", "b=2; Path=/; HttpOnly"],
      ],
    });
    expect(redirectWithCookies("/x", from).headers.getSetCookie()).toEqual([
      "a=1; Path=/; HttpOnly",
      "b=2; Path=/; HttpOnly",
    ]);
  });
});
