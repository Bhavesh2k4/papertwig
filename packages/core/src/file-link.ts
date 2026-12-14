// Short-lived links to uploaded files (Phase 3 slice 6; ARCHITECTURE.md, Upload). The app
// Worker, after checking the signed-in owner, signs a link; the pages Worker checks it and
// serves the file. The app's session never reaches the pages domain, so this signature is
// the only thing that opens a private file. HMAC-SHA256 with FILE_LINK_KEY over the upload
// id and the expiry time; WebCrypto's verify compares in constant time.

/** How long a link works. Long enough to click, short enough that a leaked one dies. */
export const FILE_LINK_SECONDS = 5 * 60;

const encoder = new TextEncoder();

// `base64` is 32 random bytes, for example from `openssl rand -base64 32`.
export function importFileLinkKey(base64: string): Promise<CryptoKey> {
  return importHmacKey(base64, "FILE_LINK_KEY");
}

/** An HMAC-SHA256 key from 32 random bytes in base64; `name` is the variable, for errors. */
export async function importHmacKey(base64: string, name: string): Promise<CryptoKey> {
  let raw: Uint8Array<ArrayBuffer>;
  try {
    const binary = atob(base64);
    raw = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) raw[i] = binary.charCodeAt(i);
  } catch {
    throw new Error(`${name} must be 32 bytes, base64`);
  }
  if (raw.byteLength !== 32) throw new Error(`${name} must be 32 bytes, base64`);
  return crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
}

const message = (uploadId: string, expires: number) =>
  encoder.encode(`file/${uploadId}/${expires}`);

export function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** A 32-byte HMAC-SHA256 signature in base64url (43 characters), or null. */
export function fromBase64Url(value: string): Uint8Array<ArrayBuffer> | null {
  if (!/^[A-Za-z0-9_-]{43}$/.test(value)) return null;
  const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export type FileLinkQuery = { expires: number; sig: string };

/** The query that opens `uploadId` until `now` plus FILE_LINK_SECONDS. */
export async function signFileLink(
  key: CryptoKey,
  uploadId: string,
  now: Date,
): Promise<FileLinkQuery> {
  const expires = Math.floor(now.getTime() / 1000) + FILE_LINK_SECONDS;
  const sig = await crypto.subtle.sign("HMAC", key, message(uploadId, expires));
  return { expires, sig: toBase64Url(new Uint8Array(sig)) };
}

/** True when the link was signed for this upload with our key and has not expired. */
export async function checkFileLink(
  key: CryptoKey,
  uploadId: string,
  query: { expires: string | null; sig: string | null },
  now: Date,
): Promise<boolean> {
  if (!query.expires || !/^\d{1,12}$/.test(query.expires) || !query.sig) return false;
  const expires = Number(query.expires);
  if (expires < now.getTime() / 1000) return false;
  const sig = fromBase64Url(query.sig);
  if (!sig) return false;
  return crypto.subtle.verify("HMAC", key, sig, message(uploadId, expires));
}
