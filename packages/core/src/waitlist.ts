// Waitlist rules (Phase 4 slice 2): which question holds a waitlist's email, how emails
// are compared, and the one-time links that confirm them. No Zod import: the pages
// Worker's submit path and the dashboard both use it. Tokens use Web Crypto, which
// Workers, browsers and Node all have.

import type { FormDefinition, FormProblem } from "./form.ts";
import type { Question } from "./form-questions.ts";
import { linesOf, reach } from "./form-reach.ts";

export const WAITLIST_ERRORS = {
  noEmail:
    "A waitlist needs a required email question that is always shown. Add one, make it " +
    "required, or remove its show-if rule.",
  skipped: "A rule can skip this waitlist's email question. Change the rule or move the question.",
} as const;

/** A confirmation link works this long after it is sent. */
export const VERIFY_LINK_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** Joining again with the same email sends a new link at most this often. */
export const VERIFY_RESEND_AFTER_MS = 10 * 60 * 1000;
/** The pages path that confirms an email; also a reserved form slug. */
export const VERIFY_PATH = "/verify";

/**
 * The question that holds the waitlist's email: the first required email question with no
 * show-if rule. Undefined when there is none.
 */
export function waitlistEmailQuestion(def: FormDefinition): Question | undefined {
  return def.questions.find((q) => q.type === "email" && q.required && q.showIf === undefined);
}

/** Whether some answers go past the question, to a later one or an ending. */
function skippable(def: FormDefinition, id: string): boolean {
  const index = new Map(def.questions.map((q, i) => [q.id, i]));
  const at = index.get(id) ?? 0;
  return linesOf(def, reach(def)).some(
    (l) =>
      l.used && (index.get(l.from) ?? 0) < at && (index.get(l.to) ?? Number.POSITIVE_INFINITY) > at, // an ending is past everything
  );
}

/**
 * What stops a waitlist from being published: it needs an email question every visitor
 * answers, so each response has an address to confirm.
 */
export function waitlistProblems(def: FormDefinition): FormProblem[] {
  const q = waitlistEmailQuestion(def);
  if (!q) return [{ path: [], message: WAITLIST_ERRORS.noEmail }];
  if (skippable(def, q.id)) {
    const i = def.questions.indexOf(q);
    return [{ path: ["questions", i], message: WAITLIST_ERRORS.skipped }];
  }
  return [];
}

/**
 * The form a waitlist compares emails in: trimmed and lower-cased, so "Ada@Example.com"
 * joins once. Plus-addresses and dots stay as typed (referral rules handle them, slice 3).
 */
export function normaliseEmail(email: string): string {
  return email.trim().toLowerCase();
}

const base64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");

/** A new confirmation token: 32 random bytes, base64url (43 characters). */
export function newVerifyToken(): string {
  return base64url(crypto.getRandomValues(new Uint8Array(32)));
}

/** Tokens look like newVerifyToken's; anything else is refused before a lookup. */
export const VERIFY_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** What is stored for a token: its SHA-256, hex. The token itself is never stored. */
export async function hashVerifyToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
