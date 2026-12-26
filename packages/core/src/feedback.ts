import { z } from "zod";
import { ShownBoardPage } from "./board-page.ts";

// Acorn Feedback (Phase 7; ARCHITECTURE.md, Feedback board): one board per project, on the
// project's pages host at `/feedback`. Visitors suggest ideas into an approval queue; the
// owner and members approve or decline them. The public pages read a snapshot of the board
// from KV (BoardSnapshot below), so reading the board never queries Postgres.

/** The paths a board takes on a project's site, so no form can have them as its slug. */
export const BOARD_PATHS = ["feedback", "roadmap", "changelog"] as const;

export const IDEA_TITLE_MIN = 3;
export const IDEA_TITLE_MAX = 100;
export const IDEA_DETAILS_MAX = 2000;
export const VOTER_NAME_MAX = 50;
export const CATEGORY_NAME_MAX = 30;
export const MAX_CATEGORIES = 20;
export const EMAIL_MAX = 254;
/** The owner's official reply to an idea (slice 3): plain text. */
export const IDEA_REPLY_MAX = 2000;
/**
 * The newest public ideas a board's KV copy holds. At the longest an idea is about 4 KB with
 * its reply, so the copy stays well under KV's 25 MiB value limit.
 */
export const BOARD_SNAPSHOT_IDEAS = 2000;

/** Statuses of an idea. `pending` waits in the approval queue and is never public. */
export const IDEA_STATUSES = [
  "pending",
  "open",
  "planned",
  "in_progress",
  "shipped",
  "declined",
] as const;
export const IdeaStatus = z.enum(IDEA_STATUSES);
export type IdeaStatus = z.infer<typeof IdeaStatus>;

/** Statuses shown on the public board (not waiting, not declined). */
export const PUBLIC_IDEA_STATUSES: readonly IdeaStatus[] = [
  "open",
  "planned",
  "in_progress",
  "shipped",
];

/** Statuses that take votes (slice 5): a shipped idea keeps its count, closed to votes. */
export const VOTABLE_IDEA_STATUSES: readonly IdeaStatus[] = ["open", "planned", "in_progress"];

/** The statuses the owner sets on an idea on the board (slice 5); declining is apart. */
export const BOARD_IDEA_STATUSES = ["open", "planned", "in_progress", "shipped"] as const;
export const BoardIdeaStatus = z.enum(BOARD_IDEA_STATUSES, "Choose a status from the list.");
export type BoardIdeaStatus = z.infer<typeof BoardIdeaStatus>;

/** How a status reads, in the dashboard and on the board. */
export const STATUS_LABELS: Record<IdeaStatus, string> = {
  pending: "Waiting for approval",
  open: "Open",
  planned: "Planned",
  in_progress: "In progress",
  shipped: "Shipped",
  declined: "Declined",
};

export const IDEA_ERRORS = {
  title: `Give your idea a title of ${IDEA_TITLE_MIN} to ${IDEA_TITLE_MAX} characters.`,
  details: `Keep the details to ${IDEA_DETAILS_MAX} characters.`,
  name: `Keep your name to ${VOTER_NAME_MAX} characters.`,
  email: "Enter your email address.",
  category: "Choose a category from the list.",
  badRequest: "Your idea could not be read. Please reload the page and try again.",
  closed: "This board isn't taking new ideas right now.",
  tooMany: "Too many ideas at once. Please wait a minute and try again.",
  human: "We could not check that you are human. Please try again.",
} as const;

const text = (max: number, message: string) => z.string().trim().max(max, message);

/** What a visitor sends to `POST /feedback/submit` on the project's pages host (JSON). */
export const SubmitIdeaBody = z.object({
  title: text(IDEA_TITLE_MAX, IDEA_ERRORS.title).min(IDEA_TITLE_MIN, IDEA_ERRORS.title),
  details: text(IDEA_DETAILS_MAX, IDEA_ERRORS.details).default(""),
  /** A category of this board, or none. Another board's reads as none chosen. */
  categoryId: z.uuid(IDEA_ERRORS.category).nullable().default(null),
  name: text(VOTER_NAME_MAX, IDEA_ERRORS.name).default(""),
  email: z.string().trim().max(EMAIL_MAX, IDEA_ERRORS.email).pipe(z.email(IDEA_ERRORS.email)),
  /** Turnstile's token; missing fails the check. Tokens are at most 2048 characters. */
  turnstileToken: z.string().max(2048).optional(),
  /** The honeypot: an input people never see. Anything in it and nothing is stored. */
  website: z.string().max(1000).optional(),
});
export type SubmitIdeaBody = z.infer<typeof SubmitIdeaBody>;

