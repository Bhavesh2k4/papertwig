import { z } from "zod";
import { TESTIMONIAL_NAME_MAX } from "./testimonial.ts";
import {
  addPostFields,
  FIRST_POST_DAY,
  HANDLE_MAX,
  POST_URL_MAX,
  type PostGone,
  postLink,
  type ReadPost,
  type ReadPostProblem,
} from "./testimonial-post.ts";

// A Bluesky post read from its link (Phase 10; owner, 2026-12-26), so the words, name, date
// and photo are the post's own and nobody types them. Bluesky's public API needs no key and
// answers for posts anyone can see. Used by the app when a post is added, and by the jobs
// Worker's daily check that it is still there. `fetch` is passed in, so it is tested
// without the network. Requests go to two fixed hosts only, never to an address from a link.

const API = "https://public.api.bsky.app/xrpc";
const PHOTOS = "https://cdn.bsky.app/img/avatar/";
const TIMEOUT_MS = 8000;
/** Bluesky's getPosts takes at most this many. */
export const BLUESKY_BATCH = 25;
/** An account that asks apps not to show its posts to people who aren't signed in. */
const SIGNED_IN_ONLY = "!no-unauthenticated";

const DID = /^did:[a-z]+:[A-Za-z0-9._:-]+$/;
const POST_PATH = /^\/profile\/([A-Za-z0-9.:_-]{1,253})\/post\/([A-Za-z0-9._~-]{1,64})$/;

export type BlueskyFetch = (url: string, init: RequestInit) => Promise<Response>;

const Post = z.object({
  uri: z.string(),
  cid: z.string().min(1).max(200),
  indexedAt: z.iso.datetime({ offset: true }),
  author: z.object({
    did: z.string().regex(DID),
    handle: z.string(),
    displayName: z.string().optional(),
    avatar: z.string().optional(),
    labels: z.array(z.object({ val: z.string() })).default([]),
  }),
  record: z.object({ text: z.string(), createdAt: z.string() }),
});
type Post = z.infer<typeof Post>;
const Posts = z.object({ posts: z.array(Post) });

/** The account (a handle or its permanent id) and the post's key in a bsky.app link. */
function parts(url: string): { actor: string; key: string } | null {
  if (postLink(url)?.platform !== "bluesky") return null;
  const [, actor, key] = POST_PATH.exec(new URL(url).pathname) ?? [];
  return actor && key ? { actor, key } : null;
}

/** Whether a post's link can be read: a Bluesky post, not a profile or a feed. */
export const isBlueskyPost = (url: string): boolean => parts(url) !== null;

const uriOf = (did: string, key: string) => `at://${did}/app.bsky.feed.post/${key}`;

