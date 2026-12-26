import { z } from "zod";
import { LINKEDIN_CARD } from "./post-card.ts";
import {
  ADD_TESTIMONIAL_ERRORS,
  firstProblems,
  TESTIMONIAL_NAME_MAX,
  TESTIMONIAL_TEXT_MAX,
  testimonialShape,
} from "./testimonial.ts";

// A social post as a testimonial (Phase 8 slice 6). The owner gives its link, on the
// platform's own host, and ticks that they have permission to show it. A Bluesky or X post is
// then read there (read-post.ts), carries the Verified mark and is checked daily; for the
// other platforms the owner types the words, name, handle and date, and there is no mark. A
// post has no rating.

export const SOCIAL_PLATFORMS = [
  "x",
  "linkedin",
  "reddit",
  "bluesky",
  "threads",
  "producthunt",
] as const;
export type SocialPlatform = (typeof SOCIAL_PLATFORMS)[number];

export const PLATFORM_NAMES: Record<SocialPlatform, string> = {
  x: "X",
  linkedin: "LinkedIn",
  reddit: "Reddit",
  bluesky: "Bluesky",
  threads: "Threads",
  producthunt: "Product Hunt",
};

/** Each platform's own hosts, exactly: no other subdomain, lookalike or short link. */
const HOSTS: Record<string, SocialPlatform> = {
  "x.com": "x",
  "www.x.com": "x",
  "mobile.x.com": "x",
  "twitter.com": "x",
  "www.twitter.com": "x",
  "mobile.twitter.com": "x",
  "linkedin.com": "linkedin",
  "www.linkedin.com": "linkedin",
  "reddit.com": "reddit",
  "www.reddit.com": "reddit",
  "old.reddit.com": "reddit",
  "bsky.app": "bluesky",
  "threads.net": "threads",
  "www.threads.net": "threads",
  "threads.com": "threads",
  "www.threads.com": "threads",
  "producthunt.com": "producthunt",
  "www.producthunt.com": "producthunt",
};

/** The link as pasted, and as stored (without its query or fragment). */
const LINK_INPUT_MAX = 2000;
export const POST_URL_MAX = 500;
export const HANDLE_MAX = 60;
/** LinkedIn, the oldest of them, started in 2003. */
export const FIRST_POST_DAY = "2003-01-01";

export type PostLink = { platform: SocialPlatform; url: string };

/**
 * The platform and the link to keep, or null: https on one of the platform's own hosts,
 * no user, password or port, and a page, not the home page. The query and fragment are
 * dropped (tracking such as `?s=20`), and so is a trailing slash, so a post is one link. Only
 * Product Hunt says there which review or comment of a product it is, so that is kept.
 */
export function postLink(raw: string): PostLink | null {
  const text = raw.trim();
  if (text.length > LINK_INPUT_MAX || !URL.canParse(text)) return null;
  const url = new URL(text);
  const platform = Object.hasOwn(HOSTS, url.hostname) ? HOSTS[url.hostname] : undefined;
  if (url.protocol !== "https:" || url.username || url.password || url.port || !platform) {
    return null;
  }
  const path = url.pathname.replace(/\/+$/, "");
  if (path === "") return null;
  const which = platform === "producthunt" ? productHuntPart(url.searchParams) : "";
  const kept = `https://${url.hostname}${path}${which}`;
  return kept.length > POST_URL_MAX ? null : { platform, url: kept };
}

function productHuntPart(query: URLSearchParams): string {
  for (const part of ["review", "comment"]) {
    const id = query.get(part);
    if (id && /^\d{1,12}$/.test(id)) return `?${part}=${id}`;
  }
  return "";
}

/** Why a post read before is off the walls: gone, edited, or shown only to signed-in people. */
export const POST_GONE = ["deleted", "changed", "hidden"] as const;
export type PostGone = (typeof POST_GONE)[number];
/** What the check asks by: Bluesky's `cid`, where another is another text, or X's post id. */
export const POST_VERSION_MAX = 200;

/** A post as its platform gave it. `photo` is the author's, at the platform (X gives none). */
export type ReadPost = PostLink & {
  text: string;
  name: string;
  handle: string;
  postedOn: string;
  version: string;
  photo: string | null;
};

