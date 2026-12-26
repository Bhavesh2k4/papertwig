// Undo and redo in the builder (owner, 2026-12-25): whole documents, as drafts are small and
// every edit makes a new one that shares what did not change. Each page of the form, and each
// tab, has its own: opening another starts a new one.

const STEPS = 100;
/** Edits closer together than this are one step, so a typed word is undone at once. */
const PAUSE_MS = 700;

export type History<T> = { past: readonly T[]; future: readonly T[]; at: number };
export const emptyHistory = { past: [], future: [], at: Number.NEGATIVE_INFINITY } as const;

/** The history after an edit made at `at` replaced `before`. */
export function remember<T>(h: History<T>, before: T, at: number): History<T> {
  const same = h.past.length > 0 && at - h.at < PAUSE_MS;
  return { past: same ? h.past : [...h.past, before].slice(-STEPS), future: [], at };
}

/** The history on opening another page: a new one, but for the edit that opened it, if one did. */
export function moveOn<T>(h: History<T>, byEdit: boolean): History<T> {
  return byEdit ? { ...emptyHistory, past: h.past.slice(-1) } : emptyHistory;
}

/** One step back or forward from `now`, or null when there is none. The next edit is its own step. */
export function step<T>(
  h: History<T>,
  now: T,
  way: "undo" | "redo",
): { doc: T; history: History<T> } | null {
  const doc = way === "undo" ? h.past.at(-1) : h.future.at(-1);
  if (doc === undefined) return null;
  const at = Number.NEGATIVE_INFINITY;
  const history =
    way === "undo"
      ? { past: h.past.slice(0, -1), future: [...h.future, now], at }
      : { past: [...h.past, now], future: h.future.slice(0, -1), at };
  return { doc, history };
}
