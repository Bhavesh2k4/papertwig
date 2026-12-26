import { describe, expect, it } from "vitest";
import { xFrameHeight, xFrameUrl, xPostId } from "./x-embed.ts";

// Phase 10: which links are X posts, X's card for one, and what its frame may tell our page.

describe("xPostId", () => {
  it("finds the id in every form of a post's link", () => {
    for (const link of [
      "https://x.com/ada/status/1742441534627184760",
      "https://twitter.com/ada/status/1742441534627184760",
      "https://mobile.twitter.com/ada/statuses/1742441534627184760",
      "https://x.com/i/status/1742441534627184760",
      "https://x.com/i/web/status/1742441534627184760",
      "https://x.com/ada/status/1742441534627184760/photo/1",
    ]) {
      expect(xPostId(link), link).toBe("1742441534627184760");
    }
  });

  it("is null for a profile, a list and other sites", () => {
    for (const link of [
      "https://x.com/ada",
      "https://x.com/ada/status",
      "https://x.com/ada/status/12a",
      "https://x.com/ada/status/12/likes",
      "https://x.com/i/lists/12",
      "https://x.com.example.net/ada/status/12",
      "http://x.com/ada/status/12",
      "https://bsky.app/profile/ada.example/post/3kabc",
    ]) {
      expect(xPostId(link), link).toBeNull();
    }
  });
});

describe("xFrameUrl", () => {
  it("is X's own card, light or dark, asking X not to track", () => {
    const url = new URL(xFrameUrl("12", true));
    expect(url.origin).toBe("https://platform.twitter.com");
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      id: "12",
      theme: "dark",
      dnt: "true",
    });
    expect(new URL(xFrameUrl("12", false)).searchParams.get("theme")).toBe("light");
  });
});

describe("xFrameHeight", () => {
  const message = (method: string, ...params: unknown[]) => ({
    "twttr.embed": { jsonrpc: "2.0", method, id: "embed-0", params },
  });

  it("takes the height the frame says it needs", () => {
    expect(xFrameHeight(message("twttr.private.resize", { width: 347, height: 208.4 }))).toBe(209);
  });

  it("ignores its other messages and anything else", () => {
    for (const other of [
      message("twttr.private.no_results", { data: { tweet_id: "12" } }),
      message("twttr.private.rendered", { height: 300 }),
      message("twttr.private.resize"),
      message("twttr.private.resize", { height: "300px" }),
      message("twttr.private.resize", { height: 0 }),
      message("twttr.private.resize", { height: 1e9 }),
      message("twttr.private.resize", { height: Number.NaN }),
      { height: 300 },
      "300",
      null,
    ]) {
      expect(xFrameHeight(other)).toBeNull();
    }
  });
});
