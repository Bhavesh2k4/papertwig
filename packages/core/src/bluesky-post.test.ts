import { describe, expect, it, vi } from "vitest";
import {
  type BlueskyFetch,
  checkBlueskyPosts,
  isBlueskyPost,
  readBlueskyPhoto,
  readBlueskyPost,
} from "./bluesky-post.ts";

// Phase 10: a Bluesky post read from its link, and the daily check that it is still there.
// Bluesky is a stand-in: no test reaches it.

const NOW = new Date("2026-12-26T12:00:00Z");
const DID = "did:plc:ada000000000000000000000";
const LINK = "https://bsky.app/profile/ada.example/post/3kabc";
const PHOTO = `https://cdn.bsky.app/img/avatar/plain/${DID}/bafphoto`;

type Over = { author?: object; record?: object; cid?: string; key?: string; indexedAt?: string };
const post = (over: Over = {}) => ({
  uri: `at://${DID}/app.bsky.feed.post/${over.key ?? "3kabc"}`,
  cid: over.cid ?? "bafy1",
  indexedAt: over.indexedAt ?? "2026-12-20T10:00:01.000Z",
  author: {
    did: DID,
    handle: "ada.example",
    displayName: "Ada Lovelace",
    avatar: PHOTO,
    labels: [],
    ...over.author,
  },
  record: {
    text: "Papertwig saved me a week.",
    createdAt: "2026-12-20T10:00:00.000Z",
    ...over.record,
  },
});

/** Bluesky, with these posts; every request it got is in `asked`. */
function bluesky(posts: unknown[], status = 200) {
  const asked: URL[] = [];
  const fetch: BlueskyFetch = async (raw) => {
    const url = new URL(raw);
    asked.push(url);
    if (url.pathname.endsWith("resolveHandle")) {
      return url.searchParams.get("handle") === "ada.example"
        ? Response.json({ did: DID })
        : Response.json({ error: "InvalidRequest" }, { status: 400 });
    }
    return Response.json({ posts }, { status });
  };
  return { fetch, asked };
}

describe("isBlueskyPost", () => {
  it("takes a post by handle or permanent id, and nothing else", () => {
    expect(isBlueskyPost(LINK)).toBe(true);
    expect(isBlueskyPost(`https://bsky.app/profile/${DID}/post/3kabc`)).toBe(true);
    for (const link of [
      "https://bsky.app/profile/ada.example",
      "https://bsky.app/profile/ada.example/feed/cats",
      "https://bsky.app/profile/ada.example/post/3kabc/liked-by",
      "https://bsky.app.evil.example/profile/ada.example/post/3kabc",
      "https://x.com/profile/ada/post/3kabc",
      "",
    ]) {
      expect(isBlueskyPost(link), link).toBe(false);
    }
  });
});

