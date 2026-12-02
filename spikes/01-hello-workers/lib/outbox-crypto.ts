import { Buffer } from "node:buffer";
import { z } from "zod";

// AES-256-GCM with WebCrypto. The additional data is the outbox row id, so a sealed
// payload cannot be moved to another row. Never log the key or the plaintext.

const Sealed = z.object({ v: z.literal(1), iv: z.base64(), ct: z.base64() });
export type Sealed = z.infer<typeof Sealed>;

export async function importOutboxKey(base64: string): Promise<CryptoKey> {
  const raw = Buffer.from(base64, "base64");
  if (raw.byteLength !== 32) throw new Error("OUTBOX_KEY must be 32 bytes, base64");
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

export async function sealPayload(key: CryptoKey, aad: string, data: unknown): Promise<Sealed> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plain = new TextEncoder().encode(JSON.stringify(data));
  const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv, additionalData: new TextEncoder().encode(aad) }, key, plain);
  return { v: 1, iv: Buffer.from(iv).toString("base64"), ct: Buffer.from(ct).toString("base64") };
}

export async function openPayload(key: CryptoKey, aad: string, sealed: unknown): Promise<unknown> {
  const s = Sealed.parse(sealed);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: Buffer.from(s.iv, "base64"), additionalData: new TextEncoder().encode(aad) },
    key,
    Buffer.from(s.ct, "base64"),
  );
  return JSON.parse(new TextDecoder().decode(plain));
}
