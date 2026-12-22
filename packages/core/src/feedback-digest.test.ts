import { describe, expect, it } from "vitest";
import { BoardDigestPayload, digestWeekOf, digestWindow, nextDigestAt } from "./feedback-digest.ts";

describe("the weekly digest's week", () => {
  it("runs on Mondays (UTC) only", () => {
    expect(digestWeekOf(new Date("2026-12-28T08:00:00Z"))).toBe("2026-12-28");
    expect(digestWeekOf(new Date("2026-12-29T08:00:00Z"))).toBeNull();
    // Sunday evening in UTC, whatever the local day is.
    expect(digestWeekOf(new Date("2026-12-27T23:59:59Z"))).toBeNull();
  });

  it("covers the seven days before that Monday", () => {
    expect(digestWindow("2026-12-28")).toEqual({
      from: new Date("2026-12-21T00:00:00Z"),
      to: new Date("2026-12-28T00:00:00Z"),
    });
  });

  it("says when the next one goes", () => {
    const next = (iso: string) => nextDigestAt(new Date(iso)).toISOString();
    expect(next("2026-12-22T10:00:00Z")).toBe("2026-12-28T08:00:00.000Z");
    expect(next("2026-12-28T07:59:00Z")).toBe("2026-12-28T08:00:00.000Z");
    expect(next("2026-12-28T08:00:00Z")).toBe("2027-01-04T08:00:00.000Z");
    expect(next("2026-12-27T23:00:00Z")).toBe("2026-12-28T08:00:00.000Z");
  });

  it("needs a board and a date", () => {
    expect(BoardDigestPayload.safeParse({ boardId: "x", week: "2026-12-28" }).success).toBe(false);
    expect(
      BoardDigestPayload.safeParse({
        boardId: "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b",
        week: "monday",
      }).success,
    ).toBe(false);
  });
});
