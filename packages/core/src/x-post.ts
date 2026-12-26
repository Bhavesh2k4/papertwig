import { z } from "zod";
import { xPostId } from "./post-card.ts";
import { shortName } from "./testimonial.ts";
import { addPostFields, type PostGone, postLink, type ReadPostResult } from "./testimonial-post.ts";

// An X post read from its link (Phase 10; owner, 2026-12-26) through X's free oEmbed
// address, which needs no key: the words, name, handle and day. It has no photo, and gives
// only the start of a long post, ending in "…". A wall shows X's own card (post-card.ts), with
// all of it; these words are for the owner's list, and for a visitor whose browser blocks X.
// Requests go to one fixed host. `fetch` is passed in, so it is tested without the network.

const OEMBED = "https://publish.x.com/oembed";
const TIMEOUT_MS = 8000;
/** X takes one post a request; this many are asked for at the same time. */
export const X_BATCH = 5;
/** X's first public posts, still there: when it "can't find" this one, the fault is X's. */
const KNOWN_POST = "20";

type XFetch = (url: string, init: RequestInit) => Promise<Response>;

const Answer = z.object({ url: z.string(), author_name: z.string(), html: z.string() });
const QUOTE =
  /^<blockquote class="twitter-tweet"[^>]*><p [^>]*>([\s\S]*?)<\/p>&mdash; [\s\S]*>([A-Z][a-z]+ \d{1,2}, \d{4})<\/a><\/blockquote>/;
const HANDLE = /^https:\/\/x\.com\/([A-Za-z0-9_]{1,20})\/status\//;

const ask = (fetch: XFetch, id: string): Promise<Response> =>
  fetch(
    `${OEMBED}?${new URLSearchParams({
      url: `https://x.com/i/status/${id}`,
      omit_script: "1",
      dnt: "true",
      lang: "en",
    })}`,
    {
      headers: { accept: "application/json" },
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    },
  );

/** The post at an X link as a testimonial, or why not. The link kept is X's own for it. */
export async function readXPost(fetch: XFetch, url: string, now: Date): Promise<ReadPostResult> {
  const refuse = (problem: Extract<ReadPostResult, { ok: false }>["problem"]): ReadPostResult => ({
    ok: false,
    problem,
  });
  const id = xPostId(url);
  if (!id) return refuse("not_found");
  let answer: z.infer<typeof Answer>;
  try {
    const res = await ask(fetch, id);
    if (res.status === 404) return refuse("not_found");
    if (res.status === 403) return refuse("hidden");
    if (!res.ok) return refuse("unavailable");
    answer = Answer.parse(await res.json());
  } catch {
    return refuse("unavailable");
  }
  const [, words, day] = QUOTE.exec(answer.html.trim()) ?? [];
  const link = postLink(answer.url);
  const [, handle] = HANDLE.exec(link?.url ?? "") ?? [];
  // Another shape than X's today: the owner can still type the post in.
  if (words === undefined || !day || !link || !handle) return refuse("unavailable");
  const fields = addPostFields(now).pick({ text: true, name: true, handle: true, postedOn: true });
  const read = fields.safeParse({
    text: plain(words),
    name: shortName(plain(answer.author_name) || handle),
    handle: `@${handle}`,
    postedOn: isoDay(day),
  });
  if (!read.success) return refuse("no_words");
  return { ok: true, post: { ...link, ...read.data, version: id, photo: null } };
}

/** "March 21, 2006" as 2006-03-21; "" when it is no date. */
function isoDay(day: string): string {
  const at = Date.parse(`${day} UTC`);
  return Number.isNaN(at) ? "" : new Date(at).toISOString().slice(0, 10);
}

const ENTITIES: Record<string, string> = {
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&nbsp;": " ",
  "&amp;": "&",
};

/** X's markup as the plain words: line breaks kept, the short links to its pictures left out. */
const plain = (html: string) =>
  html
    .replace(/<br\s*\/?>/g, "\n")
    .replace(/<a [^>]*>pic\.(?:twitter|x)\.com\/\w+<\/a>/g, "")
    .replace(/<[^>]*>/g, "")
    .replace(/&(?:lt|gt|quot|#39|nbsp|amp);/g, (e) => ENTITIES[e] ?? e)
    .trim();

/**
 * What became of posts read before, up to X_BATCH: those X answered for, null for one still
 * there. X says "not found" with its page for any wrong address, so it is believed only when
 * X finds another post at the same time: a move at X must not empty every wall. An edited
 * post isn't noticed; X's card shows the new words by itself.
 */
export async function checkXPosts<T extends { version: string }>(
  fetch: XFetch,
  posts: readonly T[],
): Promise<{ post: T; gone: PostGone | null }[]> {
  const status = async (id: string) => {
    try {
      return (await ask(fetch, id)).status;
    } catch {
      return 0;
    }
  };
  const answers = await Promise.all(
    posts.map(async (post) => ({ post, status: await status(post.version) })),
  );
  const missing = answers.some((a) => a.status === 404 || a.status === 403);
  const finds =
    answers.some((a) => a.status === 200) || (missing && (await status(KNOWN_POST)) === 200);
  return answers.flatMap(({ post, status }): { post: T; gone: PostGone | null }[] => {
    if (status === 200) return [{ post, gone: null }];
    if (!finds || (status !== 404 && status !== 403)) return [];
    return [{ post, gone: status === 404 ? "deleted" : "hidden" }];
  });
}
