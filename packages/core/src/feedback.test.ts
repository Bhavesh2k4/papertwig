import { describe, expect, it } from "vitest";
import {
  BOARD_PATHS,
  boardState,
  CategoryName,
  IDEA_DETAILS_MAX,
  IDEA_ERRORS,
  IDEA_TITLE_MAX,
  ideaProblems,
  ideasIn,
  SubmitIdeaBody,
  takesIdeas,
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
