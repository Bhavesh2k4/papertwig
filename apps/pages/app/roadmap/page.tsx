import { ROADMAP_COLUMNS, type RoadmapColumn, roadmap } from "@papertwig/core/feedback";
import { MadeWith } from "@papertwig/ui/form";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { badgeLink } from "@/lib/server.ts";
import { boardDate, loadRequestBoard } from "../feedback/board-data";
import { BoardTabs } from "../feedback/status-badge";

export const dynamic = "force-dynamic";

type Search = { searchParams: Promise<Record<string, string | string[] | undefined>> };

// A project's roadmap at `<project>.<pages domain>/roadmap` (Phase 7 slice 5): the board's
// ideas in three columns, Planned, In progress and Shipped (core roadmap() orders them),
// each linking to its page. Read from the board's KV copy like the Ideas tab, so a view
// queries no database. A closed board is not found; a locked project's says it isn't open.

/** Shipped ideas shown before "Show all", newest shipped first. */
const SHIPPED_SHOWN = 50;

const HEADINGS: Record<RoadmapColumn, { title: string; empty: string }> = {
  planned: { title: "Planned", empty: "Nothing planned yet." },
  in_progress: { title: "In progress", empty: "Nothing in progress right now." },
  shipped: { title: "Shipped", empty: "Nothing shipped yet." },
};

export async function generateMetadata(): Promise<Metadata> {
  const board = await loadRequestBoard();
  if (!board) return { title: "Page not found" };
  return { title: `Roadmap · ${board.snapshot.projectName}` };
}

export default async function RoadmapPage({ searchParams }: Search) {
  const board = await loadRequestBoard();
  if (!board) notFound();
  const { snapshot } = board;
  const allShipped = (await searchParams).shipped === "all";
  const columns = roadmap(snapshot.ideas);
  const names = new Map(snapshot.categories.map((c) => [c.id, c.name]));

  return (
    <main className="flex min-h-dvh flex-col bg-background text-foreground">
      <div className="mx-auto grid w-full max-w-[1080px] flex-1 content-start gap-8 px-4 py-10 sm:px-6 sm:py-14">
        <header className="grid gap-2">
          <p className="text-sm font-medium text-muted-foreground">{snapshot.projectName}</p>
          <h1 className="text-[1.75rem] leading-tight font-medium tracking-[-0.015em]">Roadmap</h1>
          <BoardTabs current="roadmap" />
        </header>
        {snapshot.state === "locked" ? (
          <p role="status" className="text-lg text-muted-foreground">
            This board isn't open right now.
          </p>
        ) : (
          <div className="grid gap-6 md:grid-cols-3 md:items-start">
            {ROADMAP_COLUMNS.map((column) => {
              const ideas = columns[column];
              const shown =
                column === "shipped" && !allShipped ? ideas.slice(0, SHIPPED_SHOWN) : ideas;
              return (
                <section
                  key={column}
                  aria-labelledby={`${column}-heading`}
                  className="grid gap-3"
                  data-testid={`roadmap-${column}`}
                >
                  <h2 id={`${column}-heading`} className="text-lg font-medium">
                    {HEADINGS[column].title}{" "}
                    <span className="text-muted-foreground tabular-nums">{ideas.length}</span>
                  </h2>
                  {shown.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-border px-4 py-6 text-center text-sm text-muted-foreground">
                      {HEADINGS[column].empty}
                    </p>
                  ) : (
                    <ul className="grid gap-3">
                      {shown.map((i) => {
                        const category = i.categoryId ? names.get(i.categoryId) : undefined;
                        return (
                          <li
                            key={i.id}
                            className="grid gap-1.5 rounded-xl border border-border bg-card p-4"
                          >
                            <h3 className="font-medium break-words">
                              <a
                                href={`/feedback/${i.id}`}
                                className="rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                              >
                                {i.title}
                              </a>
                            </h3>
                            <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                              <span className="tabular-nums">
                                {i.votes} {i.votes === 1 ? "vote" : "votes"}
                              </span>
                              {category ? <span>{category}</span> : null}
                              {i.shippedAt ? (
                                <span>
                                  Shipped{" "}
                                  <time dateTime={i.shippedAt}>
                                    {boardDate.format(new Date(i.shippedAt))}
                                  </time>
                                </span>
                              ) : null}
                            </p>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                  {shown.length < ideas.length ? (
                    <a
                      href="/roadmap?shipped=all"
                      className="justify-self-start rounded-sm text-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      Show all {ideas.length} shipped
                    </a>
                  ) : null}
                </section>
              );
            })}
          </div>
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
