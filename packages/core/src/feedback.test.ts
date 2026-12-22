import { describe, expect, it } from "vitest";
import {
  BOARD_IDEA_STATUSES,
  BOARD_PATHS,
  BoardIdeaStatus,
  BoardSnapshot,
  boardState,
  CategoryName,
  CustomerIdea,
  CustomerVote,
  IDEA_DETAILS_MAX,
  IDEA_ERRORS,
  IDEA_REPLY_MAX,
  IDEA_TITLE_MAX,
  IdeaReply,
  ideaProblems,
  ideaSort,
  ideasIn,
  recentVotes,
  roadmap,
  STATUS_LABELS,
  SubmitIdeaBody,
  sortIdeas,
  takesIdeas,
  VOTABLE_IDEA_STATUSES,
} from "./feedback.ts";
import { RESERVED_FORM_SLUGS } from "./form-meta.ts";

const category = "0193a9f2-7b1c-7c3e-9a4b-1234567890ab";

describe("SubmitIdeaBody", () => {
  it("trims, fills the optional fields and keeps the token and honeypot", () => {
    const parsed = SubmitIdeaBody.parse({
      title: "  Dark mode ",
      email: " Ana@Example.com ",
      turnstileToken: "t",
      website: "",
    });
    expect(parsed).toEqual({
      title: "Dark mode",
      details: "",
      categoryId: null,
      name: "",
      email: "Ana@Example.com",
      turnstileToken: "t",
      website: "",
    });
  });

  it("says what is wrong, by field", () => {
    const result = SubmitIdeaBody.safeParse({
      title: "ab",
      details: "x".repeat(IDEA_DETAILS_MAX + 1),
      categoryId: "not-a-uuid",
      email: "nope",
    });
    expect(result.success).toBe(false);
    expect(ideaProblems(result.error?.issues ?? [])).toEqual({
      title: IDEA_ERRORS.title,
      details: IDEA_ERRORS.details,
      categoryId: IDEA_ERRORS.category,
      email: IDEA_ERRORS.email,
    });
    expect(SubmitIdeaBody.safeParse({ title: "x".repeat(IDEA_TITLE_MAX + 1) }).success).toBe(false);
    expect(
      SubmitIdeaBody.safeParse({ title: "Fine", email: "a@b.co", categoryId: category }),
    ).toMatchObject({ success: true });
  });

  it("refuses a body that is not an object, with no field problems", () => {
    const result = SubmitIdeaBody.safeParse("hello");
    expect(result.success).toBe(false);
    expect(ideaProblems(result.error?.issues ?? [])).toEqual({});
  });
});

describe("board state", () => {
  it("is off when closed, locked past the plan, else open", () => {
    expect(boardState({ enabled: false, locked: true })).toBe("off");
    expect(boardState({ enabled: true, locked: true })).toBe("locked");
    expect(boardState({ enabled: true, locked: false })).toBe("open");
  });

  it("takes ideas only when open and allowed", () => {
    expect(takesIdeas({ state: "open", allowNewIdeas: true })).toBe(true);
    expect(takesIdeas({ state: "open", allowNewIdeas: false })).toBe(false);
    expect(takesIdeas({ state: "locked", allowNewIdeas: true })).toBe(false);
  });

  it("filters ideas by one of the board's categories, else shows all", () => {
    const idea = (id: string, categoryId: string | null) => ({
      id,
      title: id,
      details: "",
      categoryId,
      author: null,
      status: "open" as const,
      createdAt: "2026-12-18T00:00:00.000Z",
      votes: 0,
    });
    const snapshot = {
      categories: [{ id: category, name: "Integrations" }],
      ideas: [idea("a", category), idea("b", null)],
    };
    expect(ideasIn(snapshot, category).map((i) => i.id)).toEqual(["a"]);
    expect(ideasIn(snapshot, undefined).map((i) => i.id)).toEqual(["a", "b"]);
    expect(ideasIn(snapshot, "someone-elses").map((i) => i.id)).toEqual(["a", "b"]);
  });

  it("leaves shipped ideas off the Ideas tab: they are on the roadmap", () => {
    const at = (id: string, status: "open" | "planned" | "shipped") => ({
      id,
      title: id,
      details: "",
      categoryId: category,
      author: null,
      status,
      createdAt: "2026-12-18T00:00:00.000Z",
      votes: 0,
    });
    const snapshot = {
      categories: [{ id: category, name: "Integrations" }],
      ideas: [at("a", "open"), at("b", "shipped"), at("c", "planned")],
    };
    expect(ideasIn(snapshot, undefined).map((i) => i.id)).toEqual(["a", "c"]);
    expect(ideasIn(snapshot, category).map((i) => i.id)).toEqual(["a", "c"]);
  });
});

