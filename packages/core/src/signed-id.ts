import { fromBase64Url, toBase64Url } from "./file-link.ts";

// Ids in the links our emails carry, signed so that only we can make one: VOTER_KEY's HMAC of
// the id under a purpose of its own, so a link made for one thing opens nothing else.

const encoder = new TextEncoder();
const message = (purpose: string, id: string) => encoder.encode(`${purpose}/${id}`);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export async function signId(key: CryptoKey, purpose: string, id: string): Promise<string> {
  const sig = await crypto.subtle.sign("HMAC", key, message(purpose, id));
  return toBase64Url(new Uint8Array(sig));
}

/** The id, when it and its signature came from us for this purpose; null otherwise. */
export async function readSignedId(
  key: CryptoKey,
  purpose: string,
  id: unknown,
  token: unknown,
): Promise<string | null> {
  if (typeof id !== "string" || typeof token !== "string" || !UUID.test(id)) return null;
  const sig = fromBase64Url(token);
  if (!sig) return null;
  return (await crypto.subtle.verify("HMAC", key, sig, message(purpose, id))) ? id : null;
}
