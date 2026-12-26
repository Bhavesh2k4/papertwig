import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { loadRequestBoard } from "../feedback/board-data";
import { BoardFrame, BoardLocked } from "../feedback/board-frame";
import { RoadmapColumns } from "./roadmap-columns";

export const dynamic = "force-dynamic";

type Search = { searchParams: Promise<Record<string, string | string[] | undefined>> };

// A project's roadmap at `<project>.<pages domain>/roadmap` (Phase 7 slice 5): the board's
// ideas in three columns, Planned, In progress and Shipped (core roadmap() orders them),
// each linking to its page. Read from the board's KV copy like the Ideas tab, so a view
// queries no database. A closed board is not found; a locked project's says it isn't open.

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

  return (
    <BoardFrame snapshot={snapshot} current="roadmap" page="Roadmap">
      {snapshot.state === "locked" ? (
        <BoardLocked />
      ) : (
        <RoadmapColumns snapshot={snapshot} allShipped={allShipped} />
      )}
    </BoardFrame>
  );
}
