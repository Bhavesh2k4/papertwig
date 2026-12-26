import type { BoardSnapshot } from "@papertwig/core/feedback";
import { MadeWith } from "@papertwig/ui/form";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { badgeLink } from "@/lib/server.ts";
import { loadRequestBoard } from "../feedback/board-data";
import { EmbedFrame } from "./[formSlug]/embed-frame";

// The Roadmap or the Changelog in a customer's own page (Phase 10): an iframe the embed loader
// (apps/widget, `data-papertwig-board`) sizes to its content. White, as most sites are, with
// no heading of its own. For reading only: every link opens the board in a new tab, since
// browsers block in a frame the cookies that voting needs. Any site may frame it (proxy.ts).

export async function embedMetadata(tab: string): Promise<Metadata> {
  const board = await loadRequestBoard();
  return {
    title: board ? `${tab} · ${board.snapshot.projectName}` : "Page not found",
    robots: { index: false },
  };
}

/** A closed or locked board leaves nothing on the site: an empty frame, with no height. */
export function BoardEmbed({
  tab,
  snapshot,
  children,
}: {
  tab: string;
  snapshot: BoardSnapshot | null;
  children?: ReactNode;
}) {
  return (
    <>
      <base target="_blank" />
      <EmbedFrame />
      {snapshot ? (
        <main className="board-look grid grid-cols-[minmax(0,1fr)] gap-4 bg-card p-4 text-foreground">
          <h1 className="sr-only">{tab}</h1>
          {children}
          {snapshot.badge ? <MadeWith href={badgeLink()} /> : null}
        </main>
      ) : null}
    </>
  );
}

/** The board, when a site may show it. */
export async function openBoard() {
  const board = await loadRequestBoard();
  return board && board.snapshot.state !== "locked" ? board : null;
}
