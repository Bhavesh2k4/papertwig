import { COMMENT_ERRORS, COMMENT_MAX } from "@papertwig/core/comment";
import { type PagesSite, parsePagesUrl } from "@papertwig/core/pages-url";
import { importVoterKey, voterCookieValue } from "@papertwig/core/vote";
import { describe, expect, it, vi } from "vitest";
import { type CommentDeps, handleComment } from "./comment.ts";

const parsed = parsePagesUrl("https://{project}.papertwig.link");
if (!parsed) throw new Error("bad setting");
const site: PagesSite = parsed;
const HOST = "acme.papertwig.link";
const KEY = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
const VOTER = "0190a000-0000-7000-8000-000000000001";
const IDEA = "0190a000-0000-7000-8000-0000000000aa";
const POSTED = {
  id: "0190a000-0000-7000-8000-0000000000c1",
  createdAt: "2026-12-22T00:00:00.000Z",
};

function deps(over: Partial<CommentDeps> = {}) {
  return {
    site,
    allow: vi.fn(async () => true),
    verify: vi.fn(async () => ({ ok: true as const })),
    voterKey: () => importVoterKey(KEY),
    asKnown: vi.fn<CommentDeps["asKnown"]>(async () => ({
      ok: true,
      comment: POSTED,
      jobIds: ["job-1"],
      webhookJobIds: ["hook-1"],
    })),
    byEmail: vi.fn<CommentDeps["byEmail"]>(async () => ({
      ok: true,
      state: "check_email",
      comment: POSTED,
      jobId: "mail-1",
    })),
    enqueue: vi.fn(async () => {}),
    rebuild: vi.fn(async () => {}),
    ...over,
  } satisfies CommentDeps;
}

async function cookie(voterId = VOTER) {
  return `pt_voter=${await voterCookieValue(await importVoterKey(KEY), voterId)}`;
}

function post(body: unknown, headers: Record<string, string> = {}) {
  return new Request(`https://${HOST}/feedback/comment`, {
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
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

describe("a comment from a remembered browser", () => {
  it("is posted at once, tidied, with the rebuild sent delayed and no Turnstile", async () => {
    const d = deps();
    const res = await json(
      await handleComment(
        post(
          { ideaId: IDEA, body: "  Yes\r\n\r\n\r\n\r\nplease  ", name: " Ana " },
          { cookie: await cookie() },
        ),
        d,
      ),
    );
    expect(res).toEqual({ status: 200, body: { ok: true, state: "posted", comment: POSTED } });
    expect(d.allow).toHaveBeenCalledWith("comment:203.0.113.9");
    expect(d.asKnown).toHaveBeenCalledWith({
      projectSlug: "acme",
      voterId: VOTER,
      ideaId: IDEA,
      body: "Yes\n\nplease",
      name: "Ana",
    });
    expect(d.rebuild).toHaveBeenCalledWith(["job-1"]);
    // Its webhooks go now, not with the delayed rebuild (slice 10).
    expect(d.enqueue).toHaveBeenCalledWith("hook-1");
    expect(d.verify).not.toHaveBeenCalled();
  });

  it("asks for the email when the cookie's voter is unknown here", async () => {
    const d = deps({
      asKnown: vi.fn(async () => ({ ok: false as const, error: "unknown_voter" as const })),
    });
    const res = await json(
      await handleComment(post({ ideaId: IDEA, body: "Hi" }, { cookie: await cookie() }), d),
    );
    expect(res.body).toEqual({ ok: true, state: "need_email" });
  });
});

describe("a comment from a browser not remembered", () => {
  it("asks for the email, then checks Turnstile and sends the link", async () => {
    const d = deps();
    expect((await json(await handleComment(post({ ideaId: IDEA, body: "Hi" }), d))).body).toEqual({
      ok: true,
      state: "need_email",
    });
    const res = await json(
      await handleComment(
        post({ ideaId: IDEA, body: "Hi", email: "ana@example.test", turnstileToken: "t" }),
        d,
      ),
    );
    expect(res.body).toEqual({ ok: true, state: "check_email", comment: POSTED });
    expect(d.verify).toHaveBeenCalledWith("t", "203.0.113.9", HOST);
    const sent = vi.mocked(d.byEmail).mock.calls[0]?.[0];
    expect(sent?.url).toMatch(/^https:\/\/acme\.papertwig\.link\/feedback\/verify\?token=/);
    expect(d.enqueue).toHaveBeenCalledWith("mail-1");
  });

  it("refuses a failed check; a filled honeypot stores nothing", async () => {
    const human = deps({
      verify: vi.fn(async () => ({ ok: false as const, reason: "rejected" as const })),
    });
    const body = { ideaId: IDEA, body: "Hi", email: "ana@example.test", turnstileToken: "t" };
    expect((await json(await handleComment(post(body), human))).status).toBe(403);
    const bot = deps();
    const res = await json(await handleComment(post({ ...body, website: "spam" }), bot));
    expect(res.body).toEqual({ ok: true, state: "check_email" });
    expect(bot.byEmail).not.toHaveBeenCalled();
  });
});

describe("refusals", () => {
  it("another origin, too many, an empty or too long comment, a bad email", async () => {
    const d = deps();
    expect(
      (await handleComment(post({ ideaId: IDEA, body: "Hi" }, { origin: "https://evil.test" }), d))
        .status,
    ).toBe(403);
    const busy = deps({ allow: vi.fn(async () => false) });
    expect(
      (await json(await handleComment(post({ ideaId: IDEA, body: "Hi" }), busy))).body.message,
    ).toBe(COMMENT_ERRORS.tooMany);
    for (const body of ["   ", "x".repeat(COMMENT_MAX + 1)]) {
      const res = await json(await handleComment(post({ ideaId: IDEA, body }), d));
      expect(res).toEqual({
        status: 400,
        body: { ok: false, message: COMMENT_ERRORS.body, problems: { body: COMMENT_ERRORS.body } },
      });
    }
    const email = await json(
      await handleComment(post({ ideaId: IDEA, body: "Hi", email: "nope" }), d),
    );
    expect(email.body.problems).toEqual({ email: COMMENT_ERRORS.email });
    expect((await handleComment(post("{"), d)).status).toBe(400);
    expect(d.asKnown).not.toHaveBeenCalled();
    expect(d.byEmail).not.toHaveBeenCalled();
  });

  it("a closed board or an idea not on it", async () => {
    const d = deps({
      byEmail: vi.fn(async () => ({ ok: false as const, error: "closed" as const })),
    });
    const res = await json(
      await handleComment(
        post({ ideaId: IDEA, body: "Hi", email: "a@example.test", turnstileToken: "t" }),
        d,
      ),
    );
    expect(res).toEqual({ status: 403, body: { ok: false, message: COMMENT_ERRORS.closed } });
  });
});
