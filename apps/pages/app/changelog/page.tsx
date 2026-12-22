import {
  changelogPage,
  POST_TAGS,
  type PostTag,
  postTag,
  TAG_LABELS,
} from "@papertwig/core/changelog";
import { MadeWith } from "@papertwig/ui/form";
import { PostBody } from "@papertwig/ui/post-body";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { badgeLink } from "@/lib/server.ts";
import { loadRequestBoard, loadRequestChangelog } from "../feedback/board-data";
import { BoardTabs } from "../feedback/status-badge";
import { PostMeta } from "./post-parts";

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

const LINK =
  "rounded-sm text-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring";

export default async function ChangelogPage({ searchParams }: Search) {
  const board = await loadRequestBoard();
  if (!board) notFound();
  const { snapshot } = board;
  const query = await searchParams;
  const tag = postTag(query.tag);
  const locked = snapshot.state === "locked";
  const all = locked ? [] : await loadRequestChangelog(board.projectSlug);
  const { posts, page, pages } = changelogPage(all, tag, query.page);
  const filters = [undefined, ...POST_TAGS] as const;

  return (
    <main className="flex min-h-dvh flex-col bg-background text-foreground">
      <div className="mx-auto grid w-full max-w-[720px] flex-1 content-start gap-8 px-4 py-10 sm:px-6 sm:py-14">
        <header className="grid gap-2">
          <p className="text-sm font-medium text-muted-foreground">{snapshot.projectName}</p>
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h1 className="text-[1.75rem] leading-tight font-medium tracking-[-0.015em]">
              Changelog
            </h1>
            {locked ? null : (
              <a href="/changelog/rss.xml" className={LINK}>
                RSS feed
              </a>
            )}
          </div>
          <BoardTabs current="changelog" />
        </header>
        {locked ? (
          <p role="status" className="text-lg text-muted-foreground">
            This board isn't open right now.
          </p>
        ) : (
          <>
            {all.length > 0 ? (
              <nav aria-label="Filter by tag" className="flex flex-wrap gap-2">
                {filters.map((t) => (
                  <a
                    key={t ?? "all"}
                    href={href(t)}
                    aria-current={t === tag ? "page" : undefined}
                    className="inline-flex min-h-11 items-center rounded-full border border-border px-4 text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:border-foreground aria-[current=page]:text-foreground"
                  >
                    {t ? TAG_LABELS[t] : "All"}
                  </a>
                ))}
              </nav>
            ) : null}
            {posts.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border px-4 py-10 text-center text-muted-foreground">
                {tag ? `No ${TAG_LABELS[tag]} posts yet.` : "No updates yet. Check back soon."}
              </p>
            ) : (
              <div className="grid gap-10">
                {posts.map((p) => (
                  <article
                    key={p.id}
                    aria-labelledby={`post-${p.id}`}
                    className="grid gap-3 border-b border-border pb-10 last:border-b-0 last:pb-0"
                    data-testid="changelog-post"
                  >
                    <h2 id={`post-${p.id}`} className="text-xl font-medium break-words">
                      <a
                        href={`/changelog/${p.slug}`}
                        className="rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        {p.title}
                      </a>
                    </h2>
                    <PostMeta post={p} />
                    <PostBody html={p.html} />
                  </article>
                ))}
              </div>
            )}
            {pages > 1 ? (
              <nav aria-label="Pages" className="flex justify-between gap-4">
                {page > 1 ? (
                  <a href={href(tag, page - 1)} className={LINK}>
                    Newer posts
                  </a>
                ) : (
                  <span />
                )}
                {page < pages ? (
                  <a href={href(tag, page + 1)} className={LINK}>
                    Older posts
                  </a>
                ) : null}
              </nav>
            ) : null}
          </>
        )}
      </div>
      {snapshot.badge ? (
        <div className="px-4 pb-4 sm:px-6 sm:pb-5">
          <MadeWith href={badgeLink()} />
        </div>
      ) : null}
    </main>
  );
}
