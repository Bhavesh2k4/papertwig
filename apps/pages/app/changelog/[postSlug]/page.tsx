import { MadeWith } from "@papertwig/ui/form";
import { PostBody } from "@papertwig/ui/post-body";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { badgeLink } from "@/lib/server.ts";
import { loadRequestBoard, loadRequestChangelog } from "../../feedback/board-data";
import { BoardTabs } from "../../feedback/status-badge";
import { PostMeta } from "../post-parts";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ postSlug: string }> };

// One changelog post at `<project>.<pages domain>/changelog/<post>` (Phase 7 slice 6), from
// the board's changelog copy in KV like the list. A draft, an unpublished or deleted post,
// or one older than the copy's newest 200 is not found. Slice 7: the ideas the post shipped
// follow its body, each with its votes from the board's copy (an idea the copy no longer
// holds shows without a count).

async function find(postSlug: string) {
  const board = await loadRequestBoard();
  if (!board || board.snapshot.state === "locked") return null;
  const posts = await loadRequestChangelog(board.projectSlug);
  const post = posts.find((p) => p.slug === postSlug);
  return post ? { board, post } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const found = await find((await params).postSlug);
  if (!found) return { title: "Page not found" };
  return { title: `${found.post.title} · Changelog · ${found.board.snapshot.projectName}` };
}

export default async function PostPage({ params }: Props) {
  const found = await find((await params).postSlug);
  if (!found) notFound();
  const { board, post } = found;
  const votes = new Map(board.snapshot.ideas.map((i) => [i.id, i.votes]));

  return (
    <main className="flex min-h-dvh flex-col bg-background text-foreground">
      <div className="mx-auto grid w-full max-w-[720px] flex-1 content-start gap-8 px-4 py-10 sm:px-6 sm:py-14">
        <header className="grid gap-2">
          <p className="text-sm font-medium text-muted-foreground">{board.snapshot.projectName}</p>
          <BoardTabs current="changelog" />
        </header>
        <article aria-labelledby="post-title" className="grid gap-3">
          <h1
            id="post-title"
            className="text-[1.75rem] leading-tight font-medium tracking-[-0.015em] break-words"
          >
            {post.title}
          </h1>
          <PostMeta post={post} />
          <PostBody html={post.html} className="mt-2" />
        </article>
        {post.ideas?.length ? (
          <section aria-labelledby="shipped-title" className="grid gap-2 border-t pt-6">
            <h2 id="shipped-title" className="text-base font-medium">
              Shipped in this post
            </h2>
            <ul className="grid gap-1.5">
              {post.ideas.map((idea) => {
                const count = votes.get(idea.id);
                return (
                  <li key={idea.id} className="break-words">
                    <a
                      href={`/feedback/${idea.id}`}
                      className="rounded-sm underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {idea.title}
                    </a>
                    {count === undefined ? null : (
                      <span className="text-muted-foreground">
                        {" "}
                        · {count} {count === 1 ? "vote" : "votes"}
                      </span>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        ) : null}
        <a
          href="/changelog"
          className="justify-self-start rounded-sm text-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          All updates
        </a>
      </div>
      {board.snapshot.badge ? (
        <div className="px-4 pb-4 sm:px-6 sm:pb-5">
          <MadeWith href={badgeLink()} />
        </div>
      ) : null}
    </main>
  );
}
