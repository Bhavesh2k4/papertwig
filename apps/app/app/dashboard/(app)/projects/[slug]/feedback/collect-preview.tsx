"use client";

import { type IdeaStatus, STATUS_LABELS } from "@papertwig/core/feedback";
import { cn } from "@papertwig/ui/lib/utils";
import type { EmbedKind } from "./collect-embed";

export type PreviewIdea = { id: string; title: string; status: IdeaStatus; votes: number };

const VIEWS = [
  ["board", "Board"],
  ["site", "Your site"],
] as const;
export type PreviewView = (typeof VIEWS)[number][0];
const EMPTY =
  "rounded-sm border border-border px-4 py-5 text-center text-[0.8125rem] text-muted-foreground";

type Shown = {
  projectName: string;
  allowNewIdeas: boolean;
  label: string;
  ideas: PreviewIdea[];
  moving: PreviewIdea[];
  posts: { id: string; title: string }[];
};

/**
 * What people see, as a picture with the project's own top ideas and latest posts: the board,
 * or what the chosen code puts on a site. Nothing in it can be pressed.
 */
export function CollectPreview({
  enabled,
  view,
  onView,
  embed,
  ...shown
}: Shown & {
  enabled: boolean;
  view: PreviewView;
  onView: (view: PreviewView) => void;
  embed: EmbedKind;
}) {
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
            onClick={() => onView(key)}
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
          {view === "board"
            ? "Off: the board’s page is not found."
            : "Off: nothing shows on your site."}
        </p>
      ) : view === "board" ? (
        <Board {...shown} />
      ) : embed === "button" ? (
        <Site {...shown} />
      ) : (
        <InPage embed={embed} {...shown} />
      )}
    </section>
  );
}

function Board({ projectName, allowNewIdeas, ideas }: Shown) {
  return (
    <div className="grid content-start gap-4 p-5 sm:p-6" data-testid="preview-board">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="min-w-0 text-lg font-semibold break-words">{projectName}</p>
        {allowNewIdeas ? (
          <span className="rounded-sm bg-foreground px-3 py-2 text-[0.8125rem] font-semibold text-background">
            Suggest an idea
          </span>
        ) : null}
      </div>
      <p className="flex gap-4 border-b border-border text-[0.8125rem] text-muted-foreground">
        <span className="-mb-px border-b-2 border-foreground pb-2 font-semibold text-foreground">
          Ideas
        </span>
        <span>Roadmap</span>
        <span>Changelog</span>
      </p>
      <div className="divide-y divide-divider overflow-hidden rounded-sm border border-border bg-card">
        {ideas.length === 0 ? (
          <p className="px-4 py-8 text-center text-[0.8125rem] text-muted-foreground">
            No ideas yet.
          </p>
        ) : (
          <p className="flex justify-between px-3.5 py-2.5 text-[0.8125rem] text-muted-foreground">
            <span>Search</span>
            <span>Top</span>
          </p>
        )}
        {ideas.map((i) => (
          <div key={i.id} className="flex items-start gap-3 p-3.5">
            <span className="grid size-11 shrink-0 place-content-center rounded-sm border border-input text-[0.8125rem] font-semibold tabular-nums">
              <span className="sr-only">Votes: </span>
              {i.votes}
            </span>
            <div className="grid min-w-0 gap-1">
              <p className="text-sm font-semibold break-words">{i.title}</p>
              {i.status === "open" ? null : (
                <p className="justify-self-start rounded-sm bg-muted px-1.5 py-0.5 text-xs font-medium">
                  {STATUS_LABELS[i.status]}
                </p>
              )}
            </div>
          </div>
        ))}
      </div>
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

const COLUMNS = ["planned", "in_progress", "shipped"] as const;

/** A page of someone's site in grey, with the roadmap or the changelog in it. */
function InPage({ embed, moving, posts }: Shown & { embed: "roadmap" | "changelog" }) {
  return (
    <div className="grid content-start gap-5 p-6 text-[0.8125rem]" data-testid="preview-site">
      <div aria-hidden className="grid gap-2.5">
        <span className="mb-4 size-5 rounded-full bg-border" />
        <span className="h-4 w-1/3 rounded-full bg-border" />
        <span className="h-2 w-2/5 rounded-full bg-muted" />
      </div>
      {embed === "roadmap" ? (
        <div className="grid gap-3 rounded-sm bg-card p-4 sm:grid-cols-3">
          {COLUMNS.map((status) => (
            <div
              key={status}
              className="grid min-w-0 grid-cols-[minmax(0,1fr)] content-start gap-2"
            >
              <p className="border-b border-border pb-2 font-semibold">{STATUS_LABELS[status]}</p>
              {moving
                .filter((i) => i.status === status)
                .map((i) => (
                  <p key={i.id} className="rounded-sm border border-border p-2.5 break-words">
                    {i.title}
                  </p>
                ))}
            </div>
          ))}
        </div>
      ) : posts.length === 0 ? (
        <p className={cn(EMPTY, "bg-card")}>No updates yet.</p>
      ) : (
        <div className="divide-y divide-divider rounded-sm border border-border bg-card">
          {posts.map((p) => (
            <div key={p.id} className="grid gap-2.5 p-4">
              <p className="text-sm font-semibold break-words">{p.title}</p>
              <span aria-hidden className="h-2 w-4/5 rounded-full bg-muted" />
              <span aria-hidden className="h-2 w-3/5 rounded-full bg-muted" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
