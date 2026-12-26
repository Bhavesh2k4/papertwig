"use client";

import { BOARD_IDEA_STATUSES, type BoardIdeaStatus, STATUS_LABELS } from "@papertwig/core/feedback";
import { type IdeaColumns, type IdeaFilters, inColumn, moveIdea } from "@papertwig/core/idea-board";
import { cn } from "@papertwig/ui/lib/utils";
import {
  CircleCheckIcon,
  CircleDashedIcon,
  CircleDotIcon,
  CircleIcon,
  type LucideIcon,
} from "lucide-react";
import { useOptimistic, useState, useTransition } from "react";
import { initialState } from "../../../../form-state";
import { setIdeaStatusAction } from "./actions";
import { type CardIdea, IdeaCard } from "./idea-card";

// The board as its four stages (owner's pick, 2026-12-26): drag an idea to another column,
// or use its menu, which works from the keyboard and on a phone. A move shows at once and
// goes back when it can't be saved. A phone has one column at a time.

const ICONS: Record<BoardIdeaStatus, LucideIcon> = {
  open: CircleIcon,
  planned: CircleDashedIcon,
  in_progress: CircleDotIcon,
  shipped: CircleCheckIcon,
};
/** Ideas a column shows before "Show more". */
const SHOWN = 8;
const FOCUS = "outline-none focus-visible:ring-2 focus-visible:ring-ring";

type Move = { id: string; to: BoardIdeaStatus | "declined"; at: number };

export function IdeaBoard({
  projectId,
  base,
  filters,
  ...saved
}: IdeaColumns<CardIdea> & { projectId: string; base: string; filters: IdeaFilters }) {
  const [board, show] = useOptimistic(
    { ideas: saved.ideas, totals: saved.totals },
    (now, { id, to, at }: Move) => moveIdea(now, id, to, at),
  );
  const [, start] = useTransition();
  const [said, setSaid] = useState<{ text: string; failed?: boolean }>();
  const [stage, setStage] = useState<BoardIdeaStatus>("open");
  const [dragged, setDragged] = useState<string>();

  const move = (id: string, to: Move["to"]) => {
    const idea = board.ideas.find((i) => i.id === id);
    if (!idea || idea.status === to) return;
    start(async () => {
      show({ id, to, at: Date.now() });
      const data = new FormData();
      data.set("projectId", projectId);
      data.set("ideaId", id);
      data.set("status", to);
      const saved = await setIdeaStatusAction(initialState, data);
      setSaid(
        saved.status === "error"
          ? { text: saved.message ?? "That didn’t save. Try again.", failed: true }
          : { text: `${idea.title}: ${STATUS_LABELS[to]}.` },
      );
    });
  };

  return (
    <div>
      <p
        role={said?.failed ? "alert" : "status"}
        className={cn("sr-only", said?.failed && "not-sr-only mb-3 text-sm text-destructive")}
      >
        {said?.text}
      </p>
      <fieldset className="mb-3 flex overflow-x-auto rounded-sm border border-border md:hidden">
        <legend className="sr-only">Stage</legend>
        {BOARD_IDEA_STATUSES.map((s) => (
          <button
            key={s}
            type="button"
            aria-pressed={stage === s}
            onClick={() => setStage(s)}
            className={cn(
              FOCUS,
              "h-11 flex-1 shrink-0 border-r border-border px-2.5 text-[0.8125rem] whitespace-nowrap text-muted-foreground last:border-r-0 focus-visible:ring-inset",
              stage === s && "bg-card font-medium text-foreground",
            )}
          >
            {STATUS_LABELS[s]}
          </button>
        ))}
      </fieldset>
      <div className="grid gap-3.5 md:grid-cols-4">
        {BOARD_IDEA_STATUSES.map((s) => (
          <Column
            key={s}
            status={s}
            total={board.totals[s]}
            hiddenOnPhone={stage !== s}
            dragging={dragged !== undefined}
            onDrop={() => {
              if (dragged) move(dragged, s);
              setDragged(undefined);
            }}
            cards={inColumn(board.ideas, s).map((i) => (
              <IdeaCard
                key={i.id}
                idea={i}
                base={base}
                filters={filters}
                onMove={(to) => move(i.id, to)}
                onDrag={(on) => setDragged(on ? i.id : undefined)}
              />
            ))}
          />
        ))}
      </div>
    </div>
  );
}

function Column({
  status,
  total,
  cards,
  hiddenOnPhone,
  dragging,
  onDrop,
}: {
  status: BoardIdeaStatus;
  /** Every idea here, those past the ones listed too. */
  total: number;
  cards: React.ReactNode[];
  hiddenOnPhone: boolean;
  /** An idea is being dragged (nothing else can be dropped here). */
  dragging: boolean;
  onDrop: () => void;
}) {
  const [full, setFull] = useState(false);
  const [over, setOver] = useState(false);
  const Icon = ICONS[status];
  const listId = `ideas-${status}`;
  return (
    // A drop target; each card's menu does the same from the keyboard.
    <section
      aria-labelledby={`${listId}-heading`}
      onDragOver={(e) => {
        if (!dragging) return;
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={(e) => {
        if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) {
          setOver(false);
        }
      }}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        onDrop();
      }}
      className={cn("flex min-w-0 flex-col", hiddenOnPhone && "max-md:hidden")}
    >
      <h2
        id={`${listId}-heading`}
        className="flex items-center gap-1.5 border-b border-border pb-2.5 text-[0.8125rem] font-medium"
      >
        <Icon aria-hidden className="size-3.5 text-muted-foreground" />
        {STATUS_LABELS[status]}
        <span className="font-normal text-subtle-foreground tabular-nums">
          {total.toLocaleString("en-US")}
        </span>
      </h2>
      <div
        className={cn("min-h-36 flex-1 rounded-b-sm pt-2.5", over && dragging && "bg-tool-tint")}
      >
        {cards.length === 0 ? (
          <p className="px-0.5 py-2 text-[0.8125rem] text-muted-foreground">Nothing here.</p>
        ) : (
          <ul
            id={listId}
            data-testid={listId}
            className="m-0 grid list-none grid-cols-[minmax(0,1fr)] gap-2.5 p-0"
          >
            {full ? cards : cards.slice(0, SHOWN)}
          </ul>
        )}
        {cards.length > SHOWN ? (
          <button
            type="button"
            aria-expanded={full}
            aria-controls={listId}
            onClick={() => setFull(!full)}
            className={cn(
              FOCUS,
              "mt-1.5 cursor-pointer rounded-sm py-2 text-[0.8125rem] text-muted-foreground underline underline-offset-4 hover:text-foreground",
            )}
          >
            {full ? "Show fewer" : `Show ${cards.length - SHOWN} more`}
          </button>
        ) : null}
        {full && total > cards.length ? (
          <p className="text-[0.8125rem] text-muted-foreground">
            {(total - cards.length).toLocaleString("en-US")} more are not listed. Search to find
            them.
          </p>
        ) : null}
      </div>
    </section>
  );
}
