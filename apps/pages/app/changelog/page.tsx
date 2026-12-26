import { changelogPage, type PostTag, postTag, TAG_LABELS } from "@papertwig/core/changelog";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadRequestBoard, loadRequestChangelog } from "../feedback/board-data";
import { BoardFrame, BoardLocked, BoardNote, FRAME } from "../feedback/board-frame";
import { Posts, TagFilter, WORD } from "./post-parts";

export const dynamic = "force-dynamic";

type Search = { searchParams: Promise<Record<string, string | string[] | undefined>> };

// A project's changelog at `<project>.<pages domain>/changelog` (Phase 7 slice 6): the
// owner's published posts, newest first, in full, 20 a page, filtered by tag, with an RSS
// feed. Read from the board's changelog copy in KV (board-data.ts), so a view queries no
// database. A closed board is not found; a locked project's says it isn't open.

export async function generateMetadata(): Promise<Metadata> {
  const board = await loadRequestBoard();
  if (!board) return { title: "Page not found" };
  const name = board.snapshot.projectName;
  return {
    title: `Changelog · ${name}`,
    alternates: {
      types: { "application/rss+xml": [{ url: "/changelog/rss.xml", title: `${name} changelog` }] },
    },
  };
}

function href(tag: PostTag | undefined, page = 1): string {
  const query = new URLSearchParams();
  if (tag) query.set("tag", tag);
  if (page > 1) query.set("page", String(page));
  const search = query.toString();
  return search ? `/changelog?${search}` : "/changelog";
}

export default async function ChangelogPage({ searchParams }: Search) {
  const board = await loadRequestBoard();
  if (!board) notFound();
  const { snapshot } = board;
  const query = await searchParams;
  const tag = postTag(query.tag);
  const locked = snapshot.state === "locked";
  const all = locked ? [] : await loadRequestChangelog(board.projectSlug);
  const { posts, page, pages } = changelogPage(all, tag, query.page);

  if (locked) {
    return (
      <BoardFrame snapshot={snapshot} current="changelog" page="Changelog">
        <BoardLocked />
      </BoardFrame>
    );
  }
  return (
    <BoardFrame snapshot={snapshot} current="changelog" page="Changelog">
      {all.length === 0 ? (
        <BoardNote>No updates yet. Check back soon.</BoardNote>
      ) : (
        <div className={FRAME}>
          <div className="flex items-center justify-between gap-4 border-b border-border px-5 sm:px-6">
            <TagFilter current={tag} href={href} />
            <a href="/changelog/rss.xml" className={WORD}>
              RSS<span className="sr-only"> feed</span>
            </a>
          </div>
          {posts.length === 0 && tag ? (
            <p className="px-5 py-12 text-center text-sm text-muted-foreground">
              No {TAG_LABELS[tag]} posts yet.
            </p>
          ) : (
            <Posts posts={posts} />
          )}
          {pages > 1 ? (
            <nav
              aria-label="Pages"
              className="flex justify-between gap-4 border-t border-border px-5 sm:px-6"
            >
              {page > 1 ? (
                <a href={href(tag, page - 1)} className={WORD}>
                  Newer posts
                </a>
              ) : (
                <span />
              )}
              {page < pages ? (
                <a href={href(tag, page + 1)} className={WORD}>
                  Older posts
                </a>
              ) : null}
            </nav>
          ) : null}
        </div>
      )}
    </BoardFrame>
  );
}
