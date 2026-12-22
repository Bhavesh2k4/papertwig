import { z } from "zod";
import { POST_IDEAS_MAX } from "./changelog-notice.ts";

// Acorn Feedback's changelog (Phase 7 slice 6; ARCHITECTURE.md, Feedback board): posts the
// owner writes in Markdown, kept as drafts until published, on the project's pages host at
// `/changelog`, each at `/changelog/<slug>`, with an RSS feed. Visitors read a KV copy
// (ChangelogSnapshot) that holds each post already rendered to safe HTML (core markdown.ts).

export const POST_TITLE_MAX = 120;
export const POST_BODY_MAX = 20_000;
export const POST_SLUG_MAX = 60;
/** Published posts the KV copy holds, newest first; older ones stay in the dashboard. */
export const CHANGELOG_SNAPSHOT_POSTS = 200;
/** Posts per page of the changelog, and in the RSS feed. */
export const CHANGELOG_PAGE_POSTS = 20;
export const CHANGELOG_FEED_POSTS = 20;

/** The fixed tags (owner, 2026-12-22), in the order they show. */
export const POST_TAGS = ["new", "improved", "fixed"] as const;
export const PostTag = z.enum(POST_TAGS, "Choose tags from the list.");
export type PostTag = z.infer<typeof PostTag>;
export const TAG_LABELS: Record<PostTag, string> = {
  new: "New",
  improved: "Improved",
  fixed: "Fixed",
};

export const POST_ERRORS = {
  title: `Give the post a title of up to ${POST_TITLE_MAX} characters.`,
  body: `Keep the post to ${POST_BODY_MAX.toLocaleString("en-GB")} characters.`,
  slug: "Use lower-case letters, numbers and dashes, like dark-mode-is-here.",
  tags: "Choose tags from the list.",
  ideaIds: `Link up to ${POST_IDEAS_MAX} ideas.`,
} as const;

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
/** Paths under /changelog that are not posts. */
const RESERVED_POST_SLUGS: ReadonlySet<string> = new Set(["rss", "feed", "page"]);

export const PostSlug = z
  .string()
  .trim()
  .toLowerCase()
  .max(POST_SLUG_MAX, POST_ERRORS.slug)
  .regex(SLUG_PATTERN, POST_ERRORS.slug)
  .refine((s) => !RESERVED_POST_SLUGS.has(s), POST_ERRORS.slug);

/** A post's address from its title: "Dark mode is here!" is dark-mode-is-here. */
export function postSlug(title: string): string {
  const slug = title
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, POST_SLUG_MAX - 4)
    .replace(/-+$/, "");
  if (!slug) return "post";
  return RESERVED_POST_SLUGS.has(slug) ? `${slug}-post` : slug;
}

/** What the owner's editor sends: a draft's fields (publishing is apart). */
export const PostInput = z.object({
  title: z.string().trim().min(1, POST_ERRORS.title).max(POST_TITLE_MAX, POST_ERRORS.title),
  body: z
    .string()
    .max(POST_BODY_MAX * 2, POST_ERRORS.body)
    .transform((b) => b.replace(/\r\n?/g, "\n"))
    .pipe(z.string().max(POST_BODY_MAX, POST_ERRORS.body)),
  /** Empty: made from the title. A published post's address no longer changes. */
  slug: z.union([z.literal(""), PostSlug]),
  tags: z
    .array(PostTag, POST_ERRORS.tags)
    .max(POST_TAGS.length, POST_ERRORS.tags)
    .transform((tags) => POST_TAGS.filter((t) => tags.includes(t))),
  /**
   * The ideas it shipped (slice 7), deduped. Ones not on this board are dropped when saved;
   * publishing marks them shipped and emails their voters.
   */
  ideaIds: z
    .array(z.uuid(POST_ERRORS.ideaIds), POST_ERRORS.ideaIds)
    .max(POST_IDEAS_MAX * 2, POST_ERRORS.ideaIds)
    .transform((ids) => [...new Set(ids)])
    .pipe(z.array(z.string()).max(POST_IDEAS_MAX, POST_ERRORS.ideaIds))
    .default([]),
});
export type PostInput = z.infer<typeof PostInput>;

export const PostId = z.uuid("That post was not found.");

/** What the public pages read from KV (`changelog/<project slug>`), newest first. */
export const ChangelogSnapshot = z.object({
  v: z.literal(1),
  posts: z.array(
    z.object({
      id: z.string(),
      slug: z.string(),
      title: z.string(),
      /** The body rendered by core renderMarkdown: safe to put in the page as it is. */
      html: z.string(),
      tags: z.array(PostTag),
      publishedAt: z.string(),
      updatedAt: z.string(),
      /** The ideas it shipped (slice 7) still on the board; left out when none. */
      ideas: z.array(z.object({ id: z.string(), title: z.string() })).optional(),
    }),
  ),
  builtAt: z.string(),
});
export type ChangelogSnapshot = z.infer<typeof ChangelogSnapshot>;
export type ChangelogPost = ChangelogSnapshot["posts"][number];

/** The changelog's tag filter from its address (`?tag=`), or none. */
export function postTag(value: unknown): PostTag | undefined {
  const parsed = PostTag.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}

/** One page of posts with `tag`, or all; the page number from `?page=`, from 1. */
export function changelogPage(
  posts: readonly ChangelogPost[],
  tag: PostTag | undefined,
  page: unknown,
): { posts: ChangelogPost[]; page: number; pages: number } {
  const listed = tag ? posts.filter((p) => p.tags.includes(tag)) : [...posts];
  const pages = Math.max(1, Math.ceil(listed.length / CHANGELOG_PAGE_POSTS));
  const asked = typeof page === "string" && /^\d{1,4}$/.test(page) ? Number(page) : 1;
  const current = Math.min(Math.max(1, asked), pages);
  const start = (current - 1) * CHANGELOG_PAGE_POSTS;
  return { posts: listed.slice(start, start + CHANGELOG_PAGE_POSTS), page: current, pages };
}
