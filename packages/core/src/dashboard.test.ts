import { describe, expect, it } from "vitest";
import { firstName, greeting, parseHomeRange, rangeStart, timeAgo } from "./dashboard.ts";

describe("parseHomeRange", () => {
  it("keeps a known range and falls back to week", () => {
    expect(parseHomeRange("month")).toBe("month");
    expect(parseHomeRange("all")).toBe("all");
    expect(parseHomeRange("year")).toBe("week");
    expect(parseHomeRange(undefined)).toBe("week");
    expect(parseHomeRange(["month"])).toBe("week");
  });
});

describe("rangeStart", () => {
  // Wednesday 2026-12-09 15:30 UTC.
  const now = new Date("2026-12-09T15:30:00Z");
  it("starts a week on Monday 00:00 UTC", () => {
    expect(rangeStart("week", now)?.toISOString()).toBe("2026-12-07T00:00:00.000Z");
    expect(rangeStart("week", new Date("2026-12-07T00:00:00Z"))?.toISOString()).toBe(
      "2026-12-07T00:00:00.000Z",
    );
    // Sunday belongs to the week that began six days earlier, across a month end.
    expect(rangeStart("week", new Date("2026-11-01T10:00:00Z"))?.toISOString()).toBe(
      "2026-10-26T00:00:00.000Z",
    );
  });
  it("starts a month on the 1st and has no start for all", () => {
    expect(rangeStart("month", now)?.toISOString()).toBe("2026-12-01T00:00:00.000Z");
    expect(rangeStart("all", now)).toBeNull();
  });
});

describe("timeAgo", () => {
  const now = new Date("2026-12-09T15:30:00Z");
  const ago = (ms: number) => timeAgo(new Date(now.getTime() - ms), now);
  it("says how long ago in words", () => {
    expect(ago(5_000)).toBe("Just now");
    expect(ago(-5_000)).toBe("Just now");
    expect(ago(2 * 60_000)).toBe("2 min ago");
    expect(ago(60 * 60_000)).toBe("1 hour ago");
    expect(ago(3 * 60 * 60_000)).toBe("3 hours ago");
    expect(ago(30 * 60 * 60_000)).toBe("Yesterday");
    expect(ago(4 * 24 * 60 * 60_000)).toBe("4 days ago");
    expect(ago(10 * 24 * 60 * 60_000)).toBe("29 Nov 2026");
  });
});

describe("greeting and names", () => {
  it("greets by the hour", () => {
    expect(greeting(3)).toBe("Good evening");
    expect(greeting(8)).toBe("Good morning");
    expect(greeting(13)).toBe("Good afternoon");
    expect(greeting(20)).toBe("Good evening");
  });
  it("takes a first name, never an email address", () => {
    expect(firstName("  Ada Lovelace ")).toBe("Ada");
    expect(firstName("ada@example.com")).toBe("");
    expect(firstName("")).toBe("");
  });
});
