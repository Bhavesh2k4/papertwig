import { describe, expect, it } from "vitest";
import { CARD_HEIGHT_MAX, cardHeight, hasLinkedInCard, postCard, xPostId } from "./post-card.ts";
import { postLink } from "./testimonial-post.ts";

// Phase 10: which posts have a card of their platform's, its address, and what its frame may
// tell our page. The messages are as each platform's frame sent them on 2026-12-26.

const card = (raw: string, dark = false, cardHeight?: number) => {
  const link = postLink(raw);
  return link && postCard({ ...link, cardHeight }, dark);
};

describe("xPostId", () => {
  it("finds the id in every form of a post's link", () => {
    for (const link of [
      "https://x.com/ada/status/1742441534627184760",
      "https://mobile.twitter.com/ada/statuses/1742441534627184760",
      "https://x.com/i/web/status/1742441534627184760",
      "https://x.com/ada/status/1742441534627184760/photo/1",
    ]) {
      expect(xPostId(link), link).toBe("1742441534627184760");
    }
  });

  it("is null for a profile, a list and other sites", () => {
    for (const link of [
      "https://x.com/ada",
      "https://x.com/ada/status/12a",
      "https://x.com/ada/status/12/likes",
      "https://x.com/i/lists/12",
      "https://x.com.example.net/ada/status/12",
      "http://x.com/ada/status/12",
    ]) {
      expect(xPostId(link), link).toBeNull();
    }
  });
});

describe("postCard", () => {
  it("is the platform's own, light or dark, asking X not to track", () => {
    expect(card("https://twitter.com/ada/status/12?s=20", true)).toEqual({
      src: "https://platform.twitter.com/embed/Tweet.html?id=12&theme=dark&dnt=true&hideThread=true&lang=en",
      origin: "https://platform.twitter.com",
      height: null,
    });
    for (const link of [
      "https://www.threads.net/@ada.l/post/CuP48CiS5sx",
      "https://www.threads.com/t/CuP48CiS5sx/",
    ]) {
      expect(card(link)).toEqual({
        src: "https://www.threads.com/t/CuP48CiS5sx/embed/?theme=light",
        origin: "https://www.threads.com",
        height: null,
        corners: 12,
      });
    }
    const reddit = (path: string) =>
      `https://embed.reddit.com${path}/?embed=true&ref_source=embed&ref=share&theme=dark&depth=1&showmore=false`;
    expect(card("https://old.reddit.com/r/saas/comments/z1c9z/a_post/", true)?.src).toBe(
      reddit("/r/saas/comments/z1c9z/a_post"),
    );
    expect(card("https://www.reddit.com/r/saas/comments/z1c9z/comment/c60o0iw/", true)?.src).toBe(
      reddit("/r/saas/comments/z1c9z/comment/c60o0iw"),
    );
  });

  it("is LinkedIn's once its owner set the height, its picture growing with the width", () => {
    const post =
      "https://www.linkedin.com/posts/ada-l_saas-activity-7051261152680366080-rOOf?trk=x";
    const src =
      "https://www.linkedin.com/embed/feed/update/urn:li:activity:7051261152680366080?collapsed=1";
    expect(card(post)).toBeNull();
    expect(card(post, true, 242)).toEqual({
      src,
      origin: "https://www.linkedin.com",
      height: "242px",
    });
    expect(card(post, false, 547)?.height).toBe("calc(200px + 100.00cqw)");
    expect(
      card("https://www.linkedin.com/feed/update/urn:li:ugcPost:7051261152680366080", false, 300)
        ?.src,
    ).toContain("/urn:li:ugcPost:7051261152680366080?");
    expect(hasLinkedInCard("https://www.linkedin.com/in/ada")).toBe(false);
  });

  it("is none for the other platforms and for links that aren't a post", () => {
    for (const link of [
      "https://bsky.app/profile/ada.example/post/3kabc",
      "https://www.producthunt.com/products/notion/reviews?review=597947",
      "https://x.com/ada",
      "https://www.threads.com/@ada",
      "https://www.reddit.com/r/saas",
      "https://www.reddit.com/r/saas/s/AbC123",
      "https://www.linkedin.com/company/papertwig",
    ]) {
      expect(card(link, false, 300), link).toBeNull();
    }
  });
});

describe("cardHeight", () => {
  const x = (method: string, ...params: unknown[]) => ({
    "twttr.embed": { jsonrpc: "2.0", method, id: "embed-0", params },
  });

  it("takes the height each platform's frame says it needs", () => {
    expect(cardHeight(x("twttr.private.resize", { width: 347, height: 208.4 }))).toBe(209);
    expect(cardHeight(169)).toBe(169);
    expect(cardHeight('{"type":"resize.embed","data":316}')).toBe(316);
    expect(cardHeight('{"type":"resize.embed","data":10216}')).toBe(CARD_HEIGHT_MAX);
  });

  it("ignores their other messages and anything else", () => {
    for (const other of [
      x("twttr.private.no_results", { data: { tweet_id: "12" } }),
      x("twttr.private.rendered", { height: 300 }),
      x("twttr.private.resize"),
      x("twttr.private.resize", { height: "300px" }),
      x("twttr.private.resize", { height: 0 }),
      '{"type":"mounted.embed","data":300}',
      '{"type":"resize.embed","data":"300"}',
      "resize.embed 300",
      Number.NaN,
      -5,
      { height: 300 },
      "300",
      null,
    ]) {
      expect(cardHeight(other)).toBeNull();
    }
  });
});
