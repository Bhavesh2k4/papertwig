import { describe, expect, it } from "vitest";
import {
  CloudflareError,
  cloudflareHostnames,
  isLive,
  lookupTxt,
  readCustomHost,
  writeCustomHost,
} from "./custom-hostnames.ts";

type Call = { url: string; method: string; body: unknown; auth: string | null };

function fakeFetch(reply: (call: Call) => { status: number; body: unknown }) {
  const calls: Call[] = [];
  const fn = (async (input: string | URL | Request, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    const call = {
      url: String(input),
      method: init?.method ?? "GET",
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
      auth: headers.get("authorization"),
    };
    calls.push(call);
    const r = reply(call);
    return new Response(JSON.stringify(r.body), { status: r.status });
  }) as typeof fetch;
  return { fn, calls };
}

const raw = {
  id: "ch_1",
  hostname: "forms.example.com",
  status: "pending",
  ssl: { status: "pending_validation", validation_errors: [{ message: "no CNAME yet" }] },
  verification_errors: ["custom hostname does not CNAME to this zone."],
};
const ok = (result: unknown) => ({ status: 200, body: { success: true, errors: [], result } });

describe("cloudflareHostnames", () => {
  it("creates with HTTP validation and reads the result", async () => {
    const f = fakeFetch(() => ok(raw));
    const api = cloudflareHostnames({ token: "t0k", zoneId: "z1", fetchFn: f.fn });
    const h = await api.create("forms.example.com");
    expect(f.calls[0]).toEqual({
      url: "https://api.cloudflare.com/client/v4/zones/z1/custom_hostnames",
      method: "POST",
      body: {
        hostname: "forms.example.com",
        ssl: { method: "http", type: "dv", settings: { min_tls_version: "1.2" } },
      },
      auth: "Bearer t0k",
    });
    expect(h).toEqual({
      id: "ch_1",
      hostname: "forms.example.com",
      status: "pending",
      sslStatus: "pending_validation",
      errors: ["custom hostname does not CNAME to this zone.", "no CNAME yet"],
    });
    expect(isLive(h)).toBe(false);
    expect(isLive({ ...h, status: "active", sslStatus: "active" })).toBe(true);
  });

  it("finds by exact name only", async () => {
    const f = fakeFetch(() => ok([{ ...raw, hostname: "a.forms.example.com" }, raw]));
    const api = cloudflareHostnames({ token: "t", zoneId: "z", fetchFn: f.fn });
    expect((await api.find("forms.example.com"))?.id).toBe("ch_1");
    expect(f.calls[0]?.url).toContain("?hostname=forms.example.com");
    const none = cloudflareHostnames({
      token: "t",
      zoneId: "z",
      fetchFn: fakeFetch(() => ok([])).fn,
    });
    expect(await none.find("forms.example.com")).toBeNull();
  });

  it("answers null for a hostname Cloudflare does not have, and removing it succeeds", async () => {
    const f = fakeFetch(() => ({
      status: 404,
      body: { success: false, errors: [{ code: 1436, message: "not found" }], result: null },
    }));
    const api = cloudflareHostnames({ token: "t", zoneId: "z", fetchFn: f.fn });
    expect(await api.get("ch_1")).toBeNull();
    expect(await api.retry("ch_1")).toBeNull();
    await expect(api.remove("ch_1")).resolves.toBeUndefined();
    expect(f.calls.map((c) => c.method)).toEqual(["GET", "PATCH", "DELETE"]);
  });

  it("throws Cloudflare's codes, never the token", async () => {
    const f = fakeFetch(() => ({
      status: 409,
      body: { success: false, errors: [{ code: 1406, message: "duplicate" }], result: null },
    }));
    const api = cloudflareHostnames({ token: "secret-token", zoneId: "z", fetchFn: f.fn });
    const err = await api.create("forms.example.com").catch((e: unknown) => e);
    expect(err).toBeInstanceOf(CloudflareError);
    expect((err as CloudflareError).message).toBe("cloudflare_409_1406");
    expect(String(err)).not.toContain("secret-token");
  });

  it("throws on a reply that is not Cloudflare's envelope", async () => {
    const api = cloudflareHostnames({
      token: "t",
      zoneId: "z",
      fetchFn: (async () => new Response("<html>", { status: 502 })) as typeof fetch,
    });
    await expect(api.get("x")).rejects.toThrow("cloudflare_502");
  });
});

describe("lookupTxt", () => {
  const dns = (body: unknown, status = 200) =>
    (async () => new Response(JSON.stringify(body), { status })) as typeof fetch;

  it("returns the TXT strings without quotes, joining split ones", async () => {
    const txt = await lookupTxt(
      "_papertwig.forms.example.com",
      dns({
        Status: 0,
        Answer: [
          { type: 16, data: '"papertwig-verify=abc"' },
          { type: 16, data: '"v=spf1 " "-all"' },
          { type: 5, data: "elsewhere.example.com." },
        ],
      }),
    );
    expect(txt).toEqual(["papertwig-verify=abc", "v=spf1 -all"]);
  });

  it("is empty when the name does not exist, null when the lookup failed", async () => {
    expect(await lookupTxt("x", dns({ Status: 3 }))).toEqual([]);
    expect(await lookupTxt("x", dns({ Status: 2 }))).toBeNull();
    expect(await lookupTxt("x", dns({}, 500))).toBeNull();
    expect(
      await lookupTxt("x", (async () => {
        throw new Error("down");
      }) as typeof fetch),
    ).toBeNull();
  });
});

describe("custom host list", () => {
  it("stores the project slug under the host", async () => {
    const map = new Map<string, string>();
    const kv = {
      get: async (k: string) => map.get(k) ?? null,
      put: async (k: string, v: string) => void map.set(k, v),
      delete: async (k: string) => void map.delete(k),
    };
    await writeCustomHost(kv, "forms.example.com", "acme");
    expect(map.get("custom-host/forms.example.com")).toBe("acme");
    expect(await readCustomHost(kv, "forms.example.com")).toBe("acme");
    expect(await readCustomHost(kv, "other.example.com")).toBeNull();
  });
});
