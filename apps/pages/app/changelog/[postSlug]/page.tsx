import { PostBody } from "@papertwig/ui/post-body";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadRequestBoard, loadRequestChangelog } from "../../feedback/board-data";
import { BackLink, BOARD_LINK, BoardFrame, FRAME } from "../../feedback/board-frame";
import { PostRow } from "../post-parts";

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
    <BoardFrame snapshot={board.snapshot} current="changelog">
      <BackLink href="/changelog">All updates</BackLink>
      <div className={FRAME}>
        <PostRow post={post} labelledBy="post-title">
          <h1
            id="post-title"
            className="text-2xl leading-tight font-semibold tracking-[-0.02em] text-pretty break-words"
          >
            {post.title}
          </h1>
          <PostBody html={post.html} className="mt-1" />
        </PostRow>
        {post.ideas?.length ? (
          <section
            aria-labelledby="shipped-title"
            className="grid gap-2 border-t border-border p-5 text-sm sm:p-6"
          >
            <h2 id="shipped-title" className="font-semibold">
              Shipped in this post
            </h2>
            <ul className="grid gap-1.5">
              {post.ideas.map((idea) => {
                const count = votes.get(idea.id);
                return (
                  <li key={idea.id} className="break-words">
                    <a
                      href={`/feedback/${idea.id}`}
                      className={`${BOARD_LINK} underline underline-offset-4`}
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
      </div>
    </BoardFrame>
  );
}
