import { z } from "zod";
import { type BoardIdeaStatus, CategoryId } from "./feedback.ts";
import { SEARCH_MAX } from "./inbox.ts";

// The dashboard's Ideas and Waiting tabs (Phase 10): what their address says, and how an
// idea moves between the columns. A tag is an idea's category (`idea_category`).

export const IDEA_GROUPS = ["public", "pending", "declined"] as const;
export type IdeaGroup = (typeof IDEA_GROUPS)[number];

/** `?show=&q=&tag=&page=`: the board, what waits or what was declined, and its filters. */
export type IdeaFilters = {
  show: IdeaGroup;
  /** Part of a title or its details; "" for none. */
  q: string;
  /** A tag's id. */
  tag?: string | undefined;
  /** From 2; the first page is left out. The board has no pages. */
  page?: number | undefined;
};

const FiltersShape = z.object({
  show: z.enum(IDEA_GROUPS).catch("public"),
  q: z
    .string()
    .catch("")
    .transform((q) => q.trim().slice(0, SEARCH_MAX)),
  tag: CategoryId.optional().catch(undefined),
  page: z.coerce.number().int().min(2).max(100_000).optional().catch(undefined),
});

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

/** A value that is not understood is left out, never an error. */
export function parseIdeaFilters(
  query: Record<string, string | string[] | undefined>,
): IdeaFilters {
  return FiltersShape.parse({
    show: first(query.show),
    q: first(query.q),
    tag: first(query.tag),
    page: first(query.page),
  });
}

/** The page's address for these filters, leaving out what is not set. */
export function ideasHref(base: string, f: IdeaFilters): string {
  const params = new URLSearchParams();
  if (f.show !== "public") params.set("show", f.show);
  if (f.q !== "") params.set("q", f.q);
  if (f.tag !== undefined) params.set("tag", f.tag);
  if (f.page !== undefined) params.set("page", String(f.page));
  return params.size === 0 ? base : `${base}?${params}`;
}

type Placed = {
  id: string;
  status: BoardIdeaStatus;
  votes: number;
  /** When it last changed column (else when it was made), in milliseconds. */
  movedAt: number;
};

/** A column's ideas in order: the most voted first, but Shipped has the latest first. */
export function inColumn<T extends Placed>(ideas: readonly T[], status: BoardIdeaStatus): T[] {
  return ideas
    .filter((i) => i.status === status)
    .sort((a, b) =>
      status === "shipped" ? b.movedAt - a.movedAt : b.votes - a.votes || b.movedAt - a.movedAt,
    );
}

export type IdeaColumns<T> = { ideas: T[]; totals: Record<BoardIdeaStatus, number> };

/** The board after one idea moves to another column, or off it (`declined`). */
export function moveIdea<T extends Placed>(
  board: IdeaColumns<T>,
  id: string,
  to: BoardIdeaStatus | "declined",
  now: number,
): IdeaColumns<T> {
  const moved = board.ideas.find((i) => i.id === id);
  if (!moved || moved.status === to) return board;
  const totals = { ...board.totals, [moved.status]: board.totals[moved.status] - 1 };
  if (to === "declined") return { ideas: board.ideas.filter((i) => i !== moved), totals };
  totals[to] += 1;
  return {
    ideas: board.ideas.map((i) => (i === moved ? { ...i, status: to, movedAt: now } : i)),
    totals,
  };
}