describe("roadmap", () => {
  const idea = (
    id: string,
    status: "open" | "planned" | "in_progress" | "shipped",
    votes: number,
    createdAt: string,
    shippedAt?: string,
  ) => ({ id, status, votes, createdAt, ...(shippedAt ? { shippedAt } : {}) });

  it("puts planned and in progress by votes, shipped newest shipped first; open nowhere", () => {
    const columns = roadmap([
      idea("open", "open", 9, "2026-12-01T00:00:00.000Z"),
      idea("p-few", "planned", 1, "2026-12-02T00:00:00.000Z"),
      idea("p-many", "planned", 5, "2026-12-01T00:00:00.000Z"),
      idea("p-tie-new", "planned", 1, "2026-12-03T00:00:00.000Z"),
      idea("w", "in_progress", 2, "2026-12-01T00:00:00.000Z"),
      idea("s-old", "shipped", 50, "2026-12-05T00:00:00.000Z", "2026-12-10T00:00:00.000Z"),
      idea("s-new", "shipped", 1, "2026-12-01T00:00:00.000Z", "2026-12-20T00:00:00.000Z"),
      // No date in the copy: its idea's date stands in.
      idea("s-none", "shipped", 1, "2026-12-15T00:00:00.000Z"),
    ]);
    expect(columns.planned.map((i) => i.id)).toEqual(["p-many", "p-tie-new", "p-few"]);
    expect(columns.in_progress.map((i) => i.id)).toEqual(["w"]);
    expect(columns.shipped.map((i) => i.id)).toEqual(["s-new", "s-none", "s-old"]);
  });

  it("labels every status and keeps votes off shipped ideas", () => {
    expect(BOARD_IDEA_STATUSES.map((s) => STATUS_LABELS[s])).toEqual([
      "Open",
      "Planned",
      "In progress",
      "Shipped",
    ]);
    expect(VOTABLE_IDEA_STATUSES).not.toContain("shipped");
    expect(BoardIdeaStatus.safeParse("declined").success).toBe(false);
    expect(BoardIdeaStatus.safeParse("in_progress").success).toBe(true);
  });
});

describe("categories and paths", () => {
  it("names a category with 1 to 30 characters", () => {
    expect(CategoryName.parse("  Bugs ")).toBe("Bugs");
    expect(CategoryName.safeParse(" ").success).toBe(false);
    expect(CategoryName.safeParse("x".repeat(31)).success).toBe(false);
  });

  it("keeps the board's paths from forms", () => {
    for (const path of BOARD_PATHS) expect(RESERVED_FORM_SLUGS.has(path)).toBe(true);
  });
});

