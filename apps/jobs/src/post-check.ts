import { BLUESKY_BATCH, type BlueskyFetch, checkBlueskyPosts } from "@papertwig/core/bluesky-post";
import type { PostGone } from "@papertwig/core/testimonial-post";
import type { PostToCheck } from "@papertwig/db/testimonial-check";
import { log } from "@papertwig/platform/log";
import type { Later } from "./handlers.ts";

// The daily look at Verified posts (Phase 10; db testimonial-check.ts): one that was deleted,
// changed or hidden comes off the walls. Started each hour by a queue message. When Bluesky
// doesn't answer nothing is changed, and the next hour tries again. The database and fetch
// are passed in, so it is tested without them.

/** Four requests to Bluesky a run; a full run starts another. */
export const POSTS_PER_RUN = 4 * BLUESKY_BATCH;
export const POSTS_CHECK = { task: "posts.check" } as const;

export type PostCheckDeps = {
  due: (limit: number) => Promise<PostToCheck[]>;
  fetch: BlueskyFetch;
  save: (
    checks: { id: string; gone: PostGone | null }[],
  ) => Promise<{ gone: number; back: number; jobIds: string[] }>;
  later: Later;
};

export async function checkPosts(deps: PostCheckDeps): Promise<void> {
  const due = await deps.due(POSTS_PER_RUN);
  const total = { checked: 0, gone: 0, back: 0 };
  for (let i = 0; i < due.length; i += BLUESKY_BATCH) {
    const found = await checkBlueskyPosts(deps.fetch, due.slice(i, i + BLUESKY_BATCH));
    if (!found) {
      log.warn("posts.check", { ...total, left: due.length - i, error: "no_answer" });
      return;
    }
    const saved = await deps.save(found.map(({ post, gone }) => ({ id: post.id, gone })));
    for (const id of saved.jobIds) deps.later({ id }, 0);
    total.checked += found.length;
    total.gone += saved.gone;
    total.back += saved.back;
  }
  if (due.length === POSTS_PER_RUN) deps.later(POSTS_CHECK, 0);
  log.info("posts.check", total);
}
