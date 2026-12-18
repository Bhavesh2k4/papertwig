"use client";

import { ideaIndex, searchIdeas } from "@papertwig/core/idea-search";
import { Button } from "@papertwig/ui/components/button";
import { Input } from "@papertwig/ui/components/input";
import { Label } from "@papertwig/ui/components/label";
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";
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
  /** The owner's official reply (slice 3), its date formatted on the server too. */
  reply: { text: string; at: string; date: string } | null;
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
              <h3 className="font-medium break-words">{i.title}</h3>
              {i.details ? (
                <p className="text-sm whitespace-pre-line break-words text-muted-foreground">
                  {i.details}
                </p>
              ) : null}
              <p className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span>{i.author}</span>
                <time dateTime={i.createdAt}>{i.date}</time>
                {i.categoryName ? <span>{i.categoryName}</span> : null}
              </p>
              {i.reply ? (
                <div
                  className="grid gap-1 rounded-lg border-l-2 border-foreground/30 bg-muted px-3 py-2"
                  data-testid="idea-reply"
                >
                  <p className="text-xs font-semibold">
                    Reply from {projectName} ·{" "}
                    <time dateTime={i.reply.at} className="font-normal">
                      {i.reply.date}
                    </time>
                  </p>
                  <p className="text-sm whitespace-pre-line break-words">{i.reply.text}</p>
                </div>
              ) : null}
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
