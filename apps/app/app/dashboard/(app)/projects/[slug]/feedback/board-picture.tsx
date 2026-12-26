"use client";

import type { BoardPage } from "@papertwig/core/board-page";
import { type IdeaStatus, STATUS_LABELS } from "@papertwig/core/feedback";
import { BoardBody, BoardTop, boardStyle } from "@papertwig/ui/board-page";
import { useEffect, useRef, useState } from "react";

export type PreviewIdea = { id: string; title: string; status: IdeaStatus; votes: number };

type Shown = {
  projectName: string;
  allowNewIdeas: boolean;
  ideas: PreviewIdea[];
  page: BoardPage | undefined;
  /** The board's own, for its pictures. */
  origin: string;
};

/** The board at its full width on a computer, drawn smaller when there is less room. */
const COMPUTER_PX = 1040;

/**
 * The board as visitors get it, as a picture with the project's own top ideas and the blocks
 * around it (the same drawing as the page's own). Nothing in it can be pressed.
 */
export function BoardPicture({ phone = false, ...shown }: Shown & { phone?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(COMPUTER_PX);
  useEffect(() => {
    if (!box.current) return;
    const watch = new ResizeObserver(([entry]) => entry && setRoom(entry.contentRect.width));
    watch.observe(box.current);
    return () => watch.disconnect();
  }, []);
  const small = !phone && room > 0 && room < COMPUTER_PX;
  return (
    <div ref={box} className="min-w-0">
      <div
        className="mx-auto w-full overflow-hidden rounded-sm border border-border data-phone:max-w-[390px]"
        data-phone={phone || undefined}
        style={small ? { width: COMPUTER_PX, zoom: room / COMPUTER_PX } : undefined}
      >
        <Board {...shown} />
      </div>
    </div>
  );
}

function Board({ projectName, allowNewIdeas, ideas, page, origin }: Shown) {
  return (
    <div
      inert
      style={boardStyle(page)}
      className="@container bg-background text-foreground"
      data-testid="preview-board"
    >
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6 px-4 py-6 @2xl:px-6">
        <BoardTop
          page={page}
          origin={origin}
          name={
            <p className="min-w-0 text-2xl font-semibold tracking-[-0.02em] break-words">
              {projectName}
            </p>
          }
          button={
            allowNewIdeas ? (
              <span className="inline-flex h-11 items-center rounded-sm bg-primary px-5 text-sm font-medium text-primary-foreground">
                Suggest an idea
              </span>
            ) : null
          }
          tabs={
            <p className="flex gap-5 border-b border-border text-sm text-muted-foreground">
              <span className="-mb-px border-b-2 border-tool-ink py-3 font-semibold text-foreground">
                Ideas
              </span>
              <span className="py-3">Roadmap</span>
              <span className="py-3">Changelog</span>
            </p>
          }
        />
        <BoardBody page={page} origin={origin}>
          <Ideas ideas={ideas} voted={Boolean(page?.colour)} />
        </BoardBody>
      </div>
    </div>
  );
}

/** `voted`: the first one as if pressed, to show the owner's colour on it. */
function Ideas({ ideas, voted }: { ideas: PreviewIdea[]; voted: boolean }) {
  return (
    <div className="divide-y divide-divider overflow-hidden rounded-sm border border-border bg-card">
      {ideas.length === 0 ? (
        <p className="px-5 py-12 text-center text-sm text-muted-foreground">No ideas yet.</p>
      ) : (
        <p className="flex justify-between px-5 py-3.5 text-sm text-muted-foreground">
          <span>Search</span>
          <span>Top</span>
        </p>
      )}
      {ideas.map((i, at) => (
        <div key={i.id} className="flex items-start gap-4 p-4 @2xl:px-5">
          <span
            data-voted={(voted && at === 0) || undefined}
            className="grid size-14 shrink-0 place-content-center rounded-sm border border-input text-sm font-semibold tabular-nums data-voted:border-primary data-voted:bg-primary data-voted:text-primary-foreground"
          >
            {i.votes}
          </span>
          <div className="grid min-w-0 gap-1">
            <p className="text-[0.9375rem] font-semibold break-words">{i.title}</p>
            {i.status === "open" ? null : (
              <p className="justify-self-start rounded-sm bg-muted px-1.5 py-0.5 text-xs font-medium">
                {STATUS_LABELS[i.status]}
              </p>
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
