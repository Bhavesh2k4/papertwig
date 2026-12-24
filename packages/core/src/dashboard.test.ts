import { describe, expect, it } from "vitest";
import { timeAgo } from "./dashboard.ts";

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
