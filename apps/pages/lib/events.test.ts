import { FormDefinition } from "@papertwig/core";
import { EVENTS_BODY_BYTES } from "@papertwig/core/form-events";
import { type PagesSite, parsePagesUrl } from "@papertwig/core/pages-url";
import {
  importSelfVisitKey,
  SELF_COOKIE,
  selfCookieValue,
  signSelfLink,
} from "@papertwig/core/self-visit";
import { describe, expect, it, vi } from "vitest";
import {
  type EventsDeps,
  handleEvents,
  handleSelf,
  type LiveTarget,
  type WallTarget,
} from "./events.ts";

const parsed = parsePagesUrl("https://{project}.papertwig.link");
if (!parsed) throw new Error("bad setting");
const site: PagesSite = parsed;

const definition = FormDefinition.parse({
  layout: "steps",
  questions: [
    { id: "name", type: "short_text", label: "Name", required: false },
    { id: "why", type: "short_text", label: "Why", required: false },
  ],
});
const FORM = "0193b0a0-0000-7000-8000-000000000001";
const live: LiveTarget = { workspaceId: "ws_a", formId: FORM, definition };
const WALL = "0193b0a0-0000-7000-8000-0000000000aa";
const openWall: WallTarget = { workspaceId: "ws_a", wallId: WALL };
const key = await importSelfVisitKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(6))));
const otherKey = await importSelfVisitKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(1))));
const NOW = new Date("2026-12-14T12:00:00Z");

function deps(over: Partial<EventsDeps> = {}) {
  return {
    site,
    allow: vi.fn(async () => true),
    findLive: vi.fn(async (): Promise<LiveTarget | null> => live),
    findWall: vi.fn(async (): Promise<WallTarget | null> => openWall),
    key: vi.fn(async (): Promise<CryptoKey | null> => key),
    write: vi.fn(),
    ...over,
  } satisfies EventsDeps;
}

