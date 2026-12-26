import { ADD_TESTIMONIAL_ERRORS } from "@papertwig/core/testimonial";
import { ADD_POST_ERRORS } from "@papertwig/core/testimonial-post";
import { afterEach, describe, expect, it, vi } from "vitest";
import { type AddPostDeps, handleAddPost } from "./testimonial-add.ts";

// Phase 8 slice 6: a social post typed by hand, through the same checks as slice 2's add.
// One filled in from Bluesky is in testimonial-read-post.test.ts.

const ORIGIN = "https://app.papertwig.test";
const KEY = "0190a000-0000-7000-8000-000000000002";
const enc = new TextEncoder();

// biome-ignore format: one chunk per line
const PNG = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  ...[0, 0, 0, 13], ...enc.encode("IHDR"), ...new Array(13).fill(0), 1, 2, 3, 4,
  ...[0, 0, 0, 0], ...enc.encode("IEND"), 1, 2, 3, 4,
]);

const fields = {
  link: "https://www.linkedin.com/posts/ada_activity-1?utm_source=share",
  text: "Papertwig saved me a week.",
  name: "Ada Lovelace",
  handle: "",
  postedOn: "2026-12-20",
  permission: "yes",
  submitKey: KEY,
};

function deps(over: Partial<AddPostDeps> = {}) {
  return {
    origin: ORIGIN,
    newId: () => "t-1",
    now: () => new Date("2026-12-22T12:00:00Z"),
    fetch: () => fetch("a typed post is never requested"),
    putAvatar: vi.fn(async () => {}),
    removeAvatar: vi.fn(async () => {}),
    add: vi.fn<AddPostDeps["add"]>(async () => ({ ok: true, stored: true })),
    ...over,
  };
}

function request(values: Record<string, string>, photo?: Uint8Array, origin = ORIGIN) {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  if (photo) f.set("avatar", new File([photo.slice()], "me.png"));
  return new Request(`${ORIGIN}/api/projects/p/testimonials/post`, {
    method: "POST",
    headers: { origin },
    body: f,
  });
}

async function json(res: Response) {
  return { status: res.status, body: (await res.json()) as Record<string, unknown> };
}

afterEach(() => vi.unstubAllGlobals());

describe("adding a social post", () => {
  it("stores it with its platform and clean link, and never requests the link", async () => {
    // Any request from the server fails the test.
    const fetch = vi.fn(() => {
      throw new Error("the server must not request the post's link");
    });
    vi.stubGlobal("fetch", fetch);
    const d = deps();
    const res = await json(await handleAddPost(request({ ...fields, handle: "@ada" }, PNG), d));
    expect(res).toEqual({ status: 201, body: { ok: true } });
    expect(fetch).not.toHaveBeenCalled();
    expect(d.putAvatar).toHaveBeenCalledOnce();
    expect(d.add).toHaveBeenCalledWith(
      {
        id: "t-1",
        platform: "linkedin",
        url: "https://www.linkedin.com/posts/ada_activity-1",
        text: "Papertwig saved me a week.",
        name: "Ada Lovelace",
        handle: "@ada",
        postedOn: "2026-12-20",
        version: null,
        cardHeight: null,
        avatar: { contentType: "image/png", size: expect.any(Number) },
      },
      KEY,
    );
  });

  it("keeps LinkedIn's card height only for a post LinkedIn has a card for", async () => {
    const post = "https://www.linkedin.com/posts/ada-activity-7051261152680366080-rOOf";
    for (const [link, kept] of [
      [post, 420],
      ["https://www.linkedin.com/in/ada", null],
      ["https://x.com/ada/status/1", null],
    ] as const) {
      const add = vi.fn<AddPostDeps["add"]>(async () => ({ ok: true, stored: true }));
      await handleAddPost(request({ ...fields, link, cardHeight: "420" }), deps({ add }));
      expect(add.mock.calls[0]?.[0].cardHeight, link).toBe(kept);
    }
    const d = deps();
    const bad = request({ ...fields, link: post, cardHeight: "9000" });
    expect((await handleAddPost(bad, d)).status).toBe(400);
    expect(d.add).not.toHaveBeenCalled();
  });

  it("stores nothing without the permission tick", async () => {
    const d = deps();
    const { permission: _, ...unticked } = fields;
    const res = await json(await handleAddPost(request(unticked, PNG), d));
    expect(res.status).toBe(400);
    expect(res.body.problems).toEqual({ permission: ADD_POST_ERRORS.permission });
    expect(d.add).not.toHaveBeenCalled();
    expect(d.putAvatar).not.toHaveBeenCalled();
  });

  it("refuses a link that is not on the platform's own host", async () => {
    const d = deps();
    for (const link of ["https://linkedin.com.evil.example/posts/1", "http://x.com/a/status/1"]) {
      const res = await json(await handleAddPost(request({ ...fields, link }), d));
      expect(res.body.problems, link).toEqual({ link: ADD_POST_ERRORS.link });
    }
    expect(d.add).not.toHaveBeenCalled();
  });

  it("refuses another site's request", async () => {
    const d = deps();
    const res = await json(
      await handleAddPost(request(fields, undefined, "https://evil.example"), d),
    );
    expect(res).toEqual({
      status: 403,
      body: { ok: false, message: ADD_TESTIMONIAL_ERRORS.badRequest },
    });
    expect(d.add).not.toHaveBeenCalled();
  });

  it("says when the post is there already, and removes the photo", async () => {
    const d = deps({ add: vi.fn(async () => ({ ok: false, error: "duplicate" }) as const) });
    const res = await json(await handleAddPost(request(fields, PNG), d));
    expect(res).toEqual({
      status: 409,
      body: {
        ok: false,
        message: ADD_POST_ERRORS.duplicate,
        problems: { link: ADD_POST_ERRORS.duplicate },
      },
    });
    expect(d.removeAvatar).toHaveBeenCalledWith("t-1");
  });

  it("refuses a locked project and a full plan; a repeat is stored once", async () => {
    const locked = await json(
      await handleAddPost(
        request(fields),
        deps({ add: async () => ({ ok: false, error: "locked" }) }),
      ),
    );
    expect(locked).toMatchObject({ status: 403, body: { message: ADD_TESTIMONIAL_ERRORS.locked } });
    const full = await json(
      await handleAddPost(
        request(fields),
        deps({ add: async () => ({ ok: false, error: "full", limit: 15 }) }),
      ),
    );
    expect(full.status).toBe(403);
    expect(full.body.message).toContain("Your plan holds 15 testimonials");
    const d = deps({ add: vi.fn(async () => ({ ok: true, stored: false }) as const) });
    expect((await handleAddPost(request(fields, PNG), d)).status).toBe(201);
    expect(d.removeAvatar).toHaveBeenCalledWith("t-1");
  });
});
