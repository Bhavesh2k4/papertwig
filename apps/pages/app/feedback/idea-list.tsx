"use client";

import type { IdeaStatus } from "@papertwig/core/feedback";
import { ideaIndex, searchIdeas } from "@papertwig/core/idea-search";
import { Button } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
import { ReplyNote } from "./reply-note";
import { StatusBadge } from "./status-badge";
import { VoteButton } from "./vote-button";

// The board's ideas (Phase 7 slice 2), in the order the page chose (core sortIdeas). The
// search box filters them in the visitor's browser (core idea-search.ts), keeping that
// order; nothing is fetched. Fifty at a time, so a long board stays quick on a phone.

export const PAGE_SIZE = 50;

export type ListedIdea = {
  id: string;
  title: string;
  details: string;
  author: string;
  /** Formatted on the server, so the browser's time zone can't change it. */
  date: string;
  createdAt: string;
  categoryName: string | null;
  votes: number;
  /** Open, planned or in progress: shipped ideas are on the roadmap (slice 5). */
  status: IdeaStatus;
  /** The owner's official reply (slice 3), its date formatted on the server too. */
  reply: { text: string; at: string; date: string } | null;
  /** Comments shown (slice 4). */
  comments: number;
};

export function IdeaList({
  ideas,
  projectName,
  empty,
  turnstileSiteKey,
  turnstileFrame,
}: {
  ideas: ListedIdea[];
  /** Whose replies they are: "Reply from Acme". */
  projectName: string;
  /** What to say when the list has no ideas at all. */
  empty: string;
  turnstileSiteKey: string;
  turnstileFrame?: string;
}) {
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(PAGE_SIZE);
  const deferred = useDeferredValue(query);
  const index = useMemo(() => ideaIndex(ideas), [ideas]);
  const id = useId();
  const box = useRef<HTMLInputElement>(null);
  // Not a controlled input: words typed before the page's script ran (a slow phone) stay,
  // and are searched for as soon as it runs.
  useEffect(() => {
    if (box.current?.value) setQuery(box.current.value);
  }, []);

  const matching = useMemo(() => {
    if (deferred.trim() === "") return ideas;
    const found = new Set(searchIdeas(index, deferred));
    return ideas.filter((i) => found.has(i.id));
  }, [deferred, ideas, index]);
  const searching = deferred.trim() !== "";

  if (ideas.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-muted-foreground">
        {empty}
      </p>
    );
  }
  return (
    <div className="grid gap-4">
      <div className="grid gap-2">
        <Label htmlFor={`${id}-search`} className="sr-only">
          Search ideas
        </Label>
        <Input
          id={`${id}-search`}
          type="search"
          placeholder="Search ideas"
          ref={box}
          onChange={(e) => {
            setQuery(e.target.value);
            setShown(PAGE_SIZE);
          }}
          data-testid="idea-search"
        />
        <p aria-live="polite" className="text-sm text-muted-foreground">
          {searching
            ? matching.length === 0
              ? "No ideas match your search."
              : `${matching.length} ${matching.length === 1 ? "idea matches" : "ideas match"}.`
            : ""}
        </p>
      </div>
      {matching.length > 0 ? (
        <ul className="grid gap-3" data-testid="idea-list">
          {matching.slice(0, shown).map((i) => (
            <li key={i.id} className="grid gap-2 rounded-xl border border-border bg-card p-4">
              <h3 className="font-medium break-words">
                <a
                  href={`/feedback/${i.id}`}
                  className="rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                >
                  {i.title}
                </a>
              </h3>
              {i.details ? (
                <p className="text-sm whitespace-pre-line break-words text-muted-foreground">
                  {i.details}
                </p>
              ) : null}
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <StatusBadge status={i.status} />
                <span>{i.author}</span>
                <time dateTime={i.createdAt}>{i.date}</time>
                {i.categoryName ? <span>{i.categoryName}</span> : null}
                <a
                  href={`/feedback/${i.id}#comments`}
                  className="rounded-sm underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                  data-testid="comment-count"
                >
                  {i.comments === 0
                    ? "Comment"
                    : `${i.comments} ${i.comments === 1 ? "comment" : "comments"}`}
                  <span className="sr-only"> on {i.title}</span>
                </a>
              </p>
              {i.reply ? <ReplyNote projectName={projectName} reply={i.reply} /> : null}
              <VoteButton
                ideaId={i.id}
                title={i.title}
                votes={i.votes}
                turnstileSiteKey={turnstileSiteKey}
                turnstileFrame={turnstileFrame}
              />
            </li>
          ))}
        </ul>
      ) : null}
      {matching.length > shown ? (
        <Button
          variant="outline"
          className="justify-self-start"
          onClick={() => setShown((n) => n + PAGE_SIZE)}
        >
          Show more ({matching.length - shown} left)
        </Button>
      ) : null}
    </div>
  );
}
