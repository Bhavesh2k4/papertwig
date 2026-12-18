import { type PagesSite, parsePagesUrl } from "@papertwig/core/pages-url";
import { importVoterKey, VOTE_ERRORS, voterCookieValue } from "@papertwig/core/vote";
import { hashVerifyToken } from "@papertwig/core/waitlist";
import { describe, expect, it, vi } from "vitest";
import { handleVote, type VoteDeps } from "./vote.ts";

const parsed = parsePagesUrl("https://{project}.papertwig.link");
if (!parsed) throw new Error("bad setting");
const site: PagesSite = parsed;
const HOST = "acme.papertwig.link";
const KEY = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
const VOTER = "0190a000-0000-7000-8000-000000000001";
const IDEA = "0190a000-0000-7000-8000-0000000000aa";

function deps(over: Partial<VoteDeps> = {}) {
  return {
    site,
    allow: vi.fn(async () => true),
    verify: vi.fn(async () => ({ ok: true as const })),
    voterKey: () => importVoterKey(KEY),
    asKnown: vi.fn<VoteDeps["asKnown"]>(async (i) => ({
      ok: true,
      state: i.vote ? "counted" : "removed",
      jobIds: ["job-1"],
    })),
    byEmail: vi.fn<VoteDeps["byEmail"]>(async () => ({
      ok: true,
      state: "check_email",
      jobId: "mail-1",
    })),
    enqueue: vi.fn(async () => {}),
    rebuild: vi.fn(async () => {}),
    ...over,
  } satisfies VoteDeps;
}

async function cookie(voterId = VOTER) {
  return `pt_voter=${await voterCookieValue(await importVoterKey(KEY), voterId)}`;
}

