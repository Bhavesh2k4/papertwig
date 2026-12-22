import { describe, expect, it } from "vitest";
import { hasUnread, parseLatest, readSeen, seenKey, writeSeen } from "./launcher";

describe("parseLatest", () => {
  it("reads a date or null, and nothing else", () => {
    expect(parseLatest({ latest: "2026-12-20T10:00:00.000Z" })).toBe("2026-12-20T10:00:00.000Z");
    expect(parseLatest({ latest: null })).toBeNull();
    for (const bad of [null, "x", {}, { latest: 5 }, { latest: "soon" }]) {
      expect(parseLatest(bad), JSON.stringify(bad)).toBeUndefined();
    }
  });
});

describe("hasUnread", () => {
  const post = "2026-12-20T10:00:00.000Z";

  it("shows the dot to a visitor who has never looked", () => {
    expect(hasUnread(post, null)).toBe(true);
  });

  it("shows it for a post newer than their last look only", () => {
    expect(hasUnread(post, "2026-12-19T10:00:00.000Z")).toBe(true);
    expect(hasUnread(post, post)).toBe(false);
    expect(hasUnread(post, "2026-12-21T10:00:00.000Z")).toBe(false);
  });

  it("shows none without posts, and treats a spoilt stored date as never looked", () => {
    expect(hasUnread(null, null)).toBe(false);
    expect(hasUnread(post, "garbage")).toBe(true);
  });
});

describe("seen date", () => {
  it("keeps one key per pages host", () => {
    expect(seenKey("https://acme.papertwig.link")).toBe(
      "papertwig-feedback-seen:https://acme.papertwig.link",
    );
  });

  it("reads and writes it, and shrugs off storage that throws", () => {
    const map = new Map<string, string>();
    const store = () => ({
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => void map.set(k, v),
    });
    expect(readSeen(store, "k")).toBeNull();
    writeSeen(store, "k", "2026-12-20T10:00:00.000Z");
    expect(readSeen(store, "k")).toBe("2026-12-20T10:00:00.000Z");
    const blocked = () => {
      throw new Error("SecurityError");
    };
    expect(readSeen(blocked, "k")).toBeNull();
    expect(() => writeSeen(blocked, "k", "x")).not.toThrow();
  });
});
