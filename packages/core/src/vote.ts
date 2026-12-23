import { z } from "zod";
import { EMAIL_MAX } from "./feedback.ts";
import { fromBase64Url, importHmacKey, toBase64Url } from "./file-link.ts";
import { LINK_TOKEN_PARAM } from "./waitlist-status.ts";

// Votes on a feedback board's ideas (Phase 7 slice 1b; DECISIONS 2026-12-18). A vote counts
// once it is confirmed: from a browser this host remembers (the signed `pt_voter` cookie,
// set when its owner opened their emailed link), or, from any other browser, once that
// browser's request is confirmed by a new link, even for an address confirmed before
// (anyone could type it). One voter per inbox per project, one vote per voter per idea.

/** The page that the emailed link opens; it confirms by posting to VOTE_CONFIRM_PATH. */
export const VOTE_VERIFY_PATH = "/feedback/verify";
export const VOTE_CONFIRM_PATH = "/feedback/verify/confirm";

/** The link emailed to a voter: it confirms their waiting votes and comments. */
export function voteLink(origin: string, token: string): string {
  return `${origin}${VOTE_VERIFY_PATH}?${new URLSearchParams({ [LINK_TOKEN_PARAM]: token })}`;
}

/**
 * Unconfirmed voters and their waiting votes are deleted after this (owner, 2026-12-18);
 * later when their email was held back (core release.ts HELD_EMAIL_DAYS).
 */
export const PENDING_VOTE_DAYS = 30;

/** A vote's rebuild waits this long unless VOTE_REBUILD_SECONDS says otherwise. */
export const DEFAULT_VOTE_REBUILD_SECONDS = 300;

/**
 * VOTE_REBUILD_SECONDS (pages config): whole seconds, 0 to 480; else null. Kept under the
 * 10 minutes after which a waiting rebuild is taken as lost (db public-board.ts), or each
 * vote after that would queue another.
 */
const MAX_VOTE_REBUILD_SECONDS = 480;
export function parseRebuildSeconds(raw: string | undefined): number | null {
  if (!raw || !/^\d{1,3}$/.test(raw)) return null;
  const n = Number(raw);
  return n <= MAX_VOTE_REBUILD_SECONDS ? n : null;
}

export const VOTE_ERRORS = {
  badRequest: "Your vote could not be read. Please reload the page and try again.",
  closed: "This idea isn't taking votes right now.",
  email: "Enter your email address.",
  forgotten: "This browser no longer remembers your email, so the vote can't be changed here.",
  human: "We could not check that you are human. Please try again.",
  tooMany: "Too many votes at once. Please wait a minute and try again.",
} as const;

/**
 * What the board's page sends to `POST /feedback/vote`. `vote` is the state wanted, never a
 * toggle, so a double click or a retry ends the same. The email and Turnstile token come
 * only from a browser this host doesn't remember, and only to vote.
 */
export const VoteBody = z.object({
  ideaId: z.uuid(),
  vote: z.boolean(),
  email: z
    .string()
    .trim()
    .max(EMAIL_MAX, VOTE_ERRORS.email)
    .pipe(z.email(VOTE_ERRORS.email))
    .optional(),
  turnstileToken: z.string().max(2048).optional(),
  /** The honeypot. Anything in it and nothing is stored. */
  website: z.string().max(1000).optional(),
});
export type VoteBody = z.infer<typeof VoteBody>;

export const VOTE_BODY_BYTES = 4 * 1024;

/**
 * `counted` and `removed`: done (others see it at the next rebuild). `check_email`: saved,
 * waiting for the link just sent; `sent_already`: saved, a link went out in the last 10
 * minutes. `need_email`: this browser isn't remembered, so ask for the email.
 */
export type VoteState = "counted" | "removed" | "check_email" | "sent_already" | "need_email";
export type VoteResponse = { ok: true; state: VoteState } | { ok: false; message: string };

/** The cookie that remembers a confirmed voter on one host. Host-only, HttpOnly, a year. */
export const VOTER_COOKIE = "pt_voter";

const encoder = new TextEncoder();
const cookieMessage = (voterId: string) => encoder.encode(`voter-cookie/${voterId}`);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** VOTER_KEY: HMAC-SHA256, a key of its own, so it can be rotated alone (forgets browsers). */
export function importVoterKey(base64: string): Promise<CryptoKey> {
  return importHmacKey(base64, "VOTER_KEY");
}

/** The cookie's value: the voter's id and its signature. */
export async function voterCookieValue(key: CryptoKey, voterId: string): Promise<string> {
  const sig = await crypto.subtle.sign("HMAC", key, cookieMessage(voterId));
  return `${voterId}.${toBase64Url(new Uint8Array(sig))}`;
}

/**
 * The voter a cookie names, when we signed it; null otherwise. The vote route still checks
 * that voter is confirmed and belongs to the host's project.
 */
export async function readVoterCookie(
  key: CryptoKey,
  value: string | undefined,
): Promise<string | null> {
  const [voterId, sigText, extra] = (value ?? "").split(".");
  if (!voterId || !sigText || extra !== undefined || !UUID.test(voterId)) return null;
  const sig = fromBase64Url(sigText);
  if (!sig) return null;
  return (await crypto.subtle.verify("HMAC", key, sig, cookieMessage(voterId))) ? voterId : null;
}
