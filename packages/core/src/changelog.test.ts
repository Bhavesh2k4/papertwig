import { describe, expect, it } from "vitest";
import {
  CHANGELOG_PAGE_POSTS,
  type ChangelogPost,
  changelogPage,
  POST_BODY_MAX,
  POST_ERRORS,
  PostInput,
  PostSlug,
  postSlug,
  postTag,
} from "./changelog.ts";

describe("post addresses", () => {
  it("come from the title, plain and short", () => {
    expect(postSlug("Dark mode is here!")).toBe("dark-mode-is-here");
    expect(postSlug("Café crème — v2.0")).toBe("cafe-creme-v2-0");
    expect(postSlug("!!!")).toBe("post");
    expect(postSlug("RSS")).toBe("rss-post");
    expect(postSlug("a".repeat(200)).length).toBeLessThanOrEqual(56);
  });

  it("accepts only lower-case words with dashes, never a reserved path", () => {
    expect(PostSlug.safeParse("Dark-Mode").data).toBe("dark-mode");
    for (const bad of ["dark mode", "-x", "x-", "a--b", "rss", "feed", "x/y", "a".repeat(61)]) {
      expect(PostSlug.safeParse(bad).success, bad).toBe(false);
    }
  });
});

describe("the editor's input", () => {
  it("trims the title, keeps the body's lines, orders and dedupes tags", () => {
    const parsed = PostInput.parse({
      title: "  Dark mode  ",
      body: "Line\r\nnext",
      slug: "",
      tags: ["fixed", "new", "fixed"],
    });
    expect(parsed).toEqual({
      title: "Dark mode",
      body: "Line\nnext",
      slug: "",
      tags: ["new", "fixed"],
    });
  });

  it("refuses an empty title, a long body, an unknown tag", () => {
    const issues = (v: object) => PostInput.safeParse(v).error?.issues.map((i) => i.message);
    const ok = { title: "x", body: "", slug: "", tags: [] };
    expect(issues({ ...ok, title: " " })).toEqual([POST_ERRORS.title]);
    expect(issues({ ...ok, body: "x".repeat(POST_BODY_MAX + 1) })).toEqual([POST_ERRORS.body]);
    expect(issues({ ...ok, tags: ["breaking"] })).toEqual([POST_ERRORS.tags]);
  });
});

describe("changelog pages", () => {
  const post = (n: number, tags: ChangelogPost["tags"] = []): ChangelogPost => ({
    id: `p${n}`,
    slug: `p${n}`,
    title: `Post ${n}`,
    html: "",
    tags,
    publishedAt: "2026-12-22T00:00:00.000Z",
    updatedAt: "2026-12-22T00:00:00.000Z",
  });
  const posts = Array.from({ length: CHANGELOG_PAGE_POSTS + 5 }, (_, i) =>
    post(i, i % 2 ? ["fixed"] : ["new"]),
  );

  it("pages through, any bad page number reads as the nearest", () => {
    expect(changelogPage(posts, undefined, undefined)).toMatchObject({ page: 1, pages: 2 });
    expect(changelogPage(posts, undefined, undefined).posts).toHaveLength(CHANGELOG_PAGE_POSTS);
    expect(changelogPage(posts, undefined, "2").posts.map((p) => p.id)).toEqual([
      "p20",
      "p21",
      "p22",
      "p23",
      "p24",
    ]);
    expect(changelogPage(posts, undefined, "9").page).toBe(2);
    expect(changelogPage(posts, undefined, "-1").page).toBe(1);
    expect(changelogPage([], undefined, "1")).toEqual({ posts: [], page: 1, pages: 1 });
  });

  it("filters by tag", () => {
    const fixed = changelogPage(posts, "fixed", undefined);
    expect(fixed.posts.every((p) => p.tags.includes("fixed"))).toBe(true);
    expect(postTag("improved")).toBe("improved");
    expect(postTag("nope")).toBeUndefined();
  });
});
