import { COMMENTED_PARAM } from "@papertwig/core/comment";
import { type BoardSnapshot, IdeaId } from "@papertwig/core/feedback";
import { MadeWith } from "@papertwig/ui/form";
import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { badgeLink, turnstileSiteKey } from "@/lib/server.ts";
import { boardDate, loadComments, loadRequestBoard, turnstileFrameFor } from "../board-data";
import { CommentThread } from "../comment-thread";
import { ReplyNote } from "../reply-note";
import { ShippedVotes, StatusBadge } from "../status-badge";
import { PromoteWaiting, VoteButton } from "../vote-button";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ ideaId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// One idea on a project's feedback board, at `<project>.<pages domain>/feedback/<idea>`
// (Phase 7 slice 4): its details and Vote button, the official reply pinned on top, then
// its comments and the box to add one. The idea comes from the board's KV copy and its
// comments from their own (board-data.ts), so a view queries no database. An idea merged
// into another goes on to that one; any other idea not on the board is not found.
// `?commented=1` follows an emailed comment link (lib/voter-confirm.ts).

/** The idea at this address, or where a merged one went; null when neither. */
function find(
  snapshot: BoardSnapshot,
  raw: string,
): { idea: BoardSnapshot["ideas"][number] } | { into: string } | null {
  const id = IdeaId.safeParse(raw);
  if (!id.success) return null;
  const idea = snapshot.ideas.find((i) => i.id === id.data);
  if (idea) return { idea };
  const into =
    snapshot.merged && Object.hasOwn(snapshot.merged, id.data)
      ? snapshot.merged[id.data]
      : undefined;
  return typeof into === "string" ? { into } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const board = await loadRequestBoard();
  const found = board ? find(board.snapshot, (await params).ideaId) : null;
  if (!board || !found || !("idea" in found)) return { title: "Page not found" };
  return { title: `${found.idea.title} · Feedback · ${board.snapshot.projectName}` };
}

export default async function IdeaPage({ params, searchParams }: Props) {
  const board = await loadRequestBoard();
  if (!board) notFound();
  const { snapshot } = board;
  const found = find(snapshot, (await params).ideaId);
  if (!found) notFound();
  if ("into" in found) permanentRedirect(`/feedback/${found.into}`);
  const { idea } = found;
  const open = snapshot.state === "open";
  const justConfirmed = (await searchParams)[COMMENTED_PARAM] === "1" && open;
  const comments = (await loadComments(board.projectSlug, idea)).map((c) => ({
    ...c,
    author: c.author ?? "Someone",
    date: boardDate.format(new Date(c.createdAt)),
  }));
  const category = snapshot.categories.find((c) => c.id === idea.categoryId)?.name;
  const turnstileFrame = turnstileFrameFor(board);

  return (
    <main className="flex min-h-dvh flex-col bg-background text-foreground">
      <div className="mx-auto grid w-full max-w-[720px] flex-1 content-start gap-8 px-4 py-10 sm:px-6 sm:py-14">
        <nav aria-label="Back" className="text-sm">
          <a
            href="/feedback"
            className="rounded-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
          >
            ← {snapshot.projectName} feedback
          </a>
        </nav>
        {justConfirmed ? (
          <p role="status" className="rounded-xl border border-border bg-card p-4">
            Thanks, your comment is posted. Others see it within a few minutes, and comments and
            votes from this browser now count at once.
            <PromoteWaiting />
          </p>
        ) : null}
        <article className="grid gap-4">
          <h1 className="text-[1.75rem] leading-tight font-medium tracking-[-0.015em] break-words">
            {idea.title}
          </h1>
          {idea.details ? (
            <p className="whitespace-pre-line break-words text-muted-foreground">{idea.details}</p>
          ) : null}
          <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
            <StatusBadge status={idea.status} />
            <span>{idea.author ?? "Someone"}</span>
            <time dateTime={idea.createdAt}>{boardDate.format(new Date(idea.createdAt))}</time>
            {category ? <span>{category}</span> : null}
          </p>
          {idea.shippedIn ? (
            <p className="text-sm break-words">
              Shipped in{" "}
              <a
                href={`/changelog/${idea.shippedIn.slug}`}
                className="rounded-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                {idea.shippedIn.title}
              </a>
            </p>
          ) : null}
          {open && idea.status === "shipped" ? (
            <ShippedVotes votes={idea.votes} />
          ) : open ? (
            <VoteButton
              ideaId={idea.id}
              title={idea.title}
              votes={idea.votes}
              turnstileSiteKey={turnstileSiteKey()}
              turnstileFrame={turnstileFrame}
            />
          ) : (
            <p role="status" className="text-muted-foreground">
              This board isn't open right now.
            </p>
          )}
          {idea.reply ? (
            <ReplyNote
              projectName={snapshot.projectName}
              reply={{ ...idea.reply, date: boardDate.format(new Date(idea.reply.at)) }}
            />
          ) : null}
        </article>
        <CommentThread
          ideaId={idea.id}
          comments={comments}
          builtAt={snapshot.builtAt}
          open={open}
          justConfirmed={justConfirmed}
          turnstileSiteKey={turnstileSiteKey()}
          turnstileFrame={turnstileFrame}
        />
      </div>
      {snapshot.badge ? (
        <div className="px-4 pb-4 sm:px-6 sm:pb-5">
          <MadeWith href={badgeLink()} />
        </div>
      ) : null}
    </main>
  );
}
