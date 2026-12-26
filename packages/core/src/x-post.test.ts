import { describe, expect, it, vi } from "vitest";
import { isReadablePost, readPost } from "./read-post.ts";
import { checkXPosts, readXPost } from "./x-post.ts";

// Phase 10: an X post read from its link, and the daily check that it is still there. X is a
// stand-in, answering as publish.x.com did on 2026-12-26: no test reaches it.

const NOW = new Date("2026-12-26T12:00:00Z");
const LINK = "https://x.com/ada/status/123";

const answer = (words: string, over: object = {}) => ({
  url: LINK,
  author_name: "Ada Lovelace",
  html: `<blockquote class="twitter-tweet" data-dnt="true"><p lang="en" dir="ltr">${words}</p>&mdash; Ada Lovelace (@ada) <a href="${LINK}?ref_src=twsrc%5Etfw">December 20, 2026</a></blockquote>\n\n`,
  ...over,
});
const x = (body: unknown, status = 200) =>
  vi.fn(async (_url: string, _init: RequestInit) => Response.json(body, { status }));
const read = (words: string, over: object = {}) => readXPost(x(answer(words, over)), LINK, NOW);

describe("readXPost", () => {
  it("gives the words, name, handle and day, with X's own link", async () => {
    const fetch = x(answer("Papertwig saved me a week."));
    expect(await readXPost(fetch, "https://twitter.com/i/web/status/123", NOW)).toEqual({
      ok: true,
      post: {
        platform: "x",
        url: LINK,
        text: "Papertwig saved me a week.",
        name: "Ada Lovelace",
        handle: "@ada",
        postedOn: "2026-12-20",
        version: "123",
        photo: null,
      },
    });
    const [asked, init] = fetch.mock.calls[0] ?? [];
    const url = new URL(asked ?? "");
    expect(url.origin + url.pathname).toBe("https://publish.x.com/oembed");
    expect(url.searchParams.get("url")).toBe("https://x.com/i/status/123");
    expect(url.searchParams.get("dnt")).toBe("true");
    expect(init?.redirect).toBe("manual");
  });

  it("turns X's markup into plain words, without its picture links", async () => {
    const res = await read(
      'Hi <a href="https://x.com/papertwig?ref_src=x">@papertwig</a>,<br><br>1 &lt; 2 &amp; it&#39;s &amp;lt;b&amp;gt; <a href="https://t.co/a">https://t.co/a</a> <a href="https://t.co/b">pic.twitter.com/b</a>',
    );
    expect(res).toMatchObject({
      ok: true,
      post: { text: "Hi @papertwig,\n\n1 < 2 & it's &lt;b&gt; https://t.co/a" },
    });
  });

  it("has nothing to show for a post with only a picture", async () => {
    expect(await read('<a href="https://t.co/b">pic.twitter.com/b</a>')).toEqual({
      ok: false,
      problem: "no_words",
    });
  });

  it("says why a post can't be read", async () => {
    for (const [status, problem] of [
      [404, "not_found"],
      [403, "hidden"],
      [429, "unavailable"],
      [500, "unavailable"],
      [302, "unavailable"],
    ] as const) {
      const fetch = vi.fn(async () => new Response(null, { status }));
      expect(await readXPost(fetch, LINK, NOW), String(status)).toEqual({ ok: false, problem });
    }
    const down = vi.fn(async () => Promise.reject(new Error("offline")));
    expect(await readXPost(down, LINK, NOW)).toEqual({ ok: false, problem: "unavailable" });
  });

  it("lets the owner type it in when X answers in another shape", async () => {
    for (const over of [
      { html: "<div>New markup</div>" },
      { url: "https://evil.example/ada/status/123" },
      { author_name: undefined },
    ]) {
      expect(await read("Hi", over)).toEqual({ ok: false, problem: "unavailable" });
    }
  });

  it("asks X nothing for a profile's link", async () => {
    const fetch = x({});
    expect(await readXPost(fetch, "https://x.com/ada", NOW)).toEqual({
      ok: false,
      problem: "not_found",
    });
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("readPost", () => {
  it("knows the posts it can read", () => {
    expect(isReadablePost(LINK)).toBe(true);
    expect(isReadablePost("https://bsky.app/profile/ada.example/post/3kabc")).toBe(true);
    expect(isReadablePost("https://x.com/ada")).toBe(false);
    expect(isReadablePost("https://www.linkedin.com/posts/ada_activity-1")).toBe(false);
  });

  it("asks the post's own platform", async () => {
    const hosts: string[] = [];
    const fetch = async (url: string) => {
      hosts.push(new URL(url).host);
      return new Response(null, { status: 500 });
    };
    await readPost(fetch, LINK, NOW);
    await readPost(fetch, "https://bsky.app/profile/ada.example/post/3kabc", NOW);
    expect(hosts).toEqual(["publish.x.com", "public.api.bsky.app"]);
  });
});

describe("checkXPosts", () => {
  /** X with a status for each post id; 200 for the others. */
  const statuses = (by: Record<string, number>, others = 200) =>
    vi.fn(async (raw: string) => {
      const id = new URL(new URL(raw).searchParams.get("url") ?? "").pathname.split("/").at(-1);
      return new Response(null, { status: by[id ?? ""] ?? others });
    });
  const posts = [{ version: "1" }, { version: "2" }, { version: "3" }];
  const [one, two, three] = posts;

  it("tells a post still there from one deleted or hidden", async () => {
    const fetch = statuses({ "2": 404, "3": 403 });
    expect(await checkXPosts(fetch, posts)).toEqual([
      { post: one, gone: null },
      { post: two, gone: "deleted" },
      { post: three, gone: "hidden" },
    ]);
    expect(fetch).toHaveBeenCalledTimes(3);
  });

  it("leaves out a post X didn't answer for", async () => {
    expect(await checkXPosts(statuses({ "2": 429 }), posts)).toEqual([
      { post: one, gone: null },
      { post: three, gone: null },
    ]);
  });

  it("believes that all are gone only while X still finds its oldest post", async () => {
    const gone = { "1": 404, "2": 404, "3": 404 };
    expect((await checkXPosts(statuses(gone), posts)).map((c) => c.gone)).toEqual([
      "deleted",
      "deleted",
      "deleted",
    ]);
    // X moved the address, or refuses us: every post would look deleted.
    expect(await checkXPosts(statuses(gone, 404), posts)).toEqual([]);
    expect(await checkXPosts(statuses({}, 403), posts)).toEqual([]);
  });
});
