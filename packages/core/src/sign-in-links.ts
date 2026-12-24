// When the sign-in page may ask for another link (Phase 10). The browser keeps what it sent;
// the server keeps its own count and never says when an address is over it, so the page
// works the wait out from its own sends. No Zod import, so the browser bundle stays small.

// At most this many sign-in emails to one address per window, whatever the client IP
// (security review, 2026-12-07). The window starts at the first request.
export const MAGIC_LINK_ADDRESS_LIMIT = { max: 3, windowMinutes: 15 } as const;

/** Seconds between two links from one browser. */
const RESEND_SECONDS = 30;
/** How long a browser remembers an address, to fill it in after a failed link. */
const REMEMBER_MS = 60 * 60_000;
const WINDOW_MS = MAGIC_LINK_ADDRESS_LIMIT.windowMinutes * 60_000;

export type SentLink = { email: string; at: number };

const isSentLink = (v: unknown): v is SentLink =>
  typeof v === "object" &&
  v !== null &&
  "email" in v &&
  typeof v.email === "string" &&
  "at" in v &&
  typeof v.at === "number";

/** The links a browser stored, oldest first, without old or broken entries. */
export function readSentLinks(raw: string | null, now: number): SentLink[] {
  if (!raw) return [];
  try {
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list.filter(isSentLink).filter((s) => s.at <= now && now - s.at < REMEMBER_MS);
  } catch {
    return [];
  }
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** When this address may get another link (a time in ms); at or before `now` means now. */
export function nextLinkAt(sent: readonly SentLink[], email: string): number {
  // The server's window: it opens at a link and holds every one in the 15 minutes after it.
  let opened = Number.NEGATIVE_INFINITY;
  let count = 0;
  let last = Number.NEGATIVE_INFINITY;
  for (const { at } of sent.filter((s) => same(s.email, email))) {
    if (at - opened >= WINDOW_MS) {
      opened = at;
      count = 0;
    }
    count += 1;
    last = at;
  }
  if (count === 0) return 0;
  const pause = last + RESEND_SECONDS * 1000;
  return count >= MAGIC_LINK_ADDRESS_LIMIT.max ? Math.max(pause, opened + WINDOW_MS) : pause;
}

/** The wait in words: "Resend in 0:29", or "Try again in 12 min" from a minute up. */
export function linkWaitText(seconds: number): string {
  if (seconds >= 60) return `Try again in ${Math.ceil(seconds / 60)} min`;
  return `Resend in 0:${String(seconds).padStart(2, "0")}`;
}