function get(fetch: BlueskyFetch, method: string, params: [string, string][]): Promise<Response> {
  return fetch(`${API}/${method}?${new URLSearchParams(params)}`, {
    headers: { accept: "application/json" },
    redirect: "manual",
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
}

/** The posts still there among `uris`; null when Bluesky didn't answer as it should. */
async function getPosts(fetch: BlueskyFetch, uris: readonly string[]): Promise<Post[] | null> {
  try {
    const res = await get(
      fetch,
      "app.bsky.feed.getPosts",
      uris.map((u) => ["uris", u]),
    );
    if (!res.ok) return null;
    return Posts.safeParse(await res.json()).data?.posts ?? null;
  } catch {
    return null;
  }
}

const signedInOnly = (post: Post) => post.author.labels.some((l) => l.val === SIGNED_IN_ONLY);

/**
 * The post at a bsky.app link as a testimonial, or why not. Its link is kept with the
 * account's permanent id, so it still works when they change their handle, and one post is
 * one link however it was pasted.
 */
export async function readBlueskyPost(
  fetch: BlueskyFetch,
  url: string,
  now: Date,
): Promise<{ ok: true; post: ReadPost } | { ok: false; problem: ReadPostProblem }> {
  const refuse = (problem: ReadPostProblem) => ({ ok: false, problem }) as const;
  const at = parts(url);
  if (!at) return refuse("not_found");
  let did = at.actor;
  if (!DID.test(did)) {
    try {
      const res = await get(fetch, "com.atproto.identity.resolveHandle", [["handle", did]]);
      if (res.status === 400) return refuse("not_found");
      const found = z.object({ did: z.string().regex(DID) }).safeParse(await res.json());
      if (!res.ok || !found.success) return refuse("unavailable");
      did = found.data.did;
    } catch {
      return refuse("unavailable");
    }
  }
  const posts = await getPosts(fetch, [uriOf(did, at.key)]);
  if (!posts) return refuse("unavailable");
  const [post] = posts;
  if (!post) return refuse("not_found");
  if (signedInOnly(post)) return refuse("hidden");
  return asTestimonial(post, `https://bsky.app/profile/${did}/post/${at.key}`, now);
}

function asTestimonial(
  { cid, author, record, indexedAt }: Post,
  url: string,
  now: Date,
): { ok: true; post: ReadPost } | { ok: false; problem: ReadPostProblem } {
  // The author's app writes createdAt, so one later than Bluesky saw it, or from before
  // there were social posts, is not believed.
  const written = Date.parse(record.createdAt);
  const seen = Date.parse(indexedAt);
  const postedAt = new Date(written >= Date.parse(FIRST_POST_DAY) ? Math.min(written, seen) : seen);
  const handle = `@${author.handle}`;
  const fields = addPostFields(now).pick({ text: true, name: true, handle: true, postedOn: true });
  const read = fields.safeParse({
    text: record.text,
    name: shortName(author.displayName?.trim() || author.handle),
    // Bluesky's word for a handle that stopped working.
    handle: author.handle === "handle.invalid" || handle.length > HANDLE_MAX ? "" : handle,
    postedOn: postedAt.toISOString().slice(0, 10),
  });
  if (!read.success || url.length > POST_URL_MAX) return { ok: false, problem: "no_words" };
  const photo = author.avatar?.startsWith(PHOTOS)
    ? author.avatar.replace("/img/avatar/", "/img/avatar_thumbnail/")
    : null;
  return { ok: true, post: { platform: "bluesky", url, ...read.data, version: cid, photo } };
}

/** The name up to TESTIMONIAL_NAME_MAX, without cutting an emoji in half. */
function shortName(name: string): string {
  let short = "";
  for (const letter of name) {
    if (short.length + letter.length > TESTIMONIAL_NAME_MAX) break;
    short += letter;
  }
  return short;
}

/** The author's photo (128 pixels) from `ReadPost.photo`; null when it can't be had. */
export async function readBlueskyPhoto(
  fetch: BlueskyFetch,
  photo: string,
): Promise<Uint8Array | null> {
  try {
    const res = await fetch(photo, {
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return res.ok ? new Uint8Array(await res.arrayBuffer()) : null;
  } catch {
    return null;
  }
}

/**
 * What became of posts read before, up to BLUESKY_BATCH: null for one still as it was. A
 * Bluesky that doesn't answer gives null for the whole batch: it never means "deleted".
 */
export async function checkBlueskyPosts<T extends { url: string; version: string }>(
  fetch: BlueskyFetch,
  posts: readonly T[],
): Promise<{ post: T; gone: PostGone | null }[] | null> {
  const uri = (p: T) => {
    const at = parts(p.url);
    return at ? uriOf(at.actor, at.key) : null;
  };
  const found = await getPosts(
    fetch,
    posts.map(uri).filter((u) => u !== null),
  );
  if (!found) return null;
  const byUri = new Map(found.map((p) => [p.uri, p]));
  return posts.map((post) => {
    const now = byUri.get(uri(post) ?? "");
    if (!now) return { post, gone: "deleted" };
    if (now.cid !== post.version) return { post, gone: "changed" };
    return { post, gone: signedInOnly(now) ? "hidden" : null };
  });
}
