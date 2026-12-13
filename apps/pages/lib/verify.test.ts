import { type PagesSite, parsePagesUrl } from "@papertwig/core/pages-url";
import { hashVerifyToken, newVerifyToken } from "@papertwig/core/waitlist";
import { describe, expect, it, vi } from "vitest";
import { handleLeave, handleVerify, type LeaveDeps, type VerifyDeps } from "./verify.ts";

const parsed = parsePagesUrl("https://{project}.papertwig.link");
if (!parsed) throw new Error("bad setting");
const site: PagesSite = parsed;
const NOW = new Date("2026-12-12T10:00:00Z");
const TOKEN = newVerifyToken();

function deps(over: Partial<VerifyDeps> = {}) {
  return {
    site,
    allow: vi.fn(async () => true),
    verify: vi.fn(async (): Promise<object | null> => ({ formName: "Launch" })),
    now: () => NOW,
    ...over,
  } satisfies VerifyDeps;
}

function post(
  body: string,
  {
    host = "acme.papertwig.link",
    origin = "https://acme.papertwig.link",
  }: Partial<Record<"host" | "origin", string | null>> = {},
) {
  const headers = new Headers({ "content-type": "application/x-www-form-urlencoded" });
  if (host) headers.set("host", host);
  if (origin) headers.set("origin", origin);
  headers.set("cf-connecting-ip", "203.0.113.9");
  return new Request("https://acme.papertwig.link/verify/confirm", {
    method: "POST",
    headers,
    body,
  });
}

const form = (token: string) => new URLSearchParams({ token }).toString();
const link = (query: Record<string, string>) => `/verify?${new URLSearchParams(query)}`;

describe("handleVerify", () => {
  it("confirms this host's link by its hash, then shows the person's link", async () => {
    const d = deps();
    const res = await handleVerify(post(form(TOKEN)), d);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe(link({ token: TOKEN, status: "confirmed" }));
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(d.allow).toHaveBeenCalledWith("verify:203.0.113.9");
    expect(d.verify).toHaveBeenCalledWith("acme", await hashVerifyToken(TOKEN), NOW);
  });

  it("sends an already confirmed, expired or unknown link back to its page, marked so it does not post again", async () => {
    const d = deps({ verify: vi.fn(async () => null) });
    const res = await handleVerify(post(form(TOKEN)), d);
    expect(res.headers.get("location")).toBe(link({ token: TOKEN, status: "failed" }));
  });

  it("reads only the `token` field, not the old `t`", async () => {
    const d = deps();
    const res = await handleVerify(post(new URLSearchParams({ t: TOKEN }).toString()), d);
    expect(res.headers.get("location")).toBe("/verify?status=invalid");
    expect(d.verify).not.toHaveBeenCalled();
  });

  it.each([
    ["empty", ""],
    ["short", "abc"],
    ["not base64url", `${TOKEN.slice(0, 42)}+`],
  ])("refuses a %s token without reading the database", async (_, t) => {
    const d = deps();
    const res = await handleVerify(post(form(t)), d);
    expect(res.headers.get("location")).toBe("/verify?status=invalid");
    expect(d.verify).not.toHaveBeenCalled();
  });

  it("refuses a body over the cap without reading the database", async () => {
    const d = deps();
    const res = await handleVerify(post(`token=${TOKEN}&x=${"a".repeat(2_000)}`), d);
    expect(res.headers.get("location")).toBe("/verify?status=invalid");
    expect(d.verify).not.toHaveBeenCalled();
  });

  it("sends the visitor back to try again over the rate limit", async () => {
    const d = deps({ allow: vi.fn(async () => false) });
    const res = await handleVerify(post(form(TOKEN)), d);
    expect(res.headers.get("location")).toBe(link({ token: TOKEN, status: "busy" }));
    expect(d.verify).not.toHaveBeenCalled();
  });

  it.each([
    ["another site", { origin: "https://evil.example" }],
    ["no origin", { origin: null }],
    ["the app's host", { host: "app.papertwig.com", origin: "https://app.papertwig.com" }],
    ["no host", { host: null }],
  ])("refuses a post from %s", async (_, headers) => {
    const d = deps();
    const res = await handleVerify(post(form(TOKEN), headers), d);
    expect(res.status).toBe(404);
    expect(d.allow).not.toHaveBeenCalled();
    expect(d.verify).not.toHaveBeenCalled();
  });
});

function leaveDeps(over: Partial<LeaveDeps> = {}) {
  return {
    site,
    allow: vi.fn(async () => true),
    leave: vi.fn(async () => true),
    now: () => NOW,
    ...over,
  } satisfies LeaveDeps;
}

describe("handleLeave", () => {
  it("removes this host's entry by its hash, then says so without the token", async () => {
    const d = leaveDeps();
    const res = await handleLeave(post(form(TOKEN)), d);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/verify?status=left");
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(d.allow).toHaveBeenCalledWith("leave:203.0.113.9");
    expect(d.leave).toHaveBeenCalledWith("acme", await hashVerifyToken(TOKEN), NOW);
  });

  it("sends a dead link back to its page, which says it no longer works", async () => {
    const d = leaveDeps({ leave: vi.fn(async () => false) });
    const res = await handleLeave(post(form(TOKEN)), d);
    expect(res.headers.get("location")).toBe(link({ token: TOKEN }));
  });

  it("refuses a bad token without reading the database", async () => {
    const d = leaveDeps();
    const res = await handleLeave(post(form("abc")), d);
    expect(res.headers.get("location")).toBe("/verify?status=invalid");
    expect(d.leave).not.toHaveBeenCalled();
  });

  it("reads the token from the body only", async () => {
    const d = leaveDeps();
    const req = new Request(`https://acme.papertwig.link/verify/leave?token=${TOKEN}`, {
      method: "POST",
      headers: { host: "acme.papertwig.link", origin: "https://acme.papertwig.link" },
      body: "",
    });
    const res = await handleLeave(req, d);
    expect(res.headers.get("location")).toBe("/verify?status=invalid");
    expect(d.leave).not.toHaveBeenCalled();
  });

  it("goes back to the question over the rate limit", async () => {
    const d = leaveDeps({ allow: vi.fn(async () => false) });
    const res = await handleLeave(post(form(TOKEN)), d);
    expect(res.headers.get("location")).toBe(link({ token: TOKEN, leave: "1", status: "busy" }));
    expect(d.leave).not.toHaveBeenCalled();
  });

  it.each([
    ["another site", { origin: "https://evil.example" }],
    ["no origin", { origin: null }],
    ["the app's host", { host: "app.papertwig.com", origin: "https://app.papertwig.com" }],
  ])("refuses a post from %s", async (_, headers) => {
    const d = leaveDeps();
    const res = await handleLeave(post(form(TOKEN), headers), d);
    expect(res.status).toBe(404);
    expect(d.allow).not.toHaveBeenCalled();
    expect(d.leave).not.toHaveBeenCalled();
  });
});
