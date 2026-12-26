import type { PostToCheck } from "@papertwig/db/testimonial-check";
import { describe, expect, it, vi } from "vitest";
import { checkPosts, POSTS_CHECK, POSTS_PER_RUN } from "./post-check.ts";

// Phase 10: the daily look at Verified posts, with Bluesky and the database as stand-ins.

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

function deps(posts: PostToCheck[], fetch: ReturnType<typeof bluesky>) {
  return {
    due: vi.fn(async () => posts),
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
    const d = deps(due(POSTS_PER_RUN), bluesky());
    await checkPosts(d);
    expect(d.later.mock.calls).toEqual([[POSTS_CHECK, 0]]);
  });

  it("changes nothing when Bluesky doesn't answer, and stops asking", async () => {
    const d = deps(
      due(POSTS_PER_RUN),
      vi.fn(async () => new Response("", { status: 503 })),
    );
    await checkPosts(d);
    expect(d.fetch).toHaveBeenCalledOnce();
    expect(d.save).not.toHaveBeenCalled();
    expect(d.later).not.toHaveBeenCalled();
  });

  it("asks nobody when nothing is due", async () => {
    const d = deps([], bluesky());
    await checkPosts(d);
    expect(d.fetch).not.toHaveBeenCalled();
  });
});
