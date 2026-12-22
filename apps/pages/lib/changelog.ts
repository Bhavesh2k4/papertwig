import {
  CHANGELOG_FEED_POSTS,
  type ChangelogPost,
  type ChangelogSnapshot,
  TAG_LABELS,
} from "@papertwig/core/changelog";
import { Feed } from "feed";

// A board's changelog for its pages (Phase 7 slice 6; ARCHITECTURE.md, Feedback board). Its
// own file, with KV and the database passed in, so it is tested without Workers. As for
// an idea's comments (idea-comments.ts):
// 1. The posts come from the board's KV copy (`changelog/<project>`): no Postgres query.
// 2. Only when that copy is missing are they read from Postgres, once, and the copy queued.

export type ChangelogDeps = {
  readFromKv: (projectSlug: string) => Promise<unknown>;
  readFromDb: (
    projectSlug: string,
  ) => Promise<{ boardId: string; workspaceId: string; copy: ChangelogSnapshot } | null>;
  /** Queues the copy; never throws. */
  rebuild: (found: { boardId: string; workspaceId: string }) => Promise<void>;
};

export async function loadChangelog(
  projectSlug: string,
  deps: ChangelogDeps,
): Promise<ChangelogPost[]> {
  const cached = await deps.readFromKv(projectSlug);
  if (isChangelog(cached)) return cached.posts;
  const read = await deps.readFromDb(projectSlug);
  if (!read) return [];
  await deps.rebuild(read);
  return read.copy.posts;
}

// A light shape check, as for the board (board.ts): only the jobs Worker writes it.
function isChangelog(value: unknown): value is ChangelogSnapshot {
  if (typeof value !== "object" || value === null) return false;
  const v = value as { v?: unknown; posts?: unknown };
  return v.v === 1 && Array.isArray(v.posts);
}

/**
 * The RSS feed at /changelog/rss.xml: the newest posts, each with its full text (already
 * safe HTML) and absolute links on `origin`, the host the feed was asked for.
 */
export function changelogFeed(
  posts: readonly ChangelogPost[],
  projectName: string,
  origin: string,
): string {
  const home = `${origin}/changelog`;
  const shown = posts.slice(0, CHANGELOG_FEED_POSTS);
  const feed = new Feed({
    title: `${projectName} changelog`,
    description: `What's new in ${projectName}.`,
    id: home,
    link: home,
    language: "en",
    generator: false,
    feedLinks: { rss: `${home}/rss.xml` },
    ...(shown[0] ? { updated: new Date(shown[0].publishedAt) } : {}),
  });
  for (const p of shown) {
    const link = `${home}/${p.slug}`;
    feed.addItem({
      title: p.title,
      id: link,
      link,
      date: new Date(p.publishedAt),
      description: p.html,
      category: p.tags.map((t) => ({ name: TAG_LABELS[t] })),
    });
  }
  return feed.rss2();
}
