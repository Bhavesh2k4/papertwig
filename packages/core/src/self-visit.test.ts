import { describe, expect, it } from "vitest";
import { importFileLinkKey, signFileLink } from "./file-link.ts";
import {
  checkSelfLink,
  importSelfVisitKey,
  isSelfCookie,
  SELF_LINK_SECONDS,
  selfCookieValue,
  signSelfLink,
} from "./self-visit.ts";

const KEY_A = btoa(String.fromCharCode(...new Uint8Array(32).fill(3)));
const KEY_B = btoa(String.fromCharCode(...new Uint8Array(32).fill(4)));
const WS = "ws_one";
const OTHER = "ws_two";
const now = new Date("2026-12-14T12:00:00Z");
const later = (s: number) => new Date(now.getTime() + s * 1000);

async function signed(workspaceId = WS) {
  const key = await importSelfVisitKey(KEY_A);
  const q = await signSelfLink(key, workspaceId, now);
  return { key, query: { expires: String(q.expires), sig: q.sig } };
}

describe("self-visit links", () => {
  it("work for their own workspace until they expire", async () => {
    const { key, query } = await signed();
    expect(await checkSelfLink(key, WS, query, now)).toBe(true);
    expect(await checkSelfLink(key, WS, query, later(SELF_LINK_SECONDS))).toBe(true);
    expect(await checkSelfLink(key, WS, query, later(SELF_LINK_SECONDS + 1))).toBe(false);
  });

  it("do not work for another workspace", async () => {
    const { key, query } = await signed();
    expect(await checkSelfLink(key, OTHER, query, now)).toBe(false);
  });

  it("refuse a changed expiry, a changed or missing signature, or another key", async () => {
    const { key, query } = await signed();
    const longer = String(Number(query.expires) + 3600);
    expect(await checkSelfLink(key, WS, { ...query, expires: longer }, now)).toBe(false);
    const flipped = `${query.sig.slice(0, -1)}${query.sig.endsWith("A") ? "B" : "A"}`;
    expect(await checkSelfLink(key, WS, { ...query, sig: flipped }, now)).toBe(false);
    expect(await checkSelfLink(key, WS, { ...query, sig: null }, now)).toBe(false);
    expect(await checkSelfLink(key, WS, { ...query, expires: null }, now)).toBe(false);
    expect(await checkSelfLink(key, WS, { ...query, expires: "1e12" }, now)).toBe(false);
    expect(await checkSelfLink(key, WS, { ...query, sig: "not base64" }, now)).toBe(false);
    const other = await importSelfVisitKey(KEY_B);
    expect(await checkSelfLink(other, WS, query, now)).toBe(false);
  });

  it("are not file links: a file link's signature never works here", async () => {
    const fileKey = await importFileLinkKey(KEY_A);
    const f = await signFileLink(fileKey, WS, now);
    const key = await importSelfVisitKey(KEY_A);
    const query = { expires: String(f.expires), sig: f.sig };
    expect(await checkSelfLink(key, WS, query, now)).toBe(false);
  });
});

describe("self-visit cookie", () => {
  it("is valid only for its own workspace and key", async () => {
    const key = await importSelfVisitKey(KEY_A);
    const value = await selfCookieValue(key, WS);
    expect(await isSelfCookie(key, WS, value)).toBe(true);
    expect(await isSelfCookie(key, OTHER, value)).toBe(false);
    expect(await isSelfCookie(await importSelfVisitKey(KEY_B), WS, value)).toBe(false);
  });

  it("is not a link signature, and nothing or junk is no cookie", async () => {
    const { key, query } = await signed();
    expect(await isSelfCookie(key, WS, query.sig)).toBe(false);
    expect(await isSelfCookie(key, WS, undefined)).toBe(false);
    expect(await isSelfCookie(key, WS, "")).toBe(false);
    expect(await isSelfCookie(key, WS, "x".repeat(43))).toBe(false);
  });

  it("needs a 32-byte key and names the variable when it is wrong", async () => {
    await expect(importSelfVisitKey("")).rejects.toThrow("SELF_VISIT_KEY");
    await expect(importSelfVisitKey(btoa("short"))).rejects.toThrow("SELF_VISIT_KEY");
    await expect(importSelfVisitKey("%%%")).rejects.toThrow("SELF_VISIT_KEY");
  });
});
