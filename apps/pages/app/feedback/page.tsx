import { ideaSort, ideasIn, takesIdeas } from "@papertwig/core/feedback";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { turnstileSiteKey } from "@/lib/server.ts";
import { VOTED_PARAM } from "@/lib/voter-confirm.ts";
import { loadRequestBoard, turnstileFrameFor } from "./board-data";
import { BoardFrame, BoardLocked, BoardTabs, BoardTitle, blocksOf, FRAME } from "./board-frame";
import { IdeaList } from "./idea-list";
import { SuggestIdea } from "./suggest-idea";
import { PromoteWaiting } from "./vote-button";

export const dynamic = "force-dynamic";

type Search = { searchParams: Promise<Record<string, string | string[] | undefined>> };

// A project's feedback board at `<project>.<pages domain>/feedback` (Phase 7 slice 1a): its
// approved ideas with their votes (slice 1b), by tag, sorted by top, new or trending and
// searchable (slice 2), and a form to suggest one that shows similar ideas. Shipped
// ideas are on the Roadmap tab instead (slice 5), still found as similar ideas. Read from
// the KV copy (lib/board.ts); a closed board is not found, a locked project's says it is not
// open. `?voted=1` follows an emailed vote link (lib/voter-confirm.ts).

export async function generateMetadata(): Promise<Metadata> {
  const board = await loadRequestBoard();
  if (!board) return { title: "Page not found" };
  return { title: `Feedback · ${board.snapshot.projectName}` };
}

export default async function FeedbackPage({ searchParams }: Search) {
  const board = await loadRequestBoard();
  if (!board) notFound();
  const { snapshot } = board;
  const query = await searchParams;
  const tag = snapshot.categories.find((c) => c.id === query.category)?.id ?? "";
  const open = snapshot.state === "open";
  const writable = takesIdeas(snapshot);
  const turnstile = {
    turnstileSiteKey: turnstileSiteKey(),
    turnstileFrame: turnstileFrameFor(board),
  };

  return (
    <BoardFrame
      snapshot={snapshot}
      current="ideas"
      page="Feedback"
      header={
        writable ? (
          <SuggestIdea
            blocks={blocksOf(snapshot)}
            title={<BoardTitle name={snapshot.projectName} page="Feedback" />}
            tabs={<BoardTabs current="ideas" />}
            categories={snapshot.categories}
            ideas={snapshot.ideas.map(({ id, title, votes, status }) => ({
              id,
              title,
              votes,
              status,
            }))}
            {...turnstile}
          />
        ) : undefined
      }
    >
      {query[VOTED_PARAM] === "1" && open ? (
        <p role="status" className="rounded-sm border border-border bg-card px-5 py-4 text-sm">
          Thanks, your vote is confirmed. Votes from this browser now count in one click. The counts
          here update within a few minutes.
          <PromoteWaiting />
        </p>
      ) : null}
      {snapshot.state === "locked" ? (
        <BoardLocked />
      ) : (
        <section aria-labelledby="ideas-heading" className={FRAME}>
          <h2 id="ideas-heading" className="sr-only">
            Ideas
          </h2>
          <IdeaList
            ideas={ideasIn(snapshot, undefined).map((i) => ({
              id: i.id,
              title: i.title,
              details: i.details,
              categoryId: i.categoryId,
              votes: i.votes,
              recent: i.recent,
              createdAt: i.createdAt,
              status: i.status,
              comments: i.comments ?? 0,
              replied: Boolean(i.reply),
            }))}
            tags={snapshot.categories}
            start={{ tag, sort: ideaSort(query.sort) }}
            builtAt={snapshot.builtAt}
            now={new Date().toISOString()}
            empty={writable ? "No ideas yet. Yours can be the first." : "No ideas yet."}
            {...turnstile}
          />
        </section>
      )}
    </BoardFrame>
  );
}
