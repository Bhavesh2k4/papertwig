import { z } from "zod";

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
/**
 * The newest public ideas a board's KV copy holds. At the longest an idea is about 2 KB, so
 * the copy stays well under KV's 25 MiB value limit.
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
export const CategoryId = z.uuid("That category was not found.");

/**
 * What the public pages read from KV (`board/<project slug>`), built by the jobs Worker
 * from Postgres. `state` is "off" when the owner closed the board, "locked" when the
 * project is past the plan's limit; neither shows any idea.
 */
export const BoardSnapshot = z.object({
  /** 2 from slice 1b (votes); a copy of another version reads as missing and is rebuilt. */
  v: z.literal(2),
  state: z.enum(["open", "off", "locked"]),
  projectName: z.string(),
  allowNewIdeas: z.boolean(),
  /** "Made with papertwig" in the corner: plans that can't remove it. */
  badge: z.boolean(),
  categories: z.array(z.object({ id: z.string(), name: z.string() })),
  ideas: z.array(
    z.object({
      id: z.string(),
      title: z.string(),
      details: z.string(),
      categoryId: z.string().nullable(),
      /** The name the author gave, or null ("Someone"). Never an email. */
      author: z.string().nullable(),
      status: IdeaStatus,
      /** Confirmed votes when the copy was built. */
      votes: z.number().int().nonnegative(),
      createdAt: z.string(),
    }),
  ),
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

/** The board's own ideas in a category, or all of them; newest first as built. */
export function ideasIn(
  snapshot: Pick<BoardSnapshot, "ideas" | "categories">,
  categoryId: string | undefined,
): BoardSnapshot["ideas"] {
  if (!categoryId || !snapshot.categories.some((c) => c.id === categoryId)) return snapshot.ideas;
  return snapshot.ideas.filter((i) => i.categoryId === categoryId);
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
