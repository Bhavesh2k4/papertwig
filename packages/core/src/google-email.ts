import { z } from "zod";
import { toBase64Url } from "./file-link.ts";
import { GOOGLE_NONCE } from "./google-rules.ts";
import { seal, unseal } from "./seal.ts";

// "Continue with Google" for a visitor (owner, 2026-12-26): Google says which email is theirs, so
// we send none. Google only returns to addresses we registered, never to a customer's domain, so a
// small window goes: this page's host (GOOGLE_WINDOW_PATH) → the app (GOOGLE_START_PATH) → Google
// → the app (GOOGLE_CALLBACK_PATH), which hands the page that opened it a ticket. The page posts
// the ticket to its own host, which opens it. Both notes are sealed with OUTBOX_KEY, which the two
// Workers already share, under names of their own, so neither can pass for the other or for a job.
// Nothing here touches a Papertwig account or its cookies.

/** Choosing an account may take a while; handing the ticket over does not. */
export const GOOGLE_ASK_MS = 10 * 60 * 1000;
export const GOOGLE_TICKET_MS = 2 * 60 * 1000;

/** Made by the page for one press of the button; the ticket works only with it. */
export const GoogleNonce = z.string().regex(GOOGLE_NONCE);
const Origin = z.url({ protocol: /^https?$/ }).max(300);

const GoogleAsk = z.object({ origin: Origin, nonce: GoogleNonce, until: z.number() });
const GoogleTicket = GoogleAsk.extend({ email: z.email().max(320) });
export type GoogleAsk = z.infer<typeof GoogleAsk>;
export type GoogleTicket = z.infer<typeof GoogleTicket>;

/** What a page posts to its own host after the window closes. */
export const GoogleProof = z.object({ ticket: z.string().max(4096), nonce: GoogleNonce });
export type GoogleProof = z.infer<typeof GoogleProof>;
export const FormGoogleBody = GoogleProof.extend({
  /** The version the page showed. */
  versionId: z.uuid(),
  questionId: z.string().max(64),
});

/** A sealed note as text for a URL, a cookie or a message. */
export async function sealNote(key: CryptoKey, name: string, data: unknown): Promise<string> {
  return toBase64Url(new TextEncoder().encode(JSON.stringify(await seal(key, name, data))));
}

/** The JSON inside base64url text (a note, or an ID token's claims). Throws when it is neither. */
export function jsonOfBase64Url(text: string): unknown {
  const binary = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0))));
}

/** A note sealed under this name and not past its `until`; null for anything else. */
export async function openNote<T extends { until: number }>(
  key: CryptoKey,
  name: string,
  shape: z.ZodType<T>,
  text: string | null | undefined,
  now: Date,
): Promise<T | null> {
  if (!text) return null;
  try {
    const note = await unseal(key, name, jsonOfBase64Url(text));
    const parsed = shape.safeParse(note);
    return parsed.success && parsed.data.until > now.getTime() ? parsed.data : null;
  } catch {
    return null;
  }
}

const ASK = "google/ask";
const TICKET = "google/ticket";

/** The pages Worker's note that this host asks: the app sends a ticket nowhere else. */
export const sealGoogleAsk = (key: CryptoKey, ask: Omit<GoogleAsk, "until">, now: Date) =>
  sealNote(key, ASK, { ...ask, until: now.getTime() + GOOGLE_ASK_MS });
export const openGoogleAsk = (key: CryptoKey, text: string | null, now: Date) =>
  openNote(key, ASK, GoogleAsk, text, now);

/** The app's note that Google confirmed `email` for that press of the button on that host. */
export const sealGoogleTicket = (key: CryptoKey, ticket: Omit<GoogleTicket, "until">, now: Date) =>
  sealNote(key, TICKET, { ...ticket, until: now.getTime() + GOOGLE_TICKET_MS });

/** The email a ticket proves, when it was made for this host and this press; else null. */
export async function googleEmail(
  key: CryptoKey,
  proof: GoogleProof,
  origin: string,
  now: Date,
): Promise<string | null> {
  const ticket = await openNote(key, TICKET, GoogleTicket, proof.ticket, now);
  if (!ticket || ticket.origin !== origin || ticket.nonce !== proof.nonce) return null;
  return ticket.email.toLowerCase();
}

/**
 * Whether Google can vouch that this account holds the inbox. Only for Gmail and for Workspace
 * domains (`hd`): any other address was confirmed once, when the account was made, and may have
 * changed hands since (developers.google.com/identity/openid-connect, `email_verified`).
 */
export function isGoogleEmail(claims: {
  email: string;
  email_verified: boolean;
  hd?: string | undefined;
}): boolean {
  if (!claims.email_verified) return false;
  return claims.email.toLowerCase().endsWith("@gmail.com") || Boolean(claims.hd);
}
