import {
  type BoardSnapshot,
  IDEA_SORTS,
  type IdeaSort,
  ideaSort,
  ideasIn,
  sortIdeas,
  takesIdeas,
} from "@papertwig/core/feedback";
import { MadeWith } from "@papertwig/ui/form";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { badgeLink, turnstileSiteKey } from "@/lib/server.ts";
import { VOTED_PARAM } from "@/lib/voter-confirm.ts";
import { boardDate, loadRequestBoard, turnstileFrameFor } from "./board-data";
import { IdeaForm } from "./idea-form";
import { IdeaList, type ListedIdea } from "./idea-list";
import { BoardTabs } from "./status-badge";
import { PromoteWaiting } from "./vote-button";

export const dynamic = "force-dynamic";

type Search = { searchParams: Promise<Record<string, string | string[] | undefined>> };

// A project's feedback board at `<project>.<pages domain>/feedback` (Phase 7 slice 1a): its
// approved ideas by category, with their votes (slice 1b), sorted by top, new or trending
// and searchable (slice 2), and a form to suggest one that shows similar ideas. Shipped
// ideas are on the Roadmap tab instead (slice 5), still found as similar ideas. Read from the KV copy (lib/board.ts); a closed board is not found, a locked
// project's says it is not open. `?voted=1` follows an emailed vote link (lib/voter-confirm.ts).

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
  const chosen = typeof query.category === "string" ? query.category : undefined;
  const sort = ideaSort(query.sort);
  const justVoted = query[VOTED_PARAM] === "1" && snapshot.state === "open";
  const turnstileFrame = turnstileFrameFor(board);

  return (
    <main className="flex min-h-dvh flex-col bg-background text-foreground">
      <div className="mx-auto grid w-full max-w-[720px] flex-1 content-start gap-8 px-4 py-10 sm:px-6 sm:py-14">
        <header className="grid gap-2">
          <p className="text-sm font-medium text-muted-foreground">{snapshot.projectName}</p>
          <h1 className="text-[1.75rem] leading-tight font-medium tracking-[-0.015em]">Feedback</h1>
          <BoardTabs current="ideas" />
        </header>
        {justVoted ? (
          <p role="status" className="rounded-xl border border-border bg-card p-4">
            Thanks, your vote is confirmed. Votes from this browser now count in one click. The
            counts here update within a few minutes.
            <PromoteWaiting />
          </p>
        ) : null}
        {snapshot.state === "locked" ? (
          <p role="status" className="text-lg text-muted-foreground">
            This board isn't open right now.
          </p>
        ) : (
          <>
            {takesIdeas(snapshot) ? (
              <IdeaForm
                categories={snapshot.categories}
                ideas={snapshot.ideas.map((i) => ({
                  id: i.id,
                  title: i.title,
                  votes: i.votes,
                  status: i.status,
                }))}
                turnstileSiteKey={turnstileSiteKey()}
                turnstileFrame={turnstileFrame}
              />
            ) : null}
            <Ideas
              snapshot={snapshot}
              chosen={chosen}
              sort={sort}
              turnstileSiteKey={turnstileSiteKey()}
              turnstileFrame={turnstileFrame}
            />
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

function Ideas({
  snapshot,
  chosen,
  sort,
  turnstileSiteKey,
  turnstileFrame,
}: {
  snapshot: BoardSnapshot;
  chosen: string | undefined;
  sort: IdeaSort;
  turnstileSiteKey: string;
  turnstileFrame: string | undefined;
}) {
  const current = snapshot.categories.some((c) => c.id === chosen) ? chosen : undefined;
  const names = new Map(snapshot.categories.map((c) => [c.id, c.name]));
  const date = boardDate;
  const ideas: ListedIdea[] = sortIdeas(
    ideasIn(snapshot, current),
    sort,
    snapshot.builtAt,
    new Date(),
  ).map((i) => ({
    id: i.id,
    title: i.title,
    details: i.details,
    author: i.author ?? "Someone",
    date: date.format(new Date(i.createdAt)),
    createdAt: i.createdAt,
    categoryName: (i.categoryId && names.get(i.categoryId)) || null,
    votes: i.votes,
    status: i.status,
    reply: i.reply ? { ...i.reply, date: date.format(new Date(i.reply.at)) } : null,
    comments: i.comments ?? 0,
  }));
  // Category and sort links keep each other; the default sort stays out of the address.
  const href = (category: string | undefined, by: IdeaSort) => {
    const q = new URLSearchParams();
    if (category) q.set("category", category);
    if (by !== "top") q.set("sort", by);
    return q.size > 0 ? `/feedback?${q}` : "/feedback";
  };
  const sortNames: Record<IdeaSort, string> = { top: "Top", new: "New", trending: "Trending" };
  return (
    <section aria-labelledby="ideas-heading" className="grid gap-4">
      <h2 id="ideas-heading" className="text-lg font-medium">
        Ideas
      </h2>
      {snapshot.categories.length > 0 ? (
        <nav aria-label="Categories" className="flex flex-wrap gap-2">
          <CategoryLink href={href(undefined, sort)} active={current === undefined}>
            All
          </CategoryLink>
          {snapshot.categories.map((c) => (
            <CategoryLink key={c.id} href={href(c.id, sort)} active={current === c.id}>
              {c.name}
            </CategoryLink>
          ))}
        </nav>
      ) : null}
      <nav aria-label="Sort ideas" className="flex flex-wrap items-center gap-1 text-sm">
        <span className="mr-1 text-muted-foreground">Sort by</span>
        {IDEA_SORTS.map((by) => (
          <a
            key={by}
            href={href(current, by)}
            aria-current={sort === by ? "page" : undefined}
            className="inline-flex min-h-11 items-center rounded-lg px-3 font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:bg-muted aria-[current=page]:text-foreground"
          >
            {sortNames[by]}
          </a>
        ))}
      </nav>
      <IdeaList
        ideas={ideas}
        projectName={snapshot.projectName}
        empty={current ? "No ideas in this category yet." : "No ideas yet."}
        turnstileSiteKey={turnstileSiteKey}
        turnstileFrame={turnstileFrame}
      />
    </section>
  );
}

function CategoryLink({
  href,
  active,
  children,
}: {
  href: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      aria-current={active ? "page" : undefined}
      className="inline-flex min-h-11 items-center rounded-full border border-border px-4 text-sm outline-none hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:border-foreground aria-[current=page]:bg-foreground aria-[current=page]:text-background"
    >
      {children}
    </a>
  );
}