/** The whole JSON body is small: a title, details and a token. */
export const SUBMIT_IDEA_BODY_BYTES = 16 * 1024;

export type IdeaProblems = Partial<Record<keyof SubmitIdeaBody, string>>;
export type SubmitIdeaResponse =
  | { ok: true }
  | { ok: false; message: string; problems?: IdeaProblems };

export const CategoryName = z
  .string()
  .trim()
  .min(1, "Enter a name.")
  .max(CATEGORY_NAME_MAX, `Use ${CATEGORY_NAME_MAX} characters or fewer.`);

export const IdeaId = z.uuid("That idea was not found.");

/** The owner's reply as typed; empty removes it. */
export const IdeaReply = z
  .string()
  .trim()
  .max(IDEA_REPLY_MAX, `Keep the reply to ${IDEA_REPLY_MAX} characters.`);

/** An idea the owner adds: their own, so it has no author's address and no vote. */
export const NewIdea = SubmitIdeaBody.pick({ title: true, details: true, categoryId: true });
export type NewIdea = z.infer<typeof NewIdea>;
export const CategoryId = z.uuid("That category was not found.");

/**
 * What the public pages read from KV (`board/<project slug>`), built by the jobs Worker
 * from Postgres. `state` is "off" when the owner closed the board, "locked" when the
 * project is past the plan's limit; neither shows any idea.
 */
export const BoardSnapshot = z.object({
  /**
   * 3 from slice 2 (recent votes); 2 added votes. A copy of another version reads as
   * missing and is rebuilt.
   */
  v: z.literal(3),
  state: z.enum(["open", "off", "locked"]),
  projectName: z.string(),
  allowNewIdeas: z.boolean(),
  /** "Made with papertwig" in the corner: plans that can't remove it. */
  badge: z.boolean(),
  /** What the owner added around the board (board-page.ts); left out when nothing. */
  page: ShownBoardPage.optional(),
  categories: z.array(z.object({ id: z.string(), name: z.string() })),
  ideas: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      details: z.string(),
      categoryId: z.string().nullable(),
      /**
       * The name the author gave, or null ("Someone"); the project's name on an idea the
       * owner added. Never an email.
       */
      author: z.string().nullable(),
      status: IdeaStatus,
      /** Confirmed votes when the copy was built. */
      votes: z.number().int().nonnegative(),
      /**
       * Votes confirmed on each of the last RECENT_DAYS days (UTC), the day the copy was
       * built first; left out when there were none. See recentVotes.
       */
      recent: z.array(z.number().int().nonnegative()).length(7).optional(),
      /**
       * The owner's official reply and when it was last saved (slice 3); left out when there
       * is none, so a copy built before it still reads.
       */
      reply: z.object({ text: z.string(), at: z.string() }).optional(),
      /** Comments shown (slice 4); left out when none, so its copy is never read. */
      comments: z.number().int().positive().optional(),
      /** When a shipped idea was marked shipped (slice 5), for the roadmap's order. */
      shippedAt: z.string().optional(),
      /** The newest published changelog post that shipped it (slice 7); left out when none. */
      shippedIn: z.object({ slug: z.string(), title: z.string() }).optional(),
      createdAt: z.string(),
    }),
  ),
  /**
   * Ideas merged into one on the board (slice 4): merged idea's id to the other's, so an
   * old link goes on. Left out when there are none.
   */
  merged: z.record(z.string(), z.string()).optional(),
  builtAt: z.string(),
});
export type BoardSnapshot = z.infer<typeof BoardSnapshot>;

/** A built snapshot's state: off and locked boards show no ideas. */
export function boardState(board: { enabled: boolean; locked: boolean }): BoardSnapshot["state"] {
  if (!board.enabled) return "off";
  return board.locked ? "locked" : "open";
}

/** Whether a visitor's idea may be stored now. */
export function takesIdeas(snapshot: Pick<BoardSnapshot, "state" | "allowNewIdeas">): boolean {
  return snapshot.state === "open" && snapshot.allowNewIdeas;
}

/**
 * The Ideas tab's ideas in a category, or all of them; newest first as built. Shipped ideas
 * live on the roadmap (slice 5), not here.
 */