function post(
  body: unknown,
  {
    host = "acme.papertwig.link",
    origin = "https://acme.papertwig.link",
    cookie = null,
  }: Partial<Record<"host" | "origin" | "cookie", string | null>> = {},
) {
  const headers = new Headers({ "content-type": "application/json" });
  if (host) headers.set("host", host);
  if (origin) headers.set("origin", origin);
  if (cookie) headers.set("cookie", cookie);
  headers.set("cf-connecting-ip", "203.0.113.9");
  return new Request("https://acme.papertwig.link/api/events", {
    method: "POST",
    headers,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

describe("handleEvents", () => {
  it("writes a view for the live form, with ids from the host and form, never the body", async () => {
    const d = deps();
    const res = await handleEvents(post({ form: "apply", kind: "view" }), d);
    expect(res.status).toBe(204);
    expect(await res.text()).toBe("");
    expect(d.findLive).toHaveBeenCalledWith("acme", "apply");
    expect(d.allow).toHaveBeenCalledWith("events:203.0.113.9");
    expect(d.write).toHaveBeenCalledWith([
      { indexes: [FORM], blobs: ["ws_a", FORM, "view", "", "form"], doubles: [1] },
    ]);
  });

  it("writes one point per known question once, and drops unknown ones", async () => {
    const d = deps();
    await handleEvents(
      post({ form: "apply", kind: "seen", questions: ["name", "ghost", "why", "name"] }),
      d,
    );
    expect(d.write).toHaveBeenCalledWith([
      { indexes: [FORM], blobs: ["ws_a", FORM, "seen", "name", "form"], doubles: [1] },
      { indexes: [FORM], blobs: ["ws_a", FORM, "seen", "why", "form"], doubles: [1] },
    ]);
    const none = deps();
    await handleEvents(post({ form: "apply", kind: "passed", questions: ["ghost"] }), none);
    expect(none.write).not.toHaveBeenCalled();
  });

  it("answers 204 and writes nothing for anything refused", async () => {
    const cases: [string, Request, Partial<EventsDeps>][] = [
      [
        "another site",
        post({ form: "apply", kind: "view" }, { origin: "https://evil.example" }),
        {},
      ],
      ["no origin", post({ form: "apply", kind: "view" }, { origin: null }), {}],
      ["not a project host", post({ form: "apply", kind: "view" }, { host: "papertwig.link" }), {}],
      ["no host", post({ form: "apply", kind: "view" }, { host: null }), {}],
      ["a workspace in the body", post({ form: "apply", kind: "view", workspaceId: "ws_b" }), {}],
      ["complete from the browser", post({ form: "apply", kind: "complete" }), {}],
      ["bad json", post("{"), {}],
      [
        "no such form",
        post({ form: "apply", kind: "view" }),
        { findLive: vi.fn(async () => null) },
      ],
      [
        "over the rate limit",
        post({ form: "apply", kind: "view" }),
        { allow: vi.fn(async () => false) },
      ],
    ];
    for (const [name, req, over] of cases) {
      const d = deps(over);
      const res = await handleEvents(req, d);
      expect(res.status, name).toBe(204);
      expect(d.write, name).not.toHaveBeenCalled();
    }
  });

  it("refuses a body over the cap before parsing it", async () => {
    const d = deps();
    const big = JSON.stringify({ form: "apply", kind: "view", pad: "x".repeat(EVENTS_BODY_BYTES) });
    expect((await handleEvents(post(big), d)).status).toBe(204);
    expect(d.findLive).not.toHaveBeenCalled();
  });

  it("does not count the owner's own visit, and only with this workspace's cookie and key", async () => {
    const own = `${SELF_COOKIE}=${await selfCookieValue(key, "ws_a")}`;
    const d = deps();
    await handleEvents(post({ form: "apply", kind: "view" }, { cookie: `a=1; ${own}` }), d);
    expect(d.write).not.toHaveBeenCalled();

    for (const cookie of [
      `${SELF_COOKIE}=${await selfCookieValue(key, "ws_b")}`, // another workspace's
      `${SELF_COOKIE}=${await selfCookieValue(otherKey, "ws_a")}`, // another key's
      `${SELF_COOKIE}=forged`,
    ]) {
      const counted = deps();
      await handleEvents(post({ form: "apply", kind: "view" }, { cookie }), counted);
      expect(counted.write, cookie).toHaveBeenCalledTimes(1);
    }

    // Without SELF_VISIT_KEY every visit counts.
    const noKey = deps({ key: vi.fn(async () => null) });
    await handleEvents(post({ form: "apply", kind: "view" }, { cookie: own }), noKey);
    expect(noKey.write).toHaveBeenCalledTimes(1);
  });

  it("writes a wall's view, found from the host and its copy, never touching the form", async () => {
    const d = deps();
    expect((await handleEvents(post({ wall: "home", kind: "view" }), d)).status).toBe(204);
    expect(d.findWall).toHaveBeenCalledWith("acme.papertwig.link", "home");
    expect(d.findLive).not.toHaveBeenCalled();
    expect(d.write).toHaveBeenCalledWith([
      { indexes: [WALL], blobs: ["ws_a", WALL, "view", "", "wall"], doubles: [1] },
    ]);
  });

  it("counts nothing for a missing or locked wall, another site, the owner or another kind", async () => {
    const own = `${SELF_COOKIE}=${await selfCookieValue(key, "ws_a")}`;
    const cases: [string, Request, Partial<EventsDeps>][] = [
      [
        "missing or locked",
        post({ wall: "home", kind: "view" }),
        { findWall: vi.fn(async () => null) },
      ],
      [
        "another site",
        post({ wall: "home", kind: "view" }, { origin: "https://evil.example" }),
        {},
      ],
      ["the owner", post({ wall: "home", kind: "view" }, { cookie: own }), {}],
      ["not a view", post({ wall: "home", kind: "seen", questions: ["a"] }), {}],
      ["a bad slug", post({ wall: "../x", kind: "view" }), {}],
      ["both", post({ wall: "home", form: "apply", kind: "view" }), {}],
      ["a wall id in the body", post({ wall: "home", kind: "view", wallId: WALL }), {}],
    ];
    for (const [name, req, over] of cases) {
      const d = deps(over);
      expect((await handleEvents(req, d)).status, name).toBe(204);
      expect(d.write, name).not.toHaveBeenCalled();
    }
  });
});

function self(query: string, host = "acme.papertwig.link") {
  return new Request(`https://acme.papertwig.link/api/self?${query}`, {
    headers: { host },
  });
}

const selfDeps = (over: Partial<Parameters<typeof handleSelf>[1]> = {}) => ({
  site,
  findLive: vi.fn(async (): Promise<LiveTarget | null> => live),
  findWall: vi.fn(async (): Promise<WallTarget | null> => openWall),
  key: vi.fn(async (): Promise<CryptoKey | null> => key),
  now: () => NOW,
  ...over,
});

async function link(workspaceId = "ws_a", at = NOW, k = key) {
  const q = await signSelfLink(k, workspaceId, at);
  return `form=apply&expires=${q.expires}&sig=${q.sig}`;
}

describe("handleSelf", () => {
  it("sets the owner's cookie for the form's workspace and sends the browser to the form", async () => {
    const res = await handleSelf(self(await link()), selfDeps());
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/apply");
    expect(res.headers.get("cache-control")).toBe("no-store");
    const cookie = res.headers.get("set-cookie") ?? "";
    expect(cookie).toBe(
      `${SELF_COOKIE}=${await selfCookieValue(key, "ws_a")}; Path=/; Max-Age=31536000; SameSite=Lax; HttpOnly; Secure`,
    );
  });

  it("only redirects, without a cookie, for a bad, old or other workspace's link", async () => {
    const expired = await link("ws_a", new Date(NOW.getTime() - 10 * 60_000));
    for (const query of [
      await link("ws_b"),
      await link("ws_a", NOW, otherKey),
      expired,
      "form=apply",
      "form=apply&expires=1&sig=x",
    ]) {
      const res = await handleSelf(self(query), selfDeps());
      expect(res.status, query).toBe(303);
      expect(res.headers.get("location")).toBe("/apply");
      expect(res.headers.get("set-cookie"), query).toBeNull();
    }
    const noForm = await handleSelf(
      self(await link()),
      selfDeps({ findLive: vi.fn(async () => null) }),
    );
    expect(noForm.headers.get("set-cookie")).toBeNull();
    const noKey = await handleSelf(self(await link()), selfDeps({ key: vi.fn(async () => null) }));
    expect(noKey.headers.get("set-cookie")).toBeNull();
  });

  it("never redirects off this host, and 404s a bad form or host", async () => {
    for (const form of ["https://evil.example", "//evil.example", "../x", "", "A"]) {
      const res = await handleSelf(self(`form=${encodeURIComponent(form)}`), selfDeps());
      expect(res.status, form).toBe(404);
      expect(res.headers.get("location")).toBeNull();
    }
    const res = await handleSelf(self(await link(), "papertwig.link"), selfDeps());
    expect(res.status).toBe(404);
  });

  it("does the same for a wall: the cookie for its workspace, then the wall's address", async () => {
    const q = await signSelfLink(key, "ws_a", NOW);
    const d = selfDeps();
    const res = await handleSelf(self(`wall=home&expires=${q.expires}&sig=${q.sig}`), d);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/testimonials/home");
    expect(d.findWall).toHaveBeenCalledWith("acme.papertwig.link", "home");
    expect(d.findLive).not.toHaveBeenCalled();
    expect(res.headers.get("set-cookie")).toContain(await selfCookieValue(key, "ws_a"));

    const locked = await handleSelf(
      self(`wall=home&expires=${q.expires}&sig=${q.sig}`),
      selfDeps({ findWall: vi.fn(async () => null) }),
    );
    expect(locked.headers.get("location")).toBe("/testimonials/home");
    expect(locked.headers.get("set-cookie")).toBeNull();
    const bad = await handleSelf(self(`wall=${encodeURIComponent("//evil.example")}`), selfDeps());
    expect(bad.status).toBe(404);
  });
});
