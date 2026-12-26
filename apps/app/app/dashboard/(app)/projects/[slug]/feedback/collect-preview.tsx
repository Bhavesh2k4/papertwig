"use client";

import { type IdeaStatus, STATUS_LABELS } from "@papertwig/core/feedback";
import { cn } from "@papertwig/ui/lib/utils";
import { useState } from "react";
import { votesText } from "./idea-parts";

export type PreviewIdea = { id: string; title: string; status: IdeaStatus; votes: number };

const VIEWS = [
  ["board", "Board"],
  ["site", "Your site"],
] as const;
const EMPTY =
  "rounded-lg border border-dashed border-border px-4 py-5 text-center text-[0.8125rem] text-muted-foreground";

type Shown = {
  projectName: string;
  allowNewIdeas: boolean;
  label: string;
  ideas: PreviewIdea[];
  posts: { id: string; title: string }[];
};

/**
 * What people see, as a picture with the project's own top ideas and latest posts: the board,
 * or the button and its drawer on a site. Nothing in it can be pressed.
 */
export function CollectPreview({ enabled, ...shown }: Shown & { enabled: boolean }) {
  const [view, setView] = useState<(typeof VIEWS)[number][0]>("board");
  return (
    <section
      aria-label="Preview"
      className="flex min-h-[28rem] min-w-0 flex-col border-border bg-background max-lg:border-t lg:border-l"
    >
      <div className="flex border-b border-border">
        {VIEWS.map(([key, name]) => (
          <button
            key={key}
            type="button"
            aria-pressed={view === key}
            onClick={() => setView(key)}
            className={cn(
              "h-11 cursor-pointer border-r border-border px-[18px] text-[0.8125rem] text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
              view === key && "bg-card font-medium text-foreground",
            )}
          >
            {name}
          </button>
        ))}
      </div>
      {!enabled ? (
        <p className="m-auto px-6 text-center text-sm text-muted-foreground">
          {view === "board" ? "Off: the board’s page is not found." : "Off: the button is hidden."}
        </p>
      ) : view === "board" ? (
        <Board {...shown} />
      ) : (
        <Site {...shown} />
      )}
    </section>
  );
}

function Board({ projectName, allowNewIdeas, ideas }: Shown) {
  return (
    <div className="grid content-start gap-4 p-5 sm:p-6" data-testid="preview-board">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs text-muted-foreground break-words">{projectName}</p>
          <p className="text-lg font-medium">Feedback</p>
        </div>
        {allowNewIdeas ? (
          <span className="rounded-lg bg-foreground px-3 py-2 text-[0.8125rem] font-medium text-background">
            Suggest an idea
          </span>
        ) : null}
      </div>
      {ideas.length === 0 ? <p className={EMPTY}>No ideas yet.</p> : null}
      {ideas.map((i) => (
        <div key={i.id} className="grid gap-2 rounded-lg border border-border bg-card p-3.5">
          <p className="text-sm font-medium break-words">{i.title}</p>
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="rounded-md border border-border px-2 py-1 font-medium text-foreground tabular-nums">
              {votesText(i.votes)}
            </span>
            {i.status === "open" ? null : STATUS_LABELS[i.status]}
          </p>
        </div>
      ))}
    </div>
  );
}

/** Someone's site in grey, with the button in its corner and its drawer open. */
function Site({ projectName, label, ideas, posts }: Shown) {
  return (
    <div className="relative flex-1 overflow-hidden" data-testid="preview-site">
      <div aria-hidden className="grid gap-2.5 p-6">
        <span className="mb-6 size-5 rounded-full bg-border" />
        <span className="h-4 w-1/3 rounded-full bg-border" />
        <span className="h-2 w-2/5 rounded-full bg-muted" />
        <span className="h-2 w-1/4 rounded-full bg-muted" />
      </div>
      <span className="absolute bottom-5 left-5 max-w-[45%] truncate rounded-full bg-foreground px-4 py-3 text-[0.8125rem] font-medium text-background">
        {label}
      </span>
      <div className="absolute inset-y-0 right-0 grid w-1/2 max-w-72 grid-cols-[minmax(0,1fr)] content-start gap-5 overflow-hidden border-l border-border bg-card p-4 text-[0.8125rem]">
        <div>
          <p className="truncate text-xs text-muted-foreground">{projectName}</p>
          <p className="text-base font-medium">What’s new</p>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
          <p className="font-medium">Latest updates</p>
          {posts.length === 0 ? <p className={EMPTY}>No updates yet.</p> : null}
          {posts.map((p) => (
            <p key={p.id} className="truncate">
              {p.title}
            </p>
          ))}
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)] gap-2">
          <p className="font-medium">Top ideas</p>
          {ideas.length === 0 ? <p className={EMPTY}>No ideas yet.</p> : null}
          {ideas.map((i) => (
            <p key={i.id} className="flex min-w-0 justify-between gap-3">
              <span className="min-w-0 truncate">{i.title}</span>
              <span className="shrink-0 text-muted-foreground tabular-nums">{i.votes}</span>
            </p>
          ))}
        </div>
      </div>
    </div>
  );
}
