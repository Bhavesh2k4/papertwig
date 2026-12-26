"use client";

import { BOARD_IDEA_STATUSES, type BoardIdeaStatus, STATUS_LABELS } from "@papertwig/core/feedback";
import type { IdeaFilters } from "@papertwig/core/idea-board";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@papertwig/ui/components/dropdown-menu";
import { EllipsisIcon } from "lucide-react";
import Link from "next/link";
import { IdeaComments, IdeaTag, votesText } from "./idea-parts";

export type CardIdea = {
  id: string;
  title: string;
  /** The start of the details: a card has one line of them. */
  details: string;
  status: BoardIdeaStatus;
  votes: number;
  comments: number;
  reported: number;
  tag: { id: string; name: string } | null;
  movedAt: number;
};

/** An idea on the board: drag it, or move, merge or decline it from its menu. */
export function IdeaCard({
  idea,
  base,
  filters,
  onMove,
  onDrag,
}: {
  idea: CardIdea;
  base: string;
  filters: IdeaFilters;
  onMove: (to: BoardIdeaStatus | "declined") => void;
  /** Picked up, then let go. */
  onDrag: (on: boolean) => void;
}) {
  const href = `${base}/${idea.id}`;
  return (
    <li
      draggable
      onDragStart={(e) => {
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", idea.title);
        onDrag(true);
      }}
      onDragEnd={() => onDrag(false)}
      data-testid="idea-card"
      className="grid cursor-grab grid-cols-[minmax(0,1fr)] gap-1.5 rounded-sm border border-border bg-card px-3.5 py-3 active:cursor-grabbing"
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="min-w-0 text-sm leading-snug font-semibold text-pretty break-words">
          <Link
            href={href}
            draggable={false}
            className="rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            {idea.title}
          </Link>
        </h3>
        <DropdownMenu>
          <DropdownMenuTrigger
            aria-label={`Move ${idea.title}`}
            className="-mt-0.5 -mr-1.5 grid size-6 shrink-0 cursor-pointer place-items-center rounded-sm text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring pointer-coarse:-mt-2.5 pointer-coarse:-mr-3 pointer-coarse:size-10"
          >
            <EllipsisIcon aria-hidden className="size-4" />
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-44">
            {BOARD_IDEA_STATUSES.filter((s) => s !== idea.status).map((s) => (
              <DropdownMenuItem key={s} onClick={() => onMove(s)}>
                {STATUS_LABELS[s]}
              </DropdownMenuItem>
            ))}
            <DropdownMenuSeparator />
            <DropdownMenuItem render={<Link href={`${href}?merge=1`} />}>Merge…</DropdownMenuItem>
            <DropdownMenuItem onClick={() => onMove("declined")}>Decline</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {idea.details ? (
        <p className="truncate text-[0.8125rem] text-muted-foreground">{idea.details}</p>
      ) : null}
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[0.8125rem] text-muted-foreground">
        <span
          data-testid="idea-votes"
          className="shrink-0 rounded-sm bg-tool-tint px-1.5 py-0.5 font-medium text-foreground tabular-nums"
        >
          {votesText(idea.votes)}
        </span>
        {idea.tag ? <IdeaTag base={base} filters={filters} tag={idea.tag} /> : null}
        <span className="ml-auto flex shrink-0 items-center gap-2">
          <IdeaComments href={href} comments={idea.comments} reported={idea.reported} />
        </span>
      </div>
    </li>
  );
}
