// Waitlist referrals (Phase 4 slice 3; ARCHITECTURE.md, Waitlist referrals): each entry's
// ref code, how a `?ref=` link names its referrer, and when an invitee's confirmed email
// counts as a referral. No Zod or list import: the pages Worker's submit path uses it, and
// the disposable-domain check (disposable-email.ts) is passed in by its caller.

/** Crockford's base32 alphabet, lower case: no i, l, o or u, so codes read aloud well. */
const ALPHABET = "0123456789abcdefghjkmnpqrstvwxyz";
/** Ten characters of 32: 50 bits, so codes are not guessed by walking through them. */
export const REF_CODE_LENGTH = 10;
export const REF_CODE_PATTERN = /^[0-9a-hjkmnp-tv-z]{10}$/;
/** What the submit body accepts for `ref` before it is read; longer is a bad request. */
export const REF_INPUT_MAX = 32;

/** A new ref code. 32 divides 256, so every character is equally likely. */
export function newRefCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(REF_CODE_LENGTH));
  return Array.from(bytes, (b) => ALPHABET[b % 32]).join("");
}

/**
 * The ref code a link carries, in the stored form (trimmed, lower case), or null when it
 * cannot be one. A bad code is ignored, never refused: a broken link still joins.
 */
export function readRefCode(input: string | undefined): string | null {
  const code = input?.trim().toLowerCase();
  return code && REF_CODE_PATTERN.test(code) ? code : null;
}

/** Providers where dots in the local part are ignored: a.da@ and ada@ are one inbox. */
const DOTLESS = new Map([
  ["gmail.com", "gmail.com"],
  ["googlemail.com", "gmail.com"],
]);

/**
 * One person's inbox, for referral counting only: a normalised email (core normaliseEmail)
 * without its `+tag`, and without dots for Gmail. Entries stay one per typed email; this
 * only stops one inbox counting as several invitees, or as someone other than its referrer.
 */
export function canonicalEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at < 1) return email;
  let local = email.slice(0, at);
  let domain = email.slice(at + 1);
  const plus = local.indexOf("+");
  if (plus > 0) local = local.slice(0, plus);
  const dotless = DOTLESS.get(domain);
  if (dotless) {
    domain = dotless;
    local = local.replaceAll(".", "") || local;
  }
  return `${local}@${domain}`;
}

export type ReferralOutcome = "counts" | "self" | "disposable";

/**
 * Whether an invitee who has just confirmed counts for their referrer. Self-referral (the
 * same inbox, plus-address and Gmail-dot variants included) and disposable domains do not.
 * One inbox counting once per waitlist is the database's rule (a unique index).
 */
export function referralOutcome(input: {
  inviteeEmail: string;
  inviteeCanonical: string;
  referrerCanonical: string;
  isDisposable: (email: string) => boolean;
}): ReferralOutcome {
  if (input.inviteeCanonical === input.referrerCanonical) return "self";
  if (input.isDisposable(input.inviteeEmail)) return "disposable";
  return "counts";
}
