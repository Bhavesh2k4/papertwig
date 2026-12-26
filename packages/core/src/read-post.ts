import { type BlueskyFetch, isBlueskyPost, readBlueskyPost } from "./bluesky-post.ts";
import { xPostId } from "./post-card.ts";
import type { ReadPostResult } from "./testimonial-post.ts";
import { readXPost } from "./x-post.ts";

// The platforms a post is read from (Phase 10): Bluesky and X. The others are typed in.

export type PostFetch = BlueskyFetch;

/** Whether a post's link can be read, so the owner needn't type it. */
export const isReadablePost = (url: string): boolean => isBlueskyPost(url) || xPostId(url) !== null;

export const readPost = (fetch: PostFetch, url: string, now: Date): Promise<ReadPostResult> =>
  xPostId(url) ? readXPost(fetch, url, now) : readBlueskyPost(fetch, url, now);