export function ideasIn<T extends Pick<BoardSnapshot["ideas"][number], "status" | "categoryId">>(
  snapshot: { ideas: readonly T[]; categories: BoardSnapshot["categories"] },
  categoryId: string | undefined,
): T[] {
  const listed = snapshot.ideas.filter((i) => i.status !== "shipped");
  if (!categoryId || !snapshot.categories.some((c) => c.id === categoryId)) return listed;
  return listed.filter((i) => i.categoryId === categoryId);
}

/** The roadmap's columns (slice 5), in order. */
export const ROADMAP_COLUMNS = ["planned", "in_progress", "shipped"] as const;
export type RoadmapColumn = (typeof ROADMAP_COLUMNS)[number];

/**
 * The board's ideas by roadmap column: planned and in progress by votes, shipped newest
 * shipped first (its idea's date when the copy has none); ties go to the newer idea.
 */
export function roadmap<
  T extends Pick<BoardSnapshot["ideas"][number], "status" | "votes" | "createdAt" | "id"> & {
    shippedAt?: string;
  },
>(ideas: readonly T[]): Record<RoadmapColumn, T[]> {
  const newer = (a: T, b: T) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);
  const top = (a: T, b: T) => b.votes - a.votes || newer(a, b);
  const shipped = (a: T, b: T) =>
    (b.shippedAt ?? b.createdAt).localeCompare(a.shippedAt ?? a.createdAt) || newer(a, b);
  const of = (status: RoadmapColumn) => ideas.filter((i) => i.status === status);
  return {
    planned: of("planned").sort(top),
    in_progress: of("in_progress").sort(top),
    shipped: of("shipped").sort(shipped),
  };
}

/** The board's orders (slice 2): most votes, newest, most votes in the last week. */
export const IDEA_SORTS = ["top", "new", "trending"] as const;
export type IdeaSort = (typeof IDEA_SORTS)[number];
export const DEFAULT_IDEA_SORT: IdeaSort = "top";

/** Trending counts votes from this many days (UTC), today included. */
export const RECENT_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;
const utcDay = (iso: string | Date) => Math.floor(new Date(iso).getTime() / DAY_MS);

/**
 * An idea's votes in the RECENT_DAYS days up to `now`, from its copy's daily counts. Exact
 * without rebuilding the copy each day: any vote rebuilds it, so the days since it was
 * built had none, and the counts that fall out of the window are simply dropped.
 */
export function recentVotes(
  idea: Pick<BoardSnapshot["ideas"][number], "recent">,
  builtAt: string,
  now: Date,
): number {
  if (!idea.recent) return 0;
  const age = Math.max(0, utcDay(now) - utcDay(builtAt));
  return idea.recent.reduce((sum, n, i) => (i + age < RECENT_DAYS ? sum + n : sum), 0);
}

/** The sort a board's address asks for (`?sort=`), else the default. */
export function ideaSort(value: unknown): IdeaSort {
  return IDEA_SORTS.find((s) => s === value) ?? DEFAULT_IDEA_SORT;
}

/** Ideas in a board's order; ties go to the newer idea. Does not change `ideas`. */
export function sortIdeas<
  T extends Pick<BoardSnapshot["ideas"][number], "votes" | "recent" | "createdAt" | "id">,
>(ideas: readonly T[], sort: IdeaSort, builtAt: string, now: Date): T[] {
  const newer = (a: T, b: T) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);
  const recent = new Map(ideas.map((i) => [i.id, recentVotes(i, builtAt, now)]));
  const order: Record<IdeaSort, (a: T, b: T) => number> = {
    new: newer,
    top: (a, b) => b.votes - a.votes || newer(a, b),
    trending: (a, b) =>
      (recent.get(b.id) ?? 0) - (recent.get(a.id) ?? 0) || b.votes - a.votes || newer(a, b),
  };
  return [...ideas].sort(order[sort]);
}

/** Problems with a sent idea, by field, for the form to show. */
export function ideaProblems(
  issues: readonly { path: readonly PropertyKey[]; message: string }[],
): IdeaProblems {
  const problems: IdeaProblems = {};
  for (const issue of issues) {
    const field = issue.path[0];
    if (typeof field === "string" && field in SubmitIdeaBody.shape) {
      const key = field as keyof SubmitIdeaBody;
      problems[key] ??= issue.message;
    }
  }
  return problems;
}
