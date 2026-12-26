"use client";

import { SEARCH_MAX } from "@papertwig/core/inbox";
import type { ShipIdea } from "@papertwig/db/changelog-dashboard";
import { SearchIcon } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { findIdeasAction } from "./changelog-actions";

const TYPING_MS = 200;

/** In a popover: finds ideas on the board by title, as a board can hold thousands. */
export function IdeaFinder({
  projectId,
  label,
  without,
  children,
}: {
  projectId: string;
  /** What the search box asks for. */
  label: string;
  /** An idea to leave out: the one whose page this is. */
  without?: string;
  /** One idea found. */
  children: (idea: ShipIdea) => ReactNode;
}) {
  const [found, setFound] = useState<Awaited<ReturnType<typeof findIdeasAction>> | "loading">(
    "loading",
  );
  const [q, setQ] = useState("");
  useEffect(() => {
    // An answer to letters typed since then is on its way.
    let stale = false;
    const timer = setTimeout(
      async () => {
        const result = await findIdeasAction(projectId, q).catch(() => null);
        if (!stale) setFound(result);
      },
      q ? TYPING_MS : 0,
    );
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [projectId, q]);
  const list = useRef<HTMLUListElement>(null);
  const loaded = found === "loading" ? null : found;
  const ideas = loaded?.ideas.filter((i) => i.id !== without) ?? [];

  return (
    <>
      <div className="relative border-b border-divider">
        <SearchIcon
          aria-hidden
          className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-subtle-foreground"
        />
        <input
          type="search"
          aria-label={label}
          placeholder={label}
          maxLength={SEARCH_MAX}
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            list.current?.scrollTo(0, 0);
          }}
          className="h-11 w-full rounded-t-sm bg-transparent pr-3 pl-8.5 text-sm outline-none placeholder:text-subtle-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        />
      </div>
      {ideas.length === 0 ? (
        <p role="status" className="px-3 py-6 text-center text-[0.8125rem] text-muted-foreground">
          {found === "loading"
            ? "Loading…"
            : found === null
              ? "The ideas couldn't load. Try again."
              : "No ideas found."}
        </p>
      ) : (
        <ul ref={list} className="max-h-80 overflow-y-auto p-1.5">
          {ideas.map((i) => (
            <li key={i.id}>{children(i)}</li>
          ))}
        </ul>
      )}
      {loaded?.more ? (
        <p className="border-t border-divider px-3 py-2 text-xs text-muted-foreground">
          Search to find the others.
        </p>
      ) : null}
    </>
  );
}
