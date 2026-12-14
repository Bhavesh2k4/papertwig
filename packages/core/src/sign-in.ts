import { z } from "zod";

// The email a person types on the sign-in page. Lower-cased so the same inbox always maps
// to the same user; 254 is the longest address SMTP allows.
export const SignInInput = z.object({
  email: z
    .string()
    .trim()
    .toLowerCase()
    .max(254, "Use 254 characters or fewer.")
    .pipe(z.email("Enter a valid email address.")),
});

/**
 * Who may create an account: production's SIGNUP_EMAILS, a comma-separated list, until
 * terms and abuse handling arrive (Phase 7; DECISIONS 2026-12-13). Unset or blank means
 * anyone (preview, local). Lower-cased, as SignInInput stores addresses.
 */
export function parseSignupEmails(raw: string | undefined): ReadonlySet<string> | null {
  if (raw === undefined || raw.trim() === "") return null;
  return new Set(
    raw
      .split(",")
      .map((e) => e.trim().toLowerCase())
      .filter((e) => e !== ""),
  );
}

export function maySignUp(allowed: ReadonlySet<string> | null, email: string): boolean {
  return allowed === null || allowed.has(email.trim().toLowerCase());
}

// How long a sign-in link works. Better Auth's expiry, the "Check your inbox" text and
// the sign-in email all read it.
export const MAGIC_LINK_MINUTES = 10;

// Error codes the sign-in page shows. Better Auth adds its own codes when a link or a
// Google sign-in fails (INVALID_TOKEN, access_denied and so on); `via` says which.
export const SIGN_IN_ERRORS = {
  email: "Enter a valid email address.",
  rate: "Too many attempts. Wait a minute and try again.",
  send: "We could not send the link. Try again.",
  google: "Google sign-in did not work. Try again or use an email link.",
  link: "That link is invalid, already used or expired. Ask for a new one.",
} as const;

export type SignInError = keyof typeof SIGN_IN_ERRORS;

export function signInErrorMessage(
  code: string | undefined,
  via?: string | undefined,
): string | undefined {
  if (!code) return undefined;
  if (Object.hasOwn(SIGN_IN_ERRORS, code)) return SIGN_IN_ERRORS[code as SignInError];
  return via === "google" ? SIGN_IN_ERRORS.google : SIGN_IN_ERRORS.link;
}
