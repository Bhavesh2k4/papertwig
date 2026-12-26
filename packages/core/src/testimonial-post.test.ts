import { describe, expect, it } from "vitest";
import {
  ADD_POST_ERRORS,
  addPostFields,
  addPostProblems,
  PLATFORM_NAMES,
  POST_URL_MAX,
  postLink,
  SOCIAL_PLATFORMS,
} from "./testimonial-post.ts";

// Phase 8 slice 6: a social post's link, platform and fields.

describe("postLink", () => {
  it("knows each platform by its own hosts", () => {
    const cases: [string, string][] = [
      ["https://x.com/ada/status/1", "x"],
      ["https://twitter.com/ada/status/1", "x"],
      ["https://mobile.twitter.com/ada/status/1", "x"],
      ["https://www.linkedin.com/posts/ada_activity-1", "linkedin"],
      ["https://linkedin.com/feed/update/urn:li:activity:1", "linkedin"],
      ["https://www.reddit.com/r/saas/comments/abc/great/", "reddit"],
      ["https://old.reddit.com/r/saas/comments/abc/great/", "reddit"],
      ["https://bsky.app/profile/ada.bsky.social/post/3k", "bluesky"],
      ["https://www.threads.net/@ada/post/C1", "threads"],
      ["https://threads.com/@ada/post/C1", "threads"],
      ["https://www.producthunt.com/products/papertwig/reviews?review=1", "producthunt"],
    ];
    for (const [url, platform] of cases) expect(postLink(url)?.platform, url).toBe(platform);
    expect(SOCIAL_PLATFORMS.map((p) => PLATFORM_NAMES[p])).toEqual([
      "X",
      "LinkedIn",
      "Reddit",
      "Bluesky",
      "Threads",
      "Product Hunt",
    ]);
  });

  it("keeps the link without its query, fragment or trailing slash", () => {
    expect(postLink("  https://X.com/ada/status/1?s=20&t=abc#reply  ")).toEqual({
      platform: "x",
      url: "https://x.com/ada/status/1",
    });
    expect(postLink("https://www.reddit.com/r/saas/comments/abc/great/")?.url).toBe(
      "https://www.reddit.com/r/saas/comments/abc/great",
    );
  });

  it("keeps which review or comment of a product a Product Hunt link is", () => {
    const at = "https://www.producthunt.com/products/notion";
    expect(postLink(`${at}/reviews?review=597947&utm_source=x`)?.url).toBe(
      `${at}/reviews?review=597947`,
    );
    expect(postLink(`${at}?comment=5169504#top`)?.url).toBe(`${at}?comment=5169504`);
    expect(postLink(`${at}?comment=1%22onload`)?.url).toBe(at);
    expect(postLink("https://x.com/ada/status/1?comment=5")?.url).toBe(
      "https://x.com/ada/status/1",
    );
  });

  it("refuses any other host, lookalikes and short links", () => {
    for (const url of [
      "https://x.com.evil.example/ada/status/1",
      "https://evilx.com/ada/status/1",
      "https://notreddit.com/r/a",
      "https://api.x.com/ada/status/1",
      "https://t.co/abc",
      "https://redd.it/abc",
      "https://lnkd.in/abc",
      "https://x.com./ada/status/1",
      "https://xn--x-com-abc.example/a",
      "https://mastodon.social/@ada/1",
    ]) {
      expect(postLink(url), url).toBeNull();
    }
  });

  it("refuses anything but https, credentials, a port and the home page", () => {
    for (const url of [
      "http://x.com/ada/status/1",
      "javascript:alert(1)//x.com/a",
      "ftp://x.com/a",
      "https://ada:secret@x.com/ada/status/1",
      "https://x.com@evil.example/a",
      "https://x.com:8443/ada/status/1",
      "https://x.com/",
      "https://x.com",
      "x.com/ada/status/1",
      "not a link",
      "",
    ]) {
      expect(postLink(url), url).toBeNull();
    }
  });

  it("refuses a link too long to keep", () => {
    const path = "a".repeat(POST_URL_MAX);
    expect(postLink(`https://x.com/${path}`)).toBeNull();
    expect(postLink(`https://x.com/${"a".repeat(POST_URL_MAX - 30)}`)).not.toBeNull();
  });
});

describe("addPostFields", () => {
  const now = new Date("2026-12-22T12:00:00Z");
  const fields = addPostFields(now);
  const good = {
    link: "https://x.com/ada/status/1?s=20",
    text: "  Papertwig saved me a week.  ",
    name: "Ada Lovelace",
    handle: " @ada ",
    postedOn: "2026-12-20",
    permission: "yes",
    submitKey: "0190a0a0-0000-7000-8000-000000000001",
  };

  it("takes a post, its link checked and its words trimmed", () => {
    expect(fields.parse(good)).toEqual({
      ...good,
      link: { platform: "x", url: "https://x.com/ada/status/1" },
      text: "Papertwig saved me a week.",
      handle: "@ada",
    });
    const { handle: _, ...noHandle } = good;
    expect(fields.parse(noHandle).handle).toBe("");
  });

  it("takes a height for LinkedIn's card within its limits", () => {
    expect(fields.parse({ ...good, cardHeight: "420" }).cardHeight).toBe(420);
    for (const cardHeight of ["10", "5000", "tall", "300.5"]) {
      expect(fields.safeParse({ ...good, cardHeight }).success, cardHeight).toBe(false);
    }
  });

  it("refuses without the permission tick", () => {
    for (const permission of [undefined, "", "no", "on"]) {
      const r = fields.safeParse({ ...good, permission });
      expect(r.success).toBe(false);
      expect(r.error && addPostProblems(r.error.issues).permission).toBe(
        ADD_POST_ERRORS.permission,
      );
    }
  });

  it("refuses a link off the platforms, naming the field", () => {
    const r = fields.safeParse({ ...good, link: "https://example.com/post/1" });
    expect(r.error && addPostProblems(r.error.issues)).toEqual({ link: ADD_POST_ERRORS.link });
    expect(ADD_POST_ERRORS.link).toBe(
      "Paste the post's link from X, LinkedIn, Reddit, Bluesky, Threads or Product Hunt.",
    );
  });

  it("takes the date up to a day ahead, for time zones, and not before 2003", () => {
    for (const d of ["2026-12-23", "2003-01-01", "2026-12-22"]) {
      expect(fields.safeParse({ ...good, postedOn: d }).success, d).toBe(true);
    }
    for (const d of ["2026-12-24", "2002-12-31", "2026-02-30", "22/12/2026", ""]) {
      const r = fields.safeParse({ ...good, postedOn: d });
      expect(r.error && addPostProblems(r.error.issues).postedOn, d).toBe(ADD_POST_ERRORS.postedOn);
    }
  });

  it("refuses a handle with spaces or too long, and empty words or name", () => {
    for (const over of [
      { handle: "ada lovelace" },
      { handle: "a".repeat(61) },
      { text: "   " },
      { name: "" },
      { name: "a".repeat(81) },
    ]) {
      expect(fields.safeParse({ ...good, ...over }).success, JSON.stringify(over)).toBe(false);
    }
  });
});
