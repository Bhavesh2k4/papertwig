"use client";

import { useSyncExternalStore } from "react";

// Which ideas this browser voted for (Phase 7 slice 1b), kept in the browser's own storage
// for this host, so the board's page needs no database read to show them. `waiting`: sent
// with an email, not confirmed yet; the emailed link, opened here, makes them `voted`
// (PromoteWaiting). Only a hint: the server decides what counts.

export type Mark = "voted" | "waiting";
type Marks = Record<string, Mark>;

const KEY = "papertwig.votes";
const CHANGED = "papertwig-votes";

function read(): Marks {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    if (typeof parsed !== "object" || parsed === null) return {};
    return Object.fromEntries(
      Object.entries(parsed).filter(([, m]) => m === "voted" || m === "waiting"),
    ) as Marks;
  } catch {
    return {};
  }
}

function write(marks: Marks): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(marks));
  } catch {
    // Storage off or full: the marks just aren't kept.
  }
  window.dispatchEvent(new Event(CHANGED));
}

function subscribe(onChange: () => void): () => void {
  window.addEventListener(CHANGED, onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener(CHANGED, onChange);
    window.removeEventListener("storage", onChange);
  };
}

export function setMark(ideaId: string, mark: Mark | null): void {
  const marks = read();
  if (mark) marks[ideaId] = mark;
  else delete marks[ideaId];
  write(marks);
}

/** After the emailed link was opened here: the waiting votes now count. */
export function promoteWaiting(): void {
  const marks = read();
  for (const id of Object.keys(marks)) marks[id] = "voted";
  write(marks);
}

/** This browser's mark on an idea; none while rendering on the server. */
export function useMark(ideaId: string): Mark | undefined {
  return useSyncExternalStore(
    subscribe,
    () => read()[ideaId],
    () => undefined,
  );
}
