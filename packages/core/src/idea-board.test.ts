import { describe, expect, it } from "vitest";
import { ideasHref, inColumn, moveIdea, parseIdeaFilters } from "./idea-board.ts";
import { SEARCH_MAX } from "./inbox.ts";

const TAG = "0193f2a0-0000-7000-8000-000000000001";

describe("the address", () => {
  it("opens the board when nothing is asked, and leaves out what it can't read", () => {
    expect(parseIdeaFilters({})).toEqual({ show: "public", q: "" });
    expect(
      parseIdeaFilters({ show: "nope", tag: "x", page: "1", q: `  ${"a".repeat(500)}` }),
    ).toEqual({ show: "public", q: "a".repeat(SEARCH_MAX) });
  });

  it("goes there and back", () => {
    const f = { show: "pending", q: "dark & light", tag: TAG, page: 3 } as const;
    const href = ideasHref("/x", f);
    expect(parseIdeaFilters(Object.fromEntries(new URL(href, "http://a").searchParams))).toEqual(f);
    expect(ideasHref("/x", { show: "public", q: "" })).toBe("/x");
  });
});

const idea = (
  id: string,
  status: "open" | "planned" | "shipped",
  votes: number,
  movedAt: number,
) => ({
  id,
  status,
  votes,
  movedAt,
});

describe("the columns", () => {
  const ideas = [
    idea("a", "open", 1, 5),
    idea("b", "open", 9, 1),
    idea("c", "open", 1, 8),
    idea("d", "shipped", 50, 2),
    idea("e", "shipped", 1, 7),
  ];
  const board = { ideas, totals: { open: 40, planned: 0, in_progress: 0, shipped: 2 } };
  const ids = (list: { id: string }[]) => list.map((i) => i.id);

  it("put the most voted first, and the latest first in Shipped", () => {
    expect(ids(inColumn(ideas, "open"))).toEqual(["b", "c", "a"]);
    expect(ids(inColumn(ideas, "shipped"))).toEqual(["e", "d"]);
  });

  it("move an idea with the counts, which cover ideas not listed too", () => {
    const after = moveIdea(board, "b", "shipped", 100);
    expect(ids(inColumn(after.ideas, "shipped"))).toEqual(["b", "e", "d"]);
    expect(after.totals).toEqual({ open: 39, planned: 0, in_progress: 0, shipped: 3 });
  });

  it("take a declined idea off, and change nothing for an unknown one or the same column", () => {
    const after = moveIdea(board, "a", "declined", 100);
    expect(ids(after.ideas)).not.toContain("a");
    expect(after.totals.open).toBe(39);
    expect(moveIdea(board, "zz", "planned", 100)).toBe(board);
    expect(moveIdea(board, "a", "open", 100)).toBe(board);
  });
});
