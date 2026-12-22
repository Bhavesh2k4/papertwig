import { describe, expect, it } from "vitest";
import { launcherIdeas, postExcerpt } from "./launcher.ts";

describe("postExcerpt", () => {
  it("is the post's text, tags dropped and entities read back", () => {
    expect(postExcerpt("<h2>What changed</h2><p>Dark mode &amp; <strong>more</strong>.</p>")).toBe(
      "What changed Dark mode & more.",
    );
    expect(postExcerpt("<p>&lt;script&gt; stays text</p>")).toBe("<script> stays text");
    expect(
      postExcerpt("<p>Fast &#x26; light &#38; <em>calm</em></p><ul><li>One</li><li>Two</li></ul>"),
    ).toBe("Fast & light & calm One Two");
    expect(postExcerpt("<p>&unknown; &constructor; &#0; &#x110000;</p>")).toBe(
      "&unknown; &constructor; &#0; &#x110000;",
    );
  });

  it("cuts long text at a word", () => {
    const text = `<p>${"word ".repeat(60)}</p>`;
    const cut = postExcerpt(text, 40);
    expect(cut).toBe(`${"word ".repeat(8).trim()}…`);
    expect(cut.length).toBeLessThanOrEqual(41);
    expect(postExcerpt(`<p>${"x".repeat(50)}</p>`, 20)).toBe(`${"x".repeat(20)}…`);
  });

  it("is empty for a post with no text", () => {
    expect(postExcerpt('<p><img src="https://x" alt=""></p>')).toBe("");
  });
});

describe("launcherIdeas", () => {
  const idea = (id: string, status: string, votes: number, createdAt = "2026-12-01") =>
    ({ id, status, votes, createdAt }) as Parameters<typeof launcherIdeas>[0][number];

  it("is the open, planned and in-progress ideas with the most votes, newest first on a tie", () => {
    const ideas = [
      idea("a", "open", 3),
      idea("b", "shipped", 99),
      idea("c", "planned", 5),
      idea("d", "in_progress", 3, "2026-12-10"),
      idea("e", "open", 1),
      idea("f", "open", 0),
      idea("g", "open", 0, "2026-12-20"),
    ];
    expect(launcherIdeas(ideas).map((i) => i.id)).toEqual(["c", "d", "a", "e", "g"]);
  });
});
