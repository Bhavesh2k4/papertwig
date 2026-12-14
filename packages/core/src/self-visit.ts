import { fromBase64Url, importHmacKey, toBase64Url } from "./file-link.ts";

// The owner's own visits are not counted in form analytics (Phase 5 slice 7). The app's
// session never reaches the pages hosts, so the dashboard's "open the live page" links go
// through a short-lived link the app Worker signs for the signed-in member's workspace; the
// pages Worker checks it and sets a cookie on that host saying "a member of this workspace".
// Events from a browser with a valid cookie for the form's workspace are dropped.
//
// HMAC-SHA256 with SELF_VISIT_KEY, a key of its own (not FILE_LINK_KEY), so either can be
// rotated alone. The link signs the workspace and its expiry; the cookie signs the
// workspace only and holds just the signature, since the page knows the form's workspace.
// A forged or copied cookie can only stop that browser's own visits being counted.

/** How long a link works: long enough to click, short enough that a shared one dies. */
export const SELF_LINK_SECONDS = 5 * 60;

/** The pages host's cookie. Host-only, HttpOnly, a year (core form-access cookieHeader). */
export const SELF_COOKIE = "pt_self";

const encoder = new TextEncoder();
const linkMessage = (workspaceId: string, expires: number) =>
  encoder.encode(`self-link/${workspaceId}/${expires}`);
const cookieMessage = (workspaceId: string) => encoder.encode(`self-cookie/${workspaceId}`);

export function importSelfVisitKey(base64: string): Promise<CryptoKey> {
  return importHmacKey(base64, "SELF_VISIT_KEY");
}

export type SelfLinkQuery = { expires: number; sig: string };

/** The query that marks a browser as this workspace's until `now` plus SELF_LINK_SECONDS. */
export async function signSelfLink(
  key: CryptoKey,
  workspaceId: string,
  now: Date,
): Promise<SelfLinkQuery> {
  const expires = Math.floor(now.getTime() / 1000) + SELF_LINK_SECONDS;
  const sig = await crypto.subtle.sign("HMAC", key, linkMessage(workspaceId, expires));
  return { expires, sig: toBase64Url(new Uint8Array(sig)) };
}

/** True when the link was signed for this workspace with our key and has not expired. */
export async function checkSelfLink(
  key: CryptoKey,
  workspaceId: string,
  query: { expires: string | null; sig: string | null },
  now: Date,
): Promise<boolean> {
  if (!query.expires || !/^\d{1,12}$/.test(query.expires) || !query.sig) return false;
  const expires = Number(query.expires);
  if (expires < now.getTime() / 1000) return false;
  const sig = fromBase64Url(query.sig);
  if (!sig) return false;
  return crypto.subtle.verify("HMAC", key, sig, linkMessage(workspaceId, expires));
}

/** The cookie's value for this workspace. */
export async function selfCookieValue(key: CryptoKey, workspaceId: string): Promise<string> {
  const sig = await crypto.subtle.sign("HMAC", key, cookieMessage(workspaceId));
  return toBase64Url(new Uint8Array(sig));
}

/** True when the cookie's value was made for this workspace with our key. */
export async function isSelfCookie(
  key: CryptoKey,
  workspaceId: string,
  value: string | undefined,
): Promise<boolean> {
  const sig = value ? fromBase64Url(value) : null;
  if (!sig) return false;
  return crypto.subtle.verify("HMAC", key, sig, cookieMessage(workspaceId));
}
