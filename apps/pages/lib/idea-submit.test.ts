import { IDEA_ERRORS, SUBMIT_IDEA_BODY_BYTES } from "@papertwig/core/feedback";
import { type PagesSite, parsePagesUrl } from "@papertwig/core/pages-url";
import { describe, expect, it, vi } from "vitest";
import { handleIdeaSubmit, type IdeaSubmitDeps } from "./idea-submit.ts";

const parsed = parsePagesUrl("https://{project}.papertwig.link");
if (!parsed) throw new Error("bad setting");
const site: PagesSite = parsed;
const HOST = "acme.papertwig.link";

const idea = {
  title: "Dark mode",
  details: "",
  email: "ana@example.com",
  turnstileToken: "tok",
  website: "",
};

function deps(over: Partial<IdeaSubmitDeps> = {}) {
  const d = {
    site,
    allow: vi.fn(async () => true),
    verify: vi.fn(async () => ({ ok: true as const })),
    store: vi.fn(async () => ({ ok: true as const, ideaId: "i", webhookJobIds: ["hook-1"] })),
    enqueue: vi.fn(async () => {}),
    ...over,
  };
  return d;
}

function post(body: unknown, headers: Record<string, string> = {}) {
  return new Request(`https://${HOST}/feedback/submit`, {
    method: "POST",
    headers: {
      host: HOST,
      origin: `https://${HOST}`,
      "content-type": "application/json",
      "cf-connecting-ip": "203.0.113.9",
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

async function json(res: Response) {
  return { status: res.status, body: await res.json(), cache: res.headers.get("cache-control") };
}

describe("a visitor's idea", () => {
  it("is stored for the host's project after the human check, and never cached", async () => {
    const d = deps();
    expect(await json(await handleIdeaSubmit(post(idea), d))).toEqual({
      status: 201,
      body: { ok: true },
      cache: "no-store",
    });
    expect(d.allow).toHaveBeenCalledWith("idea:203.0.113.9");
    expect(d.verify).toHaveBeenCalledWith("tok", "203.0.113.9", HOST);
    expect(d.enqueue).toHaveBeenCalledWith("hook-1");
    expect(d.store).toHaveBeenCalledWith("acme", {
      ...idea,
      categoryId: null,
      name: "",
    });
  });

  it("refuses another site, an unknown host and too many at once, before reading the body", async () => {
    const d = deps({ allow: vi.fn(async () => false) });
    expect((await handleIdeaSubmit(post(idea, { origin: "https://evil.example" }), d)).status).toBe(
      403,
    );
    expect((await handleIdeaSubmit(post(idea, { host: "papertwig.link" }), d)).status).toBe(404);
    const limited = await json(await handleIdeaSubmit(post(idea), d));
    expect(limited).toMatchObject({ status: 429, body: { message: IDEA_ERRORS.tooMany } });
    expect(d.verify).not.toHaveBeenCalled();
    expect(d.store).not.toHaveBeenCalled();
  });

  it("says which fields are wrong, and refuses an unreadable or too big body", async () => {
    const d = deps();
    const bad = await json(await handleIdeaSubmit(post({ ...idea, title: "x", email: "no" }), d));
    expect(bad).toMatchObject({
      status: 400,
      body: { ok: false, problems: { title: IDEA_ERRORS.title, email: IDEA_ERRORS.email } },
    });
    expect((await handleIdeaSubmit(post("{nope"), d)).status).toBe(400);
    const big = post({ ...idea, details: "x".repeat(SUBMIT_IDEA_BODY_BYTES) });
    expect((await handleIdeaSubmit(big, d)).status).toBe(413);
    expect(d.verify).not.toHaveBeenCalled();
  });

  it("stores nothing without a passed human check, or with the honeypot filled", async () => {
    const failed = deps({
      verify: vi.fn(async () => ({ ok: false, reason: "rejected" }) as const),
    });
    const res = await json(await handleIdeaSubmit(post(idea), failed));
    expect(res).toMatchObject({ status: 403, body: { message: IDEA_ERRORS.human } });
    const bot = deps();
    // A bot sees success.
    expect((await handleIdeaSubmit(post({ ...idea, website: "spam" }), bot)).status).toBe(201);
    expect(failed.store).not.toHaveBeenCalled();
    expect(bot.store).not.toHaveBeenCalled();
  });

  it("says the board takes no ideas when it is closed or missing", async () => {
    const closed = deps({
      store: vi.fn(async () => ({ ok: false as const, error: "closed" as const })),
    });
    expect(await json(await handleIdeaSubmit(post(idea), closed))).toMatchObject({
      status: 403,
      body: { message: IDEA_ERRORS.closed },
    });
    const missing = deps({
      store: vi.fn(async () => ({ ok: false as const, error: "not_found" as const })),
    });
    expect((await handleIdeaSubmit(post(idea), missing)).status).toBe(404);
  });
});
