import type { SocialPlatform } from "@papertwig/core/testimonial-post";
import type { PostToCheck } from "@papertwig/db/testimonial-check";
import { describe, expect, it, vi } from "vitest";
import { checkPosts, PLATFORMS, POSTS_CHECK } from "./post-check.ts";

// Phase 10: the daily look at Verified posts, with Bluesky, X and the database as stand-ins.

const RUN = Object.fromEntries(PLATFORMS.map((p) => [p.platform, p.run]));

const DID = "did:plc:ada000000000000000000000";
const due = (n: number): PostToCheck[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `t-${i}`,
    url: `https://bsky.app/profile/${DID}/post/k${i}`,
    version: "bafy1",
  }));

/** Bluesky with every post asked for, but those in `missing`. */
const bluesky = (missing: string[] = []) =>
  vi.fn(async (raw: string) =>
    Response.json({
      posts: new URL(raw).searchParams
        .getAll("uris")
        .filter((uri) => !missing.some((k) => uri.endsWith(`/${k}`)))
        .map((uri) => ({
          uri,
          cid: "bafy1",
          indexedAt: "2026-12-20T10:00:00.000Z",
          author: { did: DID, handle: "ada.example" },
          record: { text: "Hi", createdAt: "2026-12-20T10:00:00.000Z" },
        })),
    }),
  );

function deps(
  posts: PostToCheck[],
  fetch: (url: string) => Promise<Response>,
  platform: SocialPlatform = "bluesky",
) {
  return {
    due: vi.fn(async (asked: SocialPlatform) => (asked === platform ? posts : [])),
    fetch,
    save: vi.fn(async (checks: { id: string; gone: string | null }[]) => ({
      gone: checks.filter((c) => c.gone).length,
      back: 0,
      jobIds: checks.filter((c) => c.gone).map((c) => `job-${c.id}`),
    })),
    later: vi.fn(),
  };
}

describe("checkPosts", () => {
  it("asks for 25 at a time, saves what it found and queues the jobs", async () => {
    const d = deps(due(30), bluesky(["k3", "k27"]));
    await checkPosts(d);
    expect(d.fetch).toHaveBeenCalledTimes(2);
    expect(d.save.mock.calls.map(([c]) => c.length)).toEqual([25, 5]);
    expect(d.save.mock.calls[0]?.[0][3]).toEqual({ id: "t-3", gone: "deleted" });
    expect(d.later.mock.calls).toEqual([
      [{ id: "job-t-3" }, 0],
      [{ id: "job-t-27" }, 0],
    ]);
  });

  it("starts another run after a full one", async () => {
    const d = deps(due(RUN.bluesky ?? 0), bluesky());
    await checkPosts(d);
    expect(d.later.mock.calls).toEqual([[POSTS_CHECK, 0]]);
  });

  it("changes nothing when Bluesky doesn't answer, and stops asking", async () => {
    const d = deps(
      due(RUN.bluesky ?? 0),
      vi.fn(async () => new Response("", { status: 503 })),
    );
    await checkPosts(d);
    expect(d.fetch).toHaveBeenCalledOnce();
    expect(d.save).not.toHaveBeenCalled();
    expect(d.later).not.toHaveBeenCalled();
  });

  it("asks nobody when nothing is due", async () => {
    const fetch = bluesky();
    await checkPosts(deps([], fetch));
    expect(fetch).not.toHaveBeenCalled();
  });

  const xPosts = (n: number): PostToCheck[] =>
    Array.from({ length: n }, (_, i) => ({
      id: `x-${i}`,
      url: `https://x.com/ada/status/${100 + i}`,
      version: `${100 + i}`,
    }));
  const x = (by: Record<string, number>) =>
    vi.fn(async (raw: string) => {
      const id = new URL(raw).searchParams.get("url")?.split("/").at(-1) ?? "";
      return new Response(null, { status: by[id] ?? 200 });
    });

  it("asks X for each of its posts, and goes on past one X doesn't answer for", async () => {
    const fetch = x({ "101": 404, "102": 500 });
    const d = deps(xPosts(7), fetch, "x");
    await checkPosts(d);
    expect(fetch).toHaveBeenCalledTimes(7);
    const saved = d.save.mock.calls.flatMap(([c]) => c);
    expect(saved.map((c) => c.id)).toEqual(["x-0", "x-1", "x-3", "x-4", "x-5", "x-6"]);
    expect(saved[1]).toEqual({ id: "x-1", gone: "deleted" });
    expect(d.later.mock.calls).toEqual([[{ id: "job-x-1" }, 0]]);
  });

  it("looks at X's posts while Bluesky is down", async () => {
    const d = {
      ...deps([], async (raw) => new Response(null, { status: raw.includes("bsky") ? 503 : 200 })),
      due: vi.fn(async (p: SocialPlatform) => (p === "x" ? xPosts(1) : due(1))),
    };
    await checkPosts(d);
    expect(d.save.mock.calls).toEqual([[[{ id: "x-0", gone: null }]]]);
  });
});
