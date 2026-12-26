"use client";

import {
  type BoardSnapshot,
  DEFAULT_IDEA_SORT,
  type IdeaSort,
  ideaSort,
  ideasIn,
  sortIdeas,
} from "@papertwig/core/feedback";
import { ideaIndex, searchIdeas } from "@papertwig/core/idea-search";
import { Button } from "@papertwig/ui/components/button";
import { type ReactNode, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { StatusBadge } from "./status-badge";
import { VoteButton } from "./vote-button";

// The board's ideas (Phase 7 slice 2) in one frame: a bar with the search, tag and order, and
// a row for each. All of it runs in the visitor's browser over the ideas on the page (core
// sortIdeas, idea-search.ts); nothing is fetched. The tag and order are kept in the address,
// which the server draws first, so a link to them works. Fifty at a time, so a long board
// stays quick on a phone.

export const PAGE_SIZE = 50;

export type ListedIdea = Pick<
  BoardSnapshot["ideas"][number],
  "id" | "title" | "details" | "categoryId" | "votes" | "recent" | "createdAt" | "status"
> & {
  /** Comments shown (slice 4). */
  comments: number;
  /** The owner replied; the reply is on the idea's page. */
  replied: boolean;
};

const SORT_NAMES: Record<IdeaSort, string> = { top: "Top", new: "New", trending: "Trending" };

export function IdeaList({
  ideas,
  tags,
  start,
  builtAt,
  now,
  empty,
  turnstileSiteKey,
  turnstileFrame,
}: {
  ideas: ListedIdea[];
  tags: BoardSnapshot["categories"];
  /** The address's tag and order. */
  start: { tag: string; sort: IdeaSort };
  /** When the page's copy was built, and the server's time: Trending counts days back. */
  builtAt: string;
  now: string;
  /** What to say when the board has no ideas at all. */
  empty: string;
  turnstileSiteKey: string;
  turnstileFrame?: string | undefined;
}) {
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState(start.tag);
  const [sort, setSort] = useState(start.sort);
  const [shown, setShown] = useState(PAGE_SIZE);
  const typed = useDeferredValue(query);
  const index = useMemo(() => ideaIndex(ideas), [ideas]);
  const box = useRef<HTMLInputElement>(null);
  // Not a controlled input: words typed before the page's script ran (a slow phone) stay,
  // and are searched for as soon as it runs.
  useEffect(() => {
    if (box.current?.value) setQuery(box.current.value);
  }, []);

  const searching = typed.trim() !== "";
  const matching = useMemo(() => {
    const ordered = sortIdeas(
      ideasIn({ ideas, categories: tags }, tag || undefined),
      sort,
      builtAt,
      new Date(now),
    );
    if (typed.trim() === "") return ordered;
    const found = new Set(searchIdeas(index, typed));
    return ordered.filter((i) => found.has(i.id));
  }, [ideas, tags, tag, sort, builtAt, now, typed, index]);
  const names = useMemo(() => new Map(tags.map((t) => [t.id, t.name])), [tags]);

  const pick = (next: { tag: string; sort: IdeaSort }) => {
    setTag(next.tag);
    setSort(next.sort);
    setShown(PAGE_SIZE);
    const q = new URLSearchParams();
    if (next.tag) q.set("category", next.tag);
    if (next.sort !== DEFAULT_IDEA_SORT) q.set("sort", next.sort);
    window.history.replaceState(null, "", q.size > 0 ? `/feedback?${q}` : "/feedback");
  };

  if (ideas.length === 0) {
    return <p className="px-5 py-12 text-center text-sm text-muted-foreground">{empty}</p>;
  }
  return (
    <>
      <div className="flex items-center border-b border-border pr-2">
        <SearchBox
          box={box}
          onType={(words) => {
            setQuery(words);
            setShown(PAGE_SIZE);
          }}
        />
        {tags.length > 0 ? (
          <BarSelect label="Tag" value={tag} onPick={(id) => pick({ tag: id, sort })}>
            <option value="">All tags</option>
            {tags.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </BarSelect>
        ) : null}
        <BarSelect label="Sort" value={sort} onPick={(by) => pick({ tag, sort: ideaSort(by) })}>
          {Object.entries(SORT_NAMES).map(([by, name]) => (
            <option key={by} value={by}>
              {name}
            </option>
          ))}
        </BarSelect>
      </div>
      <p
        aria-live="polite"
        className={
          matching.length > 0 ? "sr-only" : "px-5 py-12 text-center text-sm text-muted-foreground"
        }
      >
        {matching.length === 0
          ? searching
            ? "No ideas match your search."
            : "No ideas with this tag yet."
          : searching
            ? `${matching.length} ${matching.length === 1 ? "idea matches" : "ideas match"}.`
            : ""}
      </p>
      {matching.length > 0 ? (
        <ul className="@container divide-y divide-divider" data-testid="idea-list">
          {matching.slice(0, shown).map((i) => (
            <li key={i.id} className="p-4 sm:px-5">
              <VoteButton
                ideaId={i.id}
                title={i.title}
                votes={i.votes}
                turnstileSiteKey={turnstileSiteKey}
                turnstileFrame={turnstileFrame}
              >
                <IdeaWords idea={i} tag={i.categoryId ? names.get(i.categoryId) : undefined} />
              </VoteButton>
            </li>
          ))}
        </ul>
      ) : null}
      {matching.length > shown ? (
        <div className="border-t border-divider p-4 text-center">
          <Button variant="outline" className="h-11" onClick={() => setShown((n) => n + PAGE_SIZE)}>
            Show more ({matching.length - shown} left)
          </Button>
        </div>
      ) : null}
    </>
  );
}

function IdeaWords({ idea: i, tag }: { idea: ListedIdea; tag: string | undefined }) {
  return (
    <div className="grid min-w-0 gap-x-8 gap-y-1 @4xl:grid-cols-[minmax(0,1fr)_auto]">
      <div className="grid min-w-0 content-start gap-1">
        <h3 className="text-[0.9375rem] font-semibold text-pretty break-words">
          <a
            href={`/feedback/${i.id}`}
            className="rounded-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            {i.title}
          </a>
        </h3>
        {i.details ? (
          <p className="line-clamp-2 max-w-[75ch] text-sm break-words text-muted-foreground">
            {i.details}
          </p>
        ) : null}
      </div>
      <p className="flex max-w-72 flex-wrap items-center gap-x-3 gap-y-1 self-start pt-0.5 text-[0.8125rem] text-muted-foreground @4xl:justify-end">
        <StatusBadge status={i.status} />
        {tag ? <span>{tag}</span> : null}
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
        {i.replied ? <span>Replied</span> : null}
      </p>
    </div>
  );
}

function SearchBox({
  box,
  onType,
}: {
  box: React.RefObject<HTMLInputElement | null>;
  onType: (words: string) => void;
}) {
  return (
    <div className="relative min-w-0 flex-1">
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-subtle-foreground sm:left-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      >
        <circle cx="7" cy="7" r="4.25" />
        <path d="m10.5 10.5 3 3" />
      </svg>
      <input
        ref={box}
        type="search"
        aria-label="Search ideas"
        placeholder="Search"
        onChange={(e) => onType(e.target.value)}
        className="h-12 w-full rounded-tl-sm bg-transparent pr-2 pl-10 text-base outline-none placeholder:text-subtle-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:pl-11 md:text-sm"
        data-testid="idea-search"
      />
    </div>
  );
}

/** The phone's own list, as wide as what is picked. */
function BarSelect({
  label,
  value,
  onPick,
  children,
}: {
  label: string;
  value: string;
  onPick: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <select
      aria-label={label}
      autoComplete="off"
      value={value}
      onChange={(e) => onPick(e.target.value)}
      className="field-sizing-content h-12 max-w-32 shrink-0 cursor-pointer rounded-sm bg-transparent px-2 text-base text-ellipsis text-muted-foreground outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:max-w-48 md:text-sm"
    >
      {children}
    </select>
  );
}