function post(body: unknown, headers: Record<string, string> = {}) {
  return new Request(`https://${HOST}/feedback/vote`, {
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

describe("a vote from a remembered browser", () => {
  it("counts at once for the cookie's voter, and sends the rebuild delayed", async () => {
    const d = deps();
    const res = await json(
      await handleVote(post({ ideaId: IDEA, vote: true }, { cookie: await cookie() }), d),
    );
    expect(res).toEqual({ status: 200, body: { ok: true, state: "counted" }, cache: "no-store" });
    expect(d.allow).toHaveBeenCalledWith("vote:203.0.113.9");
    expect(d.asKnown).toHaveBeenCalledWith({
      projectSlug: "acme",
      voterId: VOTER,
      ideaId: IDEA,
      vote: true,
    });
    expect(d.rebuild).toHaveBeenCalledWith(["job-1"]);
    expect(d.verify).not.toHaveBeenCalled();
    expect(d.byEmail).not.toHaveBeenCalled();
  });

  it("takes a vote back", async () => {
    const d = deps();
    const res = await json(
      await handleVote(post({ ideaId: IDEA, vote: false }, { cookie: await cookie() }), d),
    );
    expect(res.body).toEqual({ ok: true, state: "removed" });
  });

  it("refuses an idea that takes no votes", async () => {
    const d = deps({
      asKnown: vi.fn(async () => ({ ok: false as const, error: "closed" as const })),
    });
    const res = await json(
      await handleVote(post({ ideaId: IDEA, vote: true }, { cookie: await cookie() }), d),
    );
    expect(res).toMatchObject({ status: 403, body: { ok: false, message: VOTE_ERRORS.closed } });
    expect(d.rebuild).not.toHaveBeenCalled();
  });

  it("asks for the email again when the voter is not of this project, or the cookie is forged", async () => {
    const unknown = deps({
      asKnown: vi.fn(async () => ({ ok: false as const, error: "unknown_voter" as const })),
    });
    const a = await json(
      await handleVote(post({ ideaId: IDEA, vote: true }, { cookie: await cookie() }), unknown),
    );
    expect(a.body).toEqual({ ok: true, state: "need_email" });

    const forged = deps();
    const value = (await cookie()).replace(VOTER, "0190a000-0000-7000-8000-000000000002");
    const b = await json(
      await handleVote(post({ ideaId: IDEA, vote: true }, { cookie: value }), forged),
    );
    expect(b.body).toEqual({ ok: true, state: "need_email" });
    expect(forged.asKnown).not.toHaveBeenCalled();
  });
});

describe("a vote from any other browser", () => {
  it("asks for an email first, storing nothing", async () => {
    const d = deps();
    const res = await json(await handleVote(post({ ideaId: IDEA, vote: true }), d));
    expect(res.body).toEqual({ ok: true, state: "need_email" });
    expect(d.verify).not.toHaveBeenCalled();
    expect(d.byEmail).not.toHaveBeenCalled();
  });

  it("with an email: checks Turnstile, waits for a link to this host, and sends it", async () => {
    const d = deps();
    const body = { ideaId: IDEA, vote: true, email: "ana@example.com", turnstileToken: "tok" };
    const res = await json(await handleVote(post(body), d));
    expect(res.body).toEqual({ ok: true, state: "check_email" });
    expect(d.verify).toHaveBeenCalledWith("tok", "203.0.113.9", HOST);
    const input = vi.mocked(d.byEmail).mock.calls[0]?.[0];
    expect(input).toMatchObject({ projectSlug: "acme", ideaId: IDEA, email: "ana@example.com" });
    const url = new URL(input?.url ?? "");
    expect(`${url.origin}${url.pathname}`).toBe(`https://${HOST}/feedback/verify`);
    expect(input?.tokenHash).toBe(await hashVerifyToken(url.searchParams.get("token") ?? ""));
    expect(d.enqueue).toHaveBeenCalledWith("mail-1");
  });

  it("sends no new link when one went out a moment ago", async () => {
    const d = deps({
      byEmail: vi.fn(async () => ({ ok: true as const, state: "sent_already" as const })),
    });
    const body = { ideaId: IDEA, vote: true, email: "ana@example.com", turnstileToken: "tok" };
    expect((await json(await handleVote(post(body), d))).body).toEqual({
      ok: true,
      state: "sent_already",
    });
    expect(d.enqueue).not.toHaveBeenCalled();
  });

  it("refuses a failed human check; stores nothing for a filled honeypot", async () => {
    const body = { ideaId: IDEA, vote: true, email: "ana@example.com", turnstileToken: "tok" };
    const bot = deps({
      verify: vi.fn(async () => ({ ok: false as const, reason: "rejected" as const })),
    });
    expect(await json(await handleVote(post(body), bot))).toMatchObject({
      status: 403,
      body: { message: VOTE_ERRORS.human },
    });
    const trap = deps();
    const res = await json(await handleVote(post({ ...body, website: "spam" }), trap));
    expect(res.body).toEqual({ ok: true, state: "check_email" });
    expect(bot.byEmail).not.toHaveBeenCalled();
    expect(trap.byEmail).not.toHaveBeenCalled();
  });

  it("cannot take a vote back", async () => {
    const d = deps();
    const res = await json(await handleVote(post({ ideaId: IDEA, vote: false }), d));
    expect(res).toMatchObject({ status: 403, body: { message: VOTE_ERRORS.forgotten } });
    expect(d.byEmail).not.toHaveBeenCalled();
  });
});

describe("refusals before any work", () => {
  it("refuses another site, an unknown host and too many at once", async () => {
    const d = deps({ allow: vi.fn(async () => false) });
    const vote = { ideaId: IDEA, vote: true };
    expect((await handleVote(post(vote, { origin: "https://evil.example" }), d)).status).toBe(403);
    expect((await handleVote(post(vote, { host: "papertwig.link" }), d)).status).toBe(404);
    expect(await json(await handleVote(post(vote), d))).toMatchObject({
      status: 429,
      body: { message: VOTE_ERRORS.tooMany },
    });
    expect(d.asKnown).not.toHaveBeenCalled();
  });

  it("refuses a toggle, a bad email, unreadable or too big bodies", async () => {
    const d = deps();
    expect((await handleVote(post({ ideaId: IDEA, vote: "toggle" }), d)).status).toBe(400);
    expect(
      await json(await handleVote(post({ ideaId: IDEA, vote: true, email: "no" }), d)),
    ).toMatchObject({
      status: 400,
      body: { message: VOTE_ERRORS.email },
    });
    expect((await handleVote(post("{"), d)).status).toBe(400);
    expect(
      (await handleVote(post({ ideaId: IDEA, vote: true, website: "x".repeat(5000) }), d)).status,
    ).toBe(400);
    expect(d.byEmail).not.toHaveBeenCalled();
  });
});
