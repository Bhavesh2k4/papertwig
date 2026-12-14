import { z } from "zod";

// AES-256-GCM with WebCrypto, for outbox payloads (DECISIONS.md, 2026-12-02). The
// additional data is the outbox row id, so a sealed payload cannot be moved to another
// row. Never log the key or the plaintext.

const Sealed = z.object({ v: z.literal(1), iv: z.base64(), ct: z.base64() });
export type Sealed = z.infer<typeof Sealed>;

const encoder = new TextEncoder();

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// `base64` is 32 random bytes, for example from `openssl rand -base64 32`. `name` is the
// variable it came from, for the error (WEBHOOK_ENCRYPTION_KEY uses the same scheme).
export async function importSealKey(base64: string, name = "OUTBOX_KEY"): Promise<CryptoKey> {
  let raw: Uint8Array<ArrayBuffer>;
  try {
    raw = fromBase64(base64);
  } catch {
    throw new Error(`${name} must be 32 bytes, base64`);
  }
  if (raw.byteLength !== 32) throw new Error(`${name} must be 32 bytes, base64`);
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function seal(key: CryptoKey, aad: string, data: unknown): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: encoder.encode(aad) },
    key,
    encoder.encode(JSON.stringify(data)),
  );
  return { v: 1, iv: toBase64(iv), ct: toBase64(new Uint8Array(ct)) };
}

// Throws if the payload was changed, sealed under another key or for another row.
export async function unseal(key: CryptoKey, aad: string, sealed: unknown): Promise<unknown> {
  const s = Sealed.parse(sealed);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: fromBase64(s.iv), additionalData: encoder.encode(aad) },
    key,
    fromBase64(s.ct),
  );
  return JSON.parse(new TextDecoder().decode(plain));
}
