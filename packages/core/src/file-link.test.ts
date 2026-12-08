import { describe, expect, it } from "vitest";
import { checkFileLink, FILE_LINK_SECONDS, importFileLinkKey, signFileLink } from "./file-link.ts";

const KEY_A = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
const KEY_B = btoa(String.fromCharCode(...new Uint8Array(32).fill(8)));
const ID = "0193b0a0-0000-7000-8000-000000000001";
const OTHER = "0193b0a0-0000-7000-8000-000000000002";
const now = new Date("2026-12-08T12:00:00Z");
const later = (s: number) => new Date(now.getTime() + s * 1000);

async function signed() {
  const key = await importFileLinkKey(KEY_A);
  const q = await signFileLink(key, ID, now);
  return { key, query: { expires: String(q.expires), sig: q.sig } };
}

describe("file links", () => {
  it("open their own upload until they expire", async () => {
    const { key, query } = await signed();
    expect(await checkFileLink(key, ID, query, now)).toBe(true);
    expect(await checkFileLink(key, ID, query, later(FILE_LINK_SECONDS))).toBe(true);
    expect(await checkFileLink(key, ID, query, later(FILE_LINK_SECONDS + 1))).toBe(false);
  });

  it("do not open another upload", async () => {
    const { key, query } = await signed();
    expect(await checkFileLink(key, OTHER, query, now)).toBe(false);
  });

  it("refuse a changed expiry, a changed signature or another key", async () => {
    const { key, query } = await signed();
    const longer = { ...query, expires: String(Number(query.expires) + 3600) };
    expect(await checkFileLink(key, ID, longer, now)).toBe(false);
    const flipped = query.sig.startsWith("A") ? `B${query.sig.slice(1)}` : `A${query.sig.slice(1)}`;
    expect(await checkFileLink(key, ID, { ...query, sig: flipped }, now)).toBe(false);
    const other = await importFileLinkKey(KEY_B);
    expect(await checkFileLink(other, ID, query, now)).toBe(false);
  });

  it("refuse missing or malformed parts without throwing", async () => {
    const { key, query } = await signed();
    for (const q of [
      { expires: null, sig: query.sig },
      { expires: query.expires, sig: null },
      { expires: "1e12", sig: query.sig },
      { expires: "-1", sig: query.sig },
      { expires: query.expires, sig: `${query.sig}=` },
      { expires: query.expires, sig: "!!!" },
    ]) {
      expect(await checkFileLink(key, ID, q, now)).toBe(false);
    }
  });

  it("need a 32-byte key", async () => {
    await expect(importFileLinkKey(btoa("short"))).rejects.toThrow(/32 bytes/);
    await expect(importFileLinkKey("not base64!")).rejects.toThrow(/32 bytes/);
  });
});
