import type { BoardSnapshot } from "@papertwig/core/feedback";
import { BoardBody, BoardTop, boardStyle } from "@papertwig/ui/board-page";
import { MadeWith } from "@papertwig/ui/form";
import type { ReactNode } from "react";
import { badgeLink } from "@/lib/server.ts";

// What the board's pages share (owner's pick, 2026-12-26): the project's name first, the
// tabs over a line, then one white frame on the page. Nothing of ours but the small badge.

export const FRAME = "overflow-hidden rounded-sm border border-border bg-card";
export const BOARD_LINK =
  "rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring";

/** What the owner added around the board; nothing while its project is locked. */
export const blocksOf = (snapshot: BoardSnapshot) =>
  snapshot.state === "open" ? snapshot.page : undefined;

type Tab = "ideas" | "roadmap" | "changelog";
const TABS: { key: Tab; href: string; label: string }[] = [
  { key: "ideas", href: "/feedback", label: "Ideas" },
  { key: "roadmap", href: "/roadmap", label: "Roadmap" },
  { key: "changelog", href: "/changelog", label: "Changelog" },
];

export function BoardFrame({
  snapshot,
  current,
  page,
  header,
  children,
}: {
  snapshot: BoardSnapshot;
  current: Tab;
  /** This tab's name, when the project's name is the page's heading. */
  page?: string;
  /** In place of the name and tabs (the Ideas tab's, with its button). */
  header?: ReactNode;
  children: ReactNode;
}) {
  const blocks = blocksOf(snapshot);
  return (
    <main
      style={boardStyle(blocks)}
      className="board-look @container min-h-dvh bg-background text-foreground"
    >
      <div className="mx-auto grid w-full max-w-[1040px] grid-cols-[minmax(0,1fr)] gap-6 px-4 py-8 sm:px-6 sm:py-12">
        {header ?? (
          <BoardTop
            page={blocks}
            name={<BoardTitle name={snapshot.projectName} page={page} />}
            tabs={<BoardTabs current={current} />}
          />
        )}
        <BoardBody page={blocks}>{children}</BoardBody>
        {snapshot.badge ? <MadeWith href={badgeLink()} /> : null}
      </div>
    </main>
  );
}

/** The project's name: the heading of a tab, or a way back to the board on the pages below. */
export function BoardTitle({ name, page }: { name: string; page?: string | undefined }) {
  const look = "min-w-0 text-2xl font-semibold tracking-[-0.02em] break-words";
  return page ? (
    <h1 className={look}>
      {name} <span className="sr-only">{page}</span>
    </h1>
  ) : (
    <p className={look}>
      <a href="/feedback" className={BOARD_LINK}>
        {name}
      </a>
    </p>
  );
}

export function BoardTabs({ current }: { current: Tab }) {
  return (
    <nav aria-label="Board" className="flex gap-5 border-b border-border text-sm">
      {TABS.map((t) => (
        <a
          key={t.key}
          href={t.href}
          aria-current={current === t.key ? "page" : undefined}
          className="-mb-px inline-flex min-h-11 items-center rounded-t-sm border-b-2 border-transparent text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:border-tool-ink aria-[current=page]:font-semibold aria-[current=page]:text-foreground"
        >
          {t.label}
        </a>
      ))}
    </nav>
  );
}

/** "← All ideas" over an idea or a post. */
export function BackLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      className="justify-self-start rounded-sm text-sm text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
    >
      <span aria-hidden>← </span>
      {children}
    </a>
  );
}

/** The frame with only a line of words in it. */
export function BoardNote({ children }: { children: ReactNode }) {
  return (
    <p role="status" className={`${FRAME} px-5 py-12 text-center text-sm text-muted-foreground`}>
      {children}
    </p>
  );
}

export const BoardLocked = () => <BoardNote>This board isn't open right now.</BoardNote>;
