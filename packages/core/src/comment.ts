import { z } from "zod";
import { EMAIL_MAX, VOTER_NAME_MAX } from "./feedback.ts";

// Comments on a feedback board's ideas (Phase 7 slice 4; DECISIONS 2026-12-22). Plain text
// from a verified person: from a browser this host remembers (the `pt_voter` cookie, core
// vote.ts) it is posted at once; from any other, it waits for the link emailed to that
// address, the same link that confirms votes. A comment never confirmed is never shown.

export const COMMENT_MAX = 1000;

/**
 * The newest comments of one idea that its KV copy holds (`comments/<project>/<idea>`).
 * At 1,000 characters each that is about 0.6 MB at the longest.
 */
export const IDEA_COMMENTS_SNAPSHOT = 500;

export const COMMENT_ERRORS = {
  body: `Write a comment of up to ${COMMENT_MAX} characters.`,
  name: `Keep your name to ${VOTER_NAME_MAX} characters.`,
  email: "Enter your email address.",
  badRequest: "Your comment could not be read. Please reload the page and try again.",
  closed: "This idea isn't taking comments right now.",
  human: "We could not check that you are human. Please try again.",
  tooMany: "Too many comments at once. Please wait a minute and try again.",
} as const;

/** Line breaks as `\n`, at most two in a row; trimmed. */
function tidy(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/**
 * What the idea's page sends to `POST /feedback/comment`. The email and Turnstile token
 * come only from a browser this host doesn't remember.
 */
export const CommentBody = z.object({
  ideaId: z.uuid(),
  body: z
    .string()
    .max(COMMENT_MAX * 2, COMMENT_ERRORS.body)
    .transform(tidy)
    .pipe(z.string().min(1, COMMENT_ERRORS.body).max(COMMENT_MAX, COMMENT_ERRORS.body)),
  name: z.string().trim().max(VOTER_NAME_MAX, COMMENT_ERRORS.name).default(""),
  email: z
    .string()
    .trim()
    .max(EMAIL_MAX, COMMENT_ERRORS.email)
    .pipe(z.email(COMMENT_ERRORS.email))
    .optional(),
  turnstileToken: z.string().max(2048).optional(),
  /** The honeypot. Anything in it and nothing is stored. */
  website: z.string().max(1000).optional(),
});
export type CommentBody = z.infer<typeof CommentBody>;

export const COMMENT_BODY_BYTES = 8 * 1024;

/**
 * `posted`: saved and confirmed (others see it at the next rebuild). `check_email`: saved,
 * waiting for the link just sent; `sent_already`: saved, a link went out in the last 10
 * minutes. `need_email`: this browser isn't remembered, so ask for the email.
 */
export type CommentState = "posted" | "check_email" | "sent_already" | "need_email";
export type CommentProblems = Partial<Record<"body" | "name" | "email", string>>;
export type CommentResponse =
  | { ok: true; state: CommentState; comment?: { id: string; createdAt: string } }
  | { ok: false; message: string; problems?: CommentProblems };

/** On the idea's page after its emailed link is opened: says the comment is posted. */
export const COMMENTED_PARAM = "commented";

/** One idea's comments in KV, built by the jobs Worker. Oldest first. */
export const IdeaComments = z.object({
  v: z.literal(1),
  ideaId: z.string(),
  comments: z.array(
    z.object({
      id: z.string(),
      /** The name the commenter gave, or null ("Someone"). Never an email. */
      author: z.string().nullable(),
      body: z.string(),
      createdAt: z.string(),
    }),
  ),
  builtAt: z.string(),
});
export type IdeaComments = z.infer<typeof IdeaComments>;

/** A comment's id, from the owner's forms or a visitor's report. */
export const CommentId = z.uuid();

/** A visitor's report of a comment (slice 4b): counted for the owner, nothing public. */
export const CommentReportBody = z.object({ commentId: CommentId });
export type CommentReportResponse = { ok: true } | { ok: false; message: string };

export const REPORT_ERRORS = {
  failed: "That didn't work. Please reload the page and try again.",
  tooMany: "Too many reports at once. Please wait a minute and try again.",
} as const;
