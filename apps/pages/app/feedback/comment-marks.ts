"use client";

// This browser's own comments (Phase 7 slice 4), kept in its storage for this host so they
// show at once, before the board's next rebuild puts them on the page for everyone.
// `waiting`: sent with an email, not confirmed yet; the emailed link, opened here, makes
// them `posted`. Only a hint: the server decides what shows. Kept 7 days at most (a link's
// life), so the list stays small.

export type OwnComment = {
  id: string;
  author: string | null;
  body: string;
  createdAt: string;
  state: "posted" | "waiting";
  /** When it was posted here (ISO), to compare with the page copy's build time. */
  postedAt?: string;
};

const KEY = "papertwig.comments";
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;

function read(): Record<string, OwnComment[]> {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    if (typeof parsed !== "object" || parsed === null) return {};
    const since = Date.now() - KEEP_MS;
    const kept: Record<string, OwnComment[]> = {};
    for (const [ideaId, list] of Object.entries(parsed)) {
      if (!Array.isArray(list)) continue;
      const fresh = list.filter(
        (c): c is OwnComment =>
          typeof c?.id === "string" &&
          typeof c.body === "string" &&
          typeof c.createdAt === "string" &&
          (c.state === "posted" || c.state === "waiting") &&
          Date.parse(c.createdAt) > since,
      );
      if (fresh.length > 0) kept[ideaId] = fresh;
    }
    return kept;
  } catch {
    return {};
  }
}

function write(all: Record<string, OwnComment[]>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    // Storage off or full: own comments just show from the next rebuild.
  }
}

export function ownComments(ideaId: string): OwnComment[] {
  return read()[ideaId] ?? [];
}

export function saveOwnComment(ideaId: string, comment: OwnComment): void {
  const all = read();
  all[ideaId] = [...(all[ideaId] ?? []).filter((c) => c.id !== comment.id), comment];
  write(all);
}

/** After the emailed link was opened here: the waiting comments are posted now. */
export function promoteOwnComments(): void {
  const all = read();
  const now = new Date().toISOString();
  for (const list of Object.values(all)) {
    for (const c of list) {
      if (c.state === "waiting") {
        c.state = "posted";
        c.postedAt = now;
      }
    }
  }
  write(all);
}
