import { BLUESKY_BATCH, checkBlueskyPosts } from "@papertwig/core/bluesky-post";
import type { PostFetch } from "@papertwig/core/read-post";
import type { PostGone, SocialPlatform } from "@papertwig/core/testimonial-post";
import { checkXPosts, X_BATCH } from "@papertwig/core/x-post";
import type { PostToCheck } from "@papertwig/db/testimonial-check";
import { log } from "@papertwig/platform/log";
import type { Later } from "./handlers.ts";

// The daily look at Verified posts (Phase 10; db testimonial-check.ts): one that was deleted,
// changed or hidden comes off the walls. Started each hour by a queue message. A post its
// platform doesn't answer for is left as it was, and the next hour tries again. The database
// and fetch are passed in, so it is tested without them.

type Checked = { post: PostToCheck; gone: PostGone | null };
type Platform = {
  platform: SocialPlatform;
  /** Asked for together. */
  batch: number;
  /** In one run: at most a few dozen requests. A full run starts another. */
  run: number;
  /** The posts it answered for, or null for none. */
  check: (fetch: PostFetch, posts: PostToCheck[]) => Promise<Checked[] | null>;
};
export const PLATFORMS: readonly Platform[] = [
  { platform: "bluesky", batch: BLUESKY_BATCH, run: 4 * BLUESKY_BATCH, check: checkBlueskyPosts },
  { platform: "x", batch: X_BATCH, run: 4 * X_BATCH, check: checkXPosts },
];
export const POSTS_CHECK = { task: "posts.check" } as const;

export type PostCheckDeps = {
  due: (platform: SocialPlatform, limit: number) => Promise<PostToCheck[]>;
  fetch: PostFetch;
  save: (
    checks: { id: string; gone: PostGone | null }[],
  ) => Promise<{ gone: number; back: number; jobIds: string[] }>;
  later: Later;
};

export async function checkPosts(deps: PostCheckDeps): Promise<void> {
  let more = false;
  for (const platform of PLATFORMS) more = (await checkPlatform(deps, platform)) || more;
  if (more) deps.later(POSTS_CHECK, 0);
}

/** One platform's posts; whether there may be more of them to look at now. */
async function checkPlatform(
  deps: PostCheckDeps,
  { platform, batch, run, check }: Platform,
): Promise<boolean> {
  const due = await deps.due(platform, run);
  const total = { platform, checked: 0, gone: 0, back: 0 };
  for (let i = 0; i < due.length; i += batch) {
    const found = (await check(deps.fetch, due.slice(i, i + batch))) ?? [];
    // It is down, or asks us to slow down: no more until the next hour.
    if (found.length === 0) {
      log.warn("posts.check", { ...total, left: due.length - total.checked, error: "no_answer" });
      return false;
    }
    const saved = await deps.save(found.map(({ post, gone }) => ({ id: post.id, gone })));
    for (const id of saved.jobIds) deps.later({ id }, 0);
    total.checked += found.length;
    total.gone += saved.gone;
    total.back += saved.back;
  }
  if (due.length > 0) log.info("posts.check", total);
  return due.length === run;
}
