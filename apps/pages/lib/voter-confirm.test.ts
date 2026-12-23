import { readCookie } from "@papertwig/core/form-access";
import { type PagesSite, parsePagesUrl } from "@papertwig/core/pages-url";
import { importVoterKey, readVoterCookie } from "@papertwig/core/vote";
import { hashVerifyToken, newVerifyToken } from "@papertwig/core/waitlist";
import { describe, expect, it, vi } from "vitest";
import { handleVoterConfirm, type VoterConfirmDeps } from "./voter-confirm.ts";

const parsed = parsePagesUrl("https://{project}.papertwig.link");
if (!parsed) throw new Error("bad setting");
const site: PagesSite = parsed;
const HOST = "acme.papertwig.link";
const KEY = btoa(String.fromCharCode(...new Uint8Array(32).fill(8)));
const VOTER = "0190a000-0000-7000-8000-000000000001";
const TOKEN = newVerifyToken();

function deps(over: Partial<VoterConfirmDeps> = {}) {
  return {
    site,
    allow: vi.fn(async () => true),
    voterKey: () => importVoterKey(KEY),
    confirm: vi.fn<VoterConfirmDeps["confirm"]>(async () => ({
      voterId: VOTER,
      jobIds: ["job-1"],
      webhookJobIds: ["hook-1"],
      commentIdeaId: null,
    })),
    rebuild: vi.fn(async () => {}),
    enqueue: vi.fn(async () => {}),
    ...over,
  } satisfies VoterConfirmDeps;
}

function post(token: string, headers: Record<string, string> = {}) {
  return new Request(`https://${HOST}/feedback/verify/confirm`, {
    method: "POST",
    headers: {
      host: HOST,
      origin: `https://${HOST}`,
      "content-type": "application/x-www-form-urlencoded",
      "cf-connecting-ip": "203.0.113.9",
      ...headers,
    },
    body: new URLSearchParams({ token }).toString(),
  });
}

describe("confirming a vote's link", () => {
  it("confirms by the token's hash, remembers the browser and goes back to the board", async () => {
    const d = deps();
    const res = await handleVoterConfirm(post(TOKEN), d);
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("/feedback?voted=1");
    expect(d.confirm).toHaveBeenCalledWith("acme", await hashVerifyToken(TOKEN));
    expect(d.rebuild).toHaveBeenCalledWith(["job-1"]);
    expect(d.enqueue).toHaveBeenCalledWith("hook-1");
    const set = res.headers.get("set-cookie") ?? "";
    expect(set).toMatch(/HttpOnly/);
    expect(set).toMatch(/Secure/);
    expect(set).not.toMatch(/Domain=/i);
    const value = readCookie(set.split(";")[0], "pt_voter");
    expect(await readVoterCookie(await importVoterKey(KEY), value)).toBe(VOTER);
  });

  it("goes to the idea of the newest comment it posted (slice 4)", async () => {
    const idea = "0190a000-0000-7000-8000-0000000000aa";
    const d = deps({
      confirm: vi.fn(async () => ({
        voterId: VOTER,
        jobIds: [],
        webhookJobIds: [],
        commentIdeaId: idea,
      })),
    });
    const res = await handleVoterConfirm(post(TOKEN), d);
    expect(res.headers.get("location")).toBe(`/feedback/${idea}?commented=1`);
    expect(res.headers.get("set-cookie")).toMatch(/pt_voter=/);
  });

  it("an expired or replaced link goes back to its page, with no cookie", async () => {
    const d = deps({ confirm: vi.fn(async () => null) });
    const res = await handleVoterConfirm(post(TOKEN), d);
    expect(res.headers.get("location")).toBe(`/feedback/verify?token=${TOKEN}&status=failed`);
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(d.rebuild).not.toHaveBeenCalled();
  });

  it("refuses another site and unknown hosts; a malformed token or too many tries confirm nothing", async () => {
    const d = deps();
    expect(
      (await handleVoterConfirm(post(TOKEN, { origin: "https://evil.example" }), d)).status,
    ).toBe(404);
    expect((await handleVoterConfirm(post(TOKEN, { host: "papertwig.link" }), d)).status).toBe(404);
    const bad = await handleVoterConfirm(post("short"), d);
    expect(bad.headers.get("location")).toBe("/feedback/verify?status=invalid");
    const busy = await handleVoterConfirm(post(TOKEN), deps({ allow: vi.fn(async () => false) }));
    expect(busy.headers.get("location")).toBe(`/feedback/verify?token=${TOKEN}&status=busy`);
    expect(d.confirm).not.toHaveBeenCalled();
  });
});
