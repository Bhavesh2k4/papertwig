import { describe, expect, it } from "vitest";
import { importSelfVisitKey, selfCookieValue } from "./self-visit.ts";
import {
  importVoterKey,
  parseRebuildSeconds,
  readVoterCookie,
  VoteBody,
  voterCookieValue,
} from "./vote.ts";

const KEY_A = btoa(String.fromCharCode(...new Uint8Array(32).fill(5)));
const KEY_B = btoa(String.fromCharCode(...new Uint8Array(32).fill(6)));
const VOTER = "0190a000-0000-7000-8000-000000000001";
const OTHER = "0190a000-0000-7000-8000-000000000002";

describe("voter cookie", () => {
  it("reads back the voter it was signed for", async () => {
    const key = await importVoterKey(KEY_A);
    expect(await readVoterCookie(key, await voterCookieValue(key, VOTER))).toBe(VOTER);
  });

  it("refuses another key, another voter, a changed or malformed value", async () => {
    const key = await importVoterKey(KEY_A);
    const value = await voterCookieValue(key, VOTER);
    const sig = value.split(".")[1];
    expect(await readVoterCookie(await importVoterKey(KEY_B), value)).toBeNull();
    expect(await readVoterCookie(key, `${OTHER}.${sig}`)).toBeNull();
    expect(await readVoterCookie(key, `${value}x`)).toBeNull();
    expect(await readVoterCookie(key, `${value}.extra`)).toBeNull();
    expect(await readVoterCookie(key, VOTER)).toBeNull();
    expect(await readVoterCookie(key, `not-a-uuid.${sig}`)).toBeNull();
    expect(await readVoterCookie(key, "")).toBeNull();
    expect(await readVoterCookie(key, undefined)).toBeNull();
  });

  it("is not another signed cookie's value under the same key", async () => {
    const raw = KEY_A;
    const selfValue = await selfCookieValue(await importSelfVisitKey(raw), VOTER);
    expect(await readVoterCookie(await importVoterKey(raw), `${VOTER}.${selfValue}`)).toBeNull();
  });

  it("needs a 32-byte key", async () => {
    await expect(importVoterKey(btoa("short"))).rejects.toThrow("VOTER_KEY");
  });
});

describe("VoteBody", () => {
  const ideaId = "0190a000-0000-7000-8000-0000000000aa";

  it("takes a vote or an unvote, the email only when given", () => {
    expect(VoteBody.parse({ ideaId, vote: true })).toEqual({ ideaId, vote: true });
    expect(VoteBody.parse({ ideaId, vote: false }).vote).toBe(false);
    expect(VoteBody.parse({ ideaId, vote: true, email: "  Ada@Example.test " }).email).toBe(
      "Ada@Example.test",
    );
  });

  it("refuses a missing state, a bad idea id or a bad email", () => {
    expect(VoteBody.safeParse({ ideaId }).success).toBe(false);
    expect(VoteBody.safeParse({ ideaId, vote: "toggle" }).success).toBe(false);
    expect(VoteBody.safeParse({ ideaId: "1", vote: true }).success).toBe(false);
    expect(VoteBody.safeParse({ ideaId, vote: true, email: "nope" }).success).toBe(false);
    expect(
      VoteBody.safeParse({ ideaId, vote: true, email: `${"a".repeat(250)}@x.io` }).success,
    ).toBe(false);
  });
});

describe("parseRebuildSeconds", () => {
  it("takes whole seconds up to 480", () => {
    expect(parseRebuildSeconds("300")).toBe(300);
    expect(parseRebuildSeconds("0")).toBe(0);
    expect(parseRebuildSeconds("480")).toBe(480);
  });

  it("refuses anything else", () => {
    for (const raw of [undefined, "", "481", "3600", "-1", "1.5", "5m", " 300"]) {
      expect(parseRebuildSeconds(raw)).toBeNull();
    }
  });
});