describe("readBlueskyPost", () => {
  it("gives the post's own words, name, handle, date and fingerprint, at a lasting link", async () => {
    const { fetch, asked } = bluesky([post()]);
    expect(await readBlueskyPost(fetch, LINK, NOW)).toEqual({
      ok: true,
      post: {
        platform: "bluesky",
        url: `https://bsky.app/profile/${DID}/post/3kabc`,
        text: "Papertwig saved me a week.",
        name: "Ada Lovelace",
        handle: "@ada.example",
        postedOn: "2026-12-20",
        version: "bafy1",
        photo: PHOTO.replace("/avatar/", "/avatar_thumbnail/"),
      },
    });
    expect(asked.map((u) => u.host)).toEqual(["public.api.bsky.app", "public.api.bsky.app"]);
    // Its permanent id needs no lookup, and gives the same link.
    const direct = bluesky([post()]);
    const read = await readBlueskyPost(
      direct.fetch,
      `https://bsky.app/profile/${DID}/post/3kabc`,
      NOW,
    );
    expect(read).toMatchObject({ post: { url: `https://bsky.app/profile/${DID}/post/3kabc` } });
    expect(direct.asked).toHaveLength(1);
  });

  it("uses the handle without a name, and no handle when it stopped working", async () => {
    const unnamed = await readBlueskyPost(
      bluesky([post({ author: { displayName: " ", avatar: undefined } })]).fetch,
      LINK,
      NOW,
    );
    expect(unnamed).toMatchObject({ post: { name: "ada.example", photo: null } });
    const broken = await readBlueskyPost(
      bluesky([post({ author: { handle: "handle.invalid" } })]).fetch,
      LINK,
      NOW,
    );
    expect(broken).toMatchObject({ post: { name: "Ada Lovelace", handle: "" } });
    const long = await readBlueskyPost(
      bluesky([post({ author: { displayName: "😀".repeat(64) } })]).fetch,
      LINK,
      NOW,
    );
    expect(long).toMatchObject({ post: { name: "😀".repeat(40) } });
  });

  it("does not believe a date later than Bluesky saw the post, or an impossible one", async () => {
    for (const createdAt of ["2030-01-01T00:00:00Z", "1970-01-01T00:00:00Z", "yesterday"]) {
      const read = await readBlueskyPost(
        bluesky([post({ record: { createdAt } })]).fetch,
        LINK,
        NOW,
      );
      expect(read, createdAt).toMatchObject({ post: { postedOn: "2026-12-20" } });
    }
  });

  it("takes a photo from Bluesky's own address only", async () => {
    const read = await readBlueskyPost(
      bluesky([post({ author: { avatar: "https://evil.example/img/avatar/a" } })]).fetch,
      LINK,
      NOW,
    );
    expect(read).toMatchObject({ ok: true, post: { photo: null } });
  });

  it("says why it can't: gone, signed-in only, no words, or no answer", async () => {
    const problem = async (fetch: BlueskyFetch, link = LINK) => {
      const read = await readBlueskyPost(fetch, link, NOW);
      return read.ok ? null : read.problem;
    };
    expect(await problem(bluesky([]).fetch)).toBe("not_found");
    expect(
      await problem(bluesky([post()]).fetch, "https://bsky.app/profile/no.one/post/3kabc"),
    ).toBe("not_found");
    const hidden = post({ author: { labels: [{ val: "!no-unauthenticated" }] } });
    expect(await problem(bluesky([hidden]).fetch)).toBe("hidden");
    expect(await problem(bluesky([post({ record: { text: " " } })]).fetch)).toBe("no_words");
    expect(await problem(bluesky([], 500).fetch)).toBe("unavailable");
    expect(await problem(bluesky([{ odd: true }]).fetch)).toBe("unavailable");
    expect(await problem(async () => new Response("<html>"))).toBe("unavailable");
    expect(await problem(vi.fn().mockRejectedValue(new Error("network")))).toBe("unavailable");
  });

  it("asks Bluesky nothing for another link", async () => {
    const { fetch, asked } = bluesky([post()]);
    expect(await readBlueskyPost(fetch, "https://x.com/ada/status/1", NOW)).toEqual({
      ok: false,
      problem: "not_found",
    });
    expect(asked).toEqual([]);
  });
});

describe("readBlueskyPhoto", () => {
  it("gives the bytes, or null when there are none to be had", async () => {
    const ok = await readBlueskyPhoto(async () => new Response(new Uint8Array([1, 2])), PHOTO);
    expect(ok).toEqual(new Uint8Array([1, 2]));
    expect(await readBlueskyPhoto(async () => new Response("", { status: 404 }), PHOTO)).toBeNull();
    expect(
      await readBlueskyPhoto(vi.fn().mockRejectedValue(new Error("network")), PHOTO),
    ).toBeNull();
  });
});

describe("checkBlueskyPosts", () => {
  const kept = (key: string) => ({
    url: `https://bsky.app/profile/${DID}/post/${key}`,
    version: "bafy1",
  });

  it("tells one still there from one deleted, changed or hidden, in one request", async () => {
    const posts = [kept("same"), kept("gone"), kept("other"), kept("shy")];
    const { fetch, asked } = bluesky([
      post({ key: "same" }),
      post({ key: "other", cid: "bafy2" }),
      post({ key: "shy", author: { labels: [{ val: "!no-unauthenticated" }] } }),
    ]);
    const found = await checkBlueskyPosts(fetch, posts);
    expect(found?.map((f) => f.gone)).toEqual([null, "deleted", "changed", "hidden"]);
    expect(asked).toHaveLength(1);
    expect(asked[0]?.searchParams.getAll("uris")).toHaveLength(4);
  });

  it("never takes no answer for deleted", async () => {
    expect(await checkBlueskyPosts(bluesky([], 502).fetch, [kept("same")])).toBeNull();
    expect(
      await checkBlueskyPosts(vi.fn().mockRejectedValue(new Error("network")), [kept("same")]),
    ).toBeNull();
  });
});
