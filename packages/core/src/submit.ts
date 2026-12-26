import { z } from "zod";
import type { FormDefinition } from "./form.ts";
import type { Answers } from "./form-answers.ts";
import type { SubmissionIssue } from "./form-submission.ts";
import { FORM_SLUG_MAX, SLUG_PATTERN } from "./project-rules.ts";
import { REF_INPUT_MAX } from "./waitlist-referral.ts";

// A visitor's response as the form's page sends it (Phase 3 slice 7; ARCHITECTURE.md,
// Submit): `POST /submit?form=<slug>` on the form's pages host, JSON. The answers are
// checked separately by checkSubmission against the version named here.

/** The whole JSON body: answers are capped at 64 KB, the rest is small. */
export const SUBMIT_BODY_BYTES = 96 * 1024;

export const SubmitQuery = z.object({
  form: z.string().max(FORM_SLUG_MAX).regex(SLUG_PATTERN),
});

export const SubmitBody = z.object({
  /** The version the page showed; the response is checked against it and points at it. */
  versionId: z.uuid(),
  /** Made by the page once per fill: a double click or retry stores one response. */
  idempotencyKey: z.uuid(),
  answers: z.unknown(),
  hidden: z.unknown().optional(),
  /** Turnstile's token; missing fails the check. Tokens are at most 2048 characters. */
  turnstileToken: z.string().max(2048).optional(),
  /** The honeypot: an input people never see. Anything in it marks the response as spam. */
  website: z.string().max(1000).optional(),
  /** A waitlist link's `?ref=` (Phase 4 slice 3), read by core readRefCode; bad is ignored. */
  ref: z.string().max(REF_INPUT_MAX).optional(),
  /** Email questions confirmed with a code (email-code.ts): question id to the code's row. */
  confirmed: z.record(z.string().max(64), z.uuid()).optional(),
});
export type SubmitBody = z.infer<typeof SubmitBody>;

/** What visitors are told. Never says more than they need. */
export const SUBMIT_ERRORS = {
  badRequest: "Your answers could not be read. Please reload the page and try again.",
  notTaking: "This form is not taking responses right now.",
  tooMany: "Too many responses at once. Please wait a minute and try again.",
  invalid: "Some answers need attention.",
  human: "We could not check that you are human. Please try again.",
  files: "A file could not be attached. Please upload it again.",
  tooBig: "The files are too large together. Please remove one and try again.",
  locked: "This form needs its password. Reload the page and type it again.",
} as const;

export type SubmitResponse =
  | { ok: true }
  | { ok: false; message: string; problems?: Record<string, string> };

export function submitReply(status: number, body: SubmitResponse): Response {
  return Response.json(body, { status, headers: { "cache-control": "no-store" } });
}

/** checkSubmission's issues as the renderer shows them: the first message per question. */
export function problemsByQuestion(issues: SubmissionIssue[]): Record<string, string> {
  const problems: Record<string, string> = {};
  for (const issue of issues) {
    const [where, id] = issue.path;
    if (where === "answers" && typeof id === "string" && !(id in problems)) {
      problems[id] = issue.message;
    }
  }
  return problems;
}

export type AnswerUploads = { questionId: string; ids: string[] };

/**
 * The upload ids a checked response refers to, by question: a file question holds a list,
 * a signature one id. A response attaches exactly these, or is refused.
 */
export function answerUploads(def: FormDefinition, answers: Answers): AnswerUploads[] {
  const out: AnswerUploads[] = [];
  for (const q of def.questions) {
    if (q.type !== "file_upload" && q.type !== "signature") continue;
    const value = answers[q.id];
    const ids = Array.isArray(value)
      ? value.filter((v): v is string => typeof v === "string")
      : typeof value === "string"
        ? [value]
        : [];
    if (ids.length > 0) out.push({ questionId: q.id, ids });
  }
  return out;
}

/** True when the honeypot holds anything but spaces. */
export function isHoneypotFilled(website: string | undefined): boolean {
  return (website ?? "").trim() !== "";
}
