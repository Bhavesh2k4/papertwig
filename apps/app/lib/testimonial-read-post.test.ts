import { describe, expect, it, vi } from "vitest";
import { type AddPostDeps, handleAddPost } from "./testimonial-add.ts";
import { handleReadPost } from "./testimonial-read-post.ts";

// Phase 10: a Bluesky or X post shown before it is added, and added as its platform has it
// whatever the browser sent. Both are stand-ins.

const ORIGIN = "https://app.papertwig.test";
const KEY = "0190a000-0000-7000-8000-000000000002";
const DID = "did:plc:ada000000000000000000000";
const LINK = "https://bsky.app/profile/ada.example/post/3kabc";
const enc = new TextEncoder();
// biome-ignore format: one chunk per line
const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ...[0, 0, 0, 13], ...enc.encode("IHDR"), ...new Array(13).fill(0), 1, 2, 3, 4,
  ...[0, 0, 0, 0], ...enc.encode("IEND"), 1, 2, 3, 4,
]);

function bluesky(answer: { posts?: unknown[]; status?: number; photo?: Uint8Array | null } = {}) {
  const post = {
    uri: `at://${DID}/app.bsky.feed.post/3kabc`,
    cid: "bafy1",
    indexedAt: "2026-12-20T10:00:00.000Z",
    author: {
      did: DID,
      handle: "ada.example",
      displayName: "Ada Lovelace",
      avatar: `https://cdn.bsky.app/img/avatar/plain/${DID}/baf`,
    },
    record: { text: "Papertwig saved me a week.", createdAt: "2026-12-20T10:00:00.000Z" },
  };
  return vi.fn(async (raw: string) => {
    const url = new URL(raw);
    if (url.host === "cdn.bsky.app") {
      const photo = answer.photo === undefined ? PNG : answer.photo;
      return photo ? new Response(photo.slice()) : new Response("", { status: 404 });
    }
    if (url.pathname.endsWith("resolveHandle")) return Response.json({ did: DID });
    return Response.json({ posts: answer.posts ?? [post] }, { status: answer.status ?? 200 });
  });
}

const now = () => new Date("2026-12-26T12:00:00Z");
const json = async (res: Response) => ({
  status: res.status,
  body: (await res.json()) as Record<string, unknown>,
});

describe("reading a post before it is added", () => {
  const ask = (body: string, fetch = bluesky(), origin = ORIGIN) =>
    handleReadPost(
      new Request(`${ORIGIN}/api/posts/read`, { method: "POST", headers: { origin }, body }),
      { origin: ORIGIN, now, fetch },
    ).then(json);

  it("shows its words, name, handle, date and photo, the photo within the answer", async () => {
    const res = await ask(JSON.stringify({ link: `${LINK}?ref=share` }));
    expect(res).toEqual({
      status: 200,
      body: {
        ok: true,
        post: {
          platform: "bluesky",
          text: "Papertwig saved me a week.",
          name: "Ada Lovelace",
          handle: "@ada.example",
          postedOn: "2026-12-20",
          photo: expect.stringMatching(/^data:image\/png;base64,/),
        },
      },
    });
  });

  it("does without a photo that is missing or no image", async () => {
    for (const photo of [null, enc.encode("<svg onload=alert(1)>")]) {
      const res = await ask(JSON.stringify({ link: LINK }), bluesky({ photo }));
      expect(res.body).toMatchObject({ ok: true, post: { photo: null } });
    }
  });

  it("refuses another site and a bad request without asking Bluesky", async () => {
    const fetch = bluesky();
    expect((await ask(JSON.stringify({ link: LINK }), fetch, "https://evil.example")).status).toBe(
      403,
    );
    for (const body of ["", "{}", JSON.stringify({ link: "https://evil.example/post/1" })]) {
      expect((await ask(body, fetch)).status).toBe(400);
    }
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("adding a post that was filled in", () => {
  function deps(fetch = bluesky()) {
    return {
      origin: ORIGIN,
      newId: () => "t-1",
      now,
      fetch,
      putAvatar: vi.fn(async () => {}),
      removeAvatar: vi.fn(async () => {}),
      add: vi.fn<AddPostDeps["add"]>(async () => ({ ok: true, stored: true })),
    };
  }
  function add(d: AddPostDeps, values: Record<string, string>) {
    const form = new FormData();
    for (const [k, v] of Object.entries({ filled: "yes", submitKey: KEY, ...values })) {
      form.set(k, v);
    }
    form.set("avatar", new File(["not theirs"], "me.png"));
    const request = new Request(`${ORIGIN}/api/projects/p/testimonials/post`, {
      method: "POST",
      headers: { origin: ORIGIN },
      body: form,
    });
    return handleAddPost(request, d).then(json);
  }

  it("stores what Bluesky says, never what the browser sent", async () => {
    const d = deps();
    const res = await add(d, {
      link: LINK,
      permission: "yes",
      text: "The best thing ever made!",
      name: "Someone Famous",
      handle: "@famous",
      postedOn: "2020-01-01",
      version: "made-up",
    });
    expect(res).toEqual({ status: 201, body: { ok: true } });
    expect(d.add).toHaveBeenCalledWith(
      {
        id: "t-1",
        platform: "bluesky",
        url: `https://bsky.app/profile/${DID}/post/3kabc`,
        text: "Papertwig saved me a week.",
        name: "Ada Lovelace",
        handle: "@ada.example",
        postedOn: "2026-12-20",
        version: "bafy1",
        cardHeight: null,
        avatar: { contentType: "image/png", size: expect.any(Number) },
      },
      KEY,
    );
  });

  it("stores an X post as X has it, with no photo", async () => {
    const link = "https://x.com/ada/status/123";
    const d = {
      ...deps(),
      fetch: vi.fn(async () =>
        Response.json({
          url: link,
          author_name: "Ada Lovelace",
          html: `<blockquote class="twitter-tweet"><p lang="en" dir="ltr">Saved me a week.</p>&mdash; Ada Lovelace (@ada) <a href="${link}">December 20, 2026</a></blockquote>`,
        }),
      ),
    };
    const res = await add(d, { link: `${link}?s=20`, permission: "yes", text: "Made up!" });
    expect(res.status).toBe(201);
    expect(d.add).toHaveBeenCalledWith(
      {
        id: "t-1",
        platform: "x",
        url: link,
        text: "Saved me a week.",
        name: "Ada Lovelace",
        handle: "@ada",
        postedOn: "2026-12-20",
        version: "123",
        cardHeight: null,
        avatar: null,
      },
      KEY,
    );
    expect(d.putAvatar).not.toHaveBeenCalled();
  });

  it("needs the permission tick", async () => {
    const d = deps();
    const res = await add(d, { link: LINK });
    expect(res.status).toBe(400);
    expect(Object.keys(res.body.problems as object)).toEqual(["permission"]);
    expect(d.fetch).not.toHaveBeenCalled();
    expect(d.add).not.toHaveBeenCalled();
  });

  it("stores nothing when it can't be read any more, or is another platform's", async () => {
    for (const [fetch, link, status] of [
      [bluesky({ posts: [] }), LINK, 400],
      [bluesky({ status: 500 }), LINK, 503],
      [bluesky(), "https://www.linkedin.com/posts/ada_activity-1", 400],
    ] as const) {
      const d = deps(fetch);
      const res = await add(d, { link, permission: "yes" });
      expect(res.status, link).toBe(status);
      expect(res.body.problems).toHaveProperty("link");
      expect(d.add).not.toHaveBeenCalled();
      expect(d.putAvatar).not.toHaveBeenCalled();
    }
  });
});
