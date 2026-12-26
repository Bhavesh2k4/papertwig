import { z } from "zod";
import { EMAIL_CODE_DIGITS } from "./form-rules.ts";
import { FORM_SLUG_MAX, NAME_MAX, SLUG_PATTERN } from "./project-rules.ts";

// "Verify email" on an email question (owner, 2026-12-26; paid plans): the visitor types a code
// we email them before going on, and the submit route checks again that they did. Codes are
// short, so what keeps them safe is how few guesses and sends there are.

/** A code works this long, for this many guesses. */
export const CODE_LIVE_MS = 10 * 60 * 1000;
export const CODE_TRIES = 5;
/** A confirmed email counts this long; then the row is deleted. */
export const CODE_KEPT_MS = 24 * 60 * 60 * 1000;
/** Codes to one address: this far apart, and at most this many an hour in a workspace. */
export const CODE_AGAIN_MS = 30 * 1000;
export const CODES_PER_ADDRESS = 5;
/** Codes one form, or one testimonial page, sends an hour: a bound on abuse and its cost. */
export const CODES_PER_FORM = 1_000;

const CODE = new RegExp(`^\\d{${EMAIL_CODE_DIGITS}}$`);

export const CODE_BODY_BYTES = 8 * 1024;
export const CodeQuery = z.object({ form: z.string().max(FORM_SLUG_MAX).regex(SLUG_PATTERN) });
export const SendCodeBody = z.object({
  /** The version the page showed. */
  versionId: z.uuid(),
  questionId: z.string().max(64),
  email: z.string().max(320),
  turnstileToken: z.string().max(2048),
});
export const CheckCodeBody = z.object({
  versionId: z.uuid(),
  id: z.uuid(),
  code: z.string().regex(CODE),
});
/** The same on a project's testimonial page, which has no versions or questions. */
export const SendTestimonialCodeBody = SendCodeBody.pick({ turnstileToken: true }).extend({
  email: z.string().trim().toLowerCase().max(320).pipe(z.email()),
});
export const CheckTestimonialCodeBody = CheckCodeBody.pick({ id: true, code: true });

/** Payload of the `form.email_code` job, sealed: it holds a live code and the address. */
export const EmailCodePayload = z.object({
  email: z.email(),
  code: z.string().regex(CODE),
  /** The form's name, or the project's for its testimonial page. */
  formName: z.string().min(1).max(NAME_MAX),
  /** Past this the code no longer works, so a late job sends nothing. */
  until: z.iso.datetime(),
});
export type EmailCodePayload = z.infer<typeof EmailCodePayload>;

export const CODE_ERRORS = {
  notSent: "The code could not be sent. Please try again.",
  tooSoon: "We just sent a code to this address. Wait 30 seconds, then ask again.",
  tooMany: "Too many codes for now. Please try again in an hour.",
  wrong: "That code is not right.",
  expired: "That code no longer works. Get a new one.",
} as const;

/** `email`: the address Google gave, for the page to fill in. */
export type CodeReply = { ok: true; id?: string; email?: string } | { ok: false; message: string };

/** Six random digits. */
export function newEmailCode(): string {
  const [n = 0] = crypto.getRandomValues(new Uint32Array(1));
  return String(n % 10 ** EMAIL_CODE_DIGITS).padStart(EMAIL_CODE_DIGITS, "0");
}

/** What is stored for a code: its SHA-256 with the row's id, hex. */
export async function hashEmailCode(id: string, code: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${id}:${code}`));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