export type ReadPostProblem = "not_found" | "hidden" | "no_words" | "unavailable";
export type ReadPostResult = { ok: true; post: ReadPost } | { ok: false; problem: ReadPostProblem };
export function readPostError(problem: ReadPostProblem, platform: SocialPlatform): string {
  const on = PLATFORM_NAMES[platform];
  switch (problem) {
    case "not_found":
      return `We can’t find this post on ${on}. Check the link.`;
    case "no_words":
      return "This post has no words to show.";
    case "hidden":
      return `Its author doesn’t show it to everyone on ${on}, so we can’t read it.`;
    case "unavailable":
      return `${on} isn’t answering right now.`;
  }
}
/** When the owner may type the post in instead: it is there, or may be. */
export const canTypeInstead = (problem: ReadPostProblem) =>
  problem === "hidden" || problem === "unavailable";

/** `POST /api/posts/read`: a post before it is added; `photo` is a data URL. */
export const ReadPostInput = z.object({
  link: z.string().transform((v, ctx) => {
    const link = postLink(v);
    if (!link) ctx.addIssue({ code: "custom", message: ADD_POST_ERRORS.link });
    return link?.url ?? z.NEVER;
  }),
});
export type ReadPostResponse =
  | {
      ok: true;
      post: Pick<ReadPost, "platform" | "text" | "name" | "handle" | "postedOn" | "photo">;
    }
  | { ok: false; problem: ReadPostProblem };

// Payload of `testimonial.posts_gone`: posts that came off a project's walls, for the email.
export const PostsGonePayload = z.object({
  project: z.string(),
  slug: z.string(),
  count: z.int().min(1),
});
export type PostsGonePayload = z.infer<typeof PostsGonePayload>;

export const ADD_POST_ERRORS = {
  link: `Paste the post's link from ${SOCIAL_PLATFORMS.map((p) => PLATFORM_NAMES[p])
    .join(", ")
    .replace(/, (?=[^,]*$)/, " or ")}.`,
  text: `Paste their words, up to ${TESTIMONIAL_TEXT_MAX.toLocaleString("en-US")} characters.`,
  name: `Enter their name, up to ${TESTIMONIAL_NAME_MAX} characters.`,
  handle: `Enter their handle without spaces, up to ${HANDLE_MAX} characters, or leave it empty.`,
  postedOn: "Enter the date it was posted, no later than today.",
  permission: "Tick the box to confirm you have permission to show this post.",
  duplicate: "This post is in this project's testimonials already.",
} as const;

const shape = testimonialShape({ ...ADD_TESTIMONIAL_ERRORS, ...ADD_POST_ERRORS });

/** The day after `now` (UTC), so a post made today anywhere in the world is not "later". */
const latestDay = (now: Date) =>
  new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

/** The text fields of "Add a social post" (multipart, with an optional photo). */
export const addPostFields = (now: Date) =>
  z.object({
    link: z.string(ADD_POST_ERRORS.link).transform((v, ctx) => {
      const link = postLink(v);
      if (!link) ctx.addIssue({ code: "custom", message: ADD_POST_ERRORS.link });
      return link ?? z.NEVER;
    }),
    text: shape.text,
    name: shape.name,
    handle: z
      .string()
      .trim()
      .max(HANDLE_MAX, ADD_POST_ERRORS.handle)
      .regex(/^\S*$/, ADD_POST_ERRORS.handle)
      .default(""),
    postedOn: z.iso
      .date(ADD_POST_ERRORS.postedOn)
      .refine((d) => d >= FIRST_POST_DAY && d <= latestDay(now), ADD_POST_ERRORS.postedOn),
    /** LinkedIn's card as the owner set it, `LINKEDIN_CARD.width` wide; none is our card. */
    cardHeight: z.coerce.number().int().min(LINKEDIN_CARD.min).max(LINKEDIN_CARD.max).optional(),
    permission: z.literal("yes", ADD_POST_ERRORS.permission),
    /** Made once per add, so a retry is stored once. */
    submitKey: z.uuid(ADD_TESTIMONIAL_ERRORS.badRequest),
  });
export type AddPostFields = z.infer<ReturnType<typeof addPostFields>>;

/** The same for a post we read (`filled` is "yes"): its words are never taken from the browser. */
export const filledPostFields = (now: Date) =>
  addPostFields(now).pick({ link: true, permission: true, submitKey: true });

export type AddPostProblems = Partial<Record<keyof AddPostFields | "avatar", string>>;
export type AddPostResponse =
  | { ok: true }
  | { ok: false; message: string; problems?: AddPostProblems };

/** The first message for each field of the add. */
export function addPostProblems(issues: readonly z.core.$ZodIssue[]): AddPostProblems {
  return firstProblems(addPostFields(new Date()).shape, issues);
}