describe("sorting and trending", () => {
  const builtAt = "2026-12-18T09:00:00.000Z";
  const idea = (id: string, votes: number, createdAt: string, recent?: number[]) => ({
    id,
    votes,
    createdAt,
    ...(recent ? { recent } : {}),
  });
  const ideas = [
    idea("old-top", 9, "2026-11-01T00:00:00.000Z", [0, 0, 0, 0, 0, 0, 1]),
    idea("new-hot", 4, "2026-12-17T00:00:00.000Z", [3, 1, 0, 0, 0, 0, 0]),
    idea("newest", 0, "2026-12-18T00:00:00.000Z"),
    idea("tie", 4, "2026-12-10T00:00:00.000Z"),
  ];
  const at = (iso: string) => new Date(iso);
  const ids = (sort: "top" | "new" | "trending", now = builtAt) =>
    sortIdeas(ideas, sort, builtAt, at(now)).map((i) => i.id);

  it("top: most votes, ties to the newer; new: newest first", () => {
    expect(ids("top")).toEqual(["old-top", "new-hot", "tie", "newest"]);
    expect(ids("new")).toEqual(["newest", "new-hot", "tie", "old-top"]);
  });

  it("trending: votes in the last 7 days, dropping days as the copy ages", () => {
    expect(ids("trending")).toEqual(["new-hot", "old-top", "tie", "newest"]);
    expect(recentVotes(ideas[0] ?? {}, builtAt, at(builtAt))).toBe(1);
    // A day later the oldest day falls out; a week later nothing is recent.
    expect(recentVotes(ideas[0] ?? {}, builtAt, at("2026-12-19T01:00:00.000Z"))).toBe(0);
    expect(recentVotes(ideas[1] ?? {}, builtAt, at("2026-12-23T23:00:00.000Z"))).toBe(4);
    expect(recentVotes(ideas[1] ?? {}, builtAt, at("2026-12-24T00:00:00.000Z"))).toBe(3);
    expect(recentVotes(ideas[1] ?? {}, builtAt, at("2026-12-25T00:00:00.000Z"))).toBe(0);
    expect(ids("trending", "2026-12-26T00:00:00.000Z")).toEqual(ids("top"));
  });

  it("reads the sort from the address, else top", () => {
    expect(ideaSort("trending")).toBe("trending");
    expect(ideaSort("random")).toBe("top");
    expect(ideaSort(undefined)).toBe("top");
    expect(ideaSort(["new"])).toBe("top");
  });

  it("does not change the list it was given", () => {
    const before = ideas.map((i) => i.id);
    sortIdeas(ideas, "top", builtAt, at(builtAt));
    expect(ideas.map((i) => i.id)).toEqual(before);
  });
});

describe("owner tools (slice 3)", () => {
  it("a reply is trimmed plain text up to its limit; empty removes it", () => {
    expect(IdeaReply.parse("  Planned for May.  ")).toBe("Planned for May.");
    expect(IdeaReply.parse("   ")).toBe("");
    expect(IdeaReply.safeParse("x".repeat(IDEA_REPLY_MAX + 1)).success).toBe(false);
  });

  it("a customer's vote or idea needs a real address; the name is optional", () => {
    expect(CustomerVote.parse({ email: " ana@example.test ", name: "" })).toEqual({
      email: "ana@example.test",
      name: "",
    });
    expect(CustomerVote.safeParse({ email: "ana", name: "" }).success).toBe(false);
    expect(
      CustomerIdea.parse({ title: "Dark mode", email: "ana@example.test", name: "Ana" }),
    ).toMatchObject({ title: "Dark mode", details: "", categoryId: null });
  });

  it("a copy holds a reply or none, so copies built before it still read", () => {
    const idea = {
      id: "a",
      title: "Dark mode",
      details: "",
      categoryId: null,
      author: null,
      status: "open",
      votes: 0,
      createdAt: "2026-12-18T00:00:00.000Z",
    };
    const copy = {
      v: 3,
      state: "open",
      projectName: "Acme",
      allowNewIdeas: true,
      badge: true,
      categories: [],
      ideas: [idea, { ...idea, id: "b", reply: { text: "Soon", at: idea.createdAt } }],
      builtAt: idea.createdAt,
    };
    expect(BoardSnapshot.parse(copy).ideas.map((i) => i.reply?.text)).toEqual([undefined, "Soon"]);
  });
});
