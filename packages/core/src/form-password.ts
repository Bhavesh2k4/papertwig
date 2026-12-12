// A form's password (builder refresh, paid plans; DECISIONS 2026-12-12). The owner sets it
// in the builder; visitors type it on the form's page to see the form. Hashed with PBKDF2
// through WebCrypto, which Workers support (at most 100,000 iterations there). The unlock
// cookie is an HMAC of the form id keyed by the stored hash, so changing or removing the
// password ends every unlock. Server side: it builds Zod schemas.

import { z } from "zod";
import { FORM_LIMITS } from "./form-rules.ts";

export const PASSWORD_MIN = FORM_LIMITS.passwordMinChars;
export const PASSWORD_MAX = FORM_LIMITS.passwordMaxChars;
const ITERATIONS = 100_000;

export const FormPassword = z
  .string()
  .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters.`)
  .max(PASSWORD_MAX, `Use ${PASSWORD_MAX} characters or fewer.`);

export const SetFormPasswordInput = z.object({
  id: z.uuid(),
  /** Null removes the password. */
  password: FormPassword.nullable(),
});

export const PASSWORD_ERRORS = {
  wrong: "That password is not right.",
  plan: "A password needs the Starter plan or above.",
} as const;

const enc = new TextEncoder();

const b64 = (bytes: ArrayBuffer | Uint8Array) =>
  btoa(String.fromCharCode(...new Uint8Array(bytes)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");

function unb64(text: string): Uint8Array<ArrayBuffer> | null {
  try {
    const bin = atob(text.replaceAll("-", "+").replaceAll("_", "/"));
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

async function derive(password: string, salt: Uint8Array<ArrayBuffer>, iterations: number) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, [
    "deriveBits",
  ]);
  return crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt, iterations }, key, 256);
}

/** `pbkdf2$<iterations>$<salt>$<hash>`, base64url. */
export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const hash = await derive(password, salt, ITERATIONS);
  return `pbkdf2$${ITERATIONS}$${b64(salt)}$${b64(hash)}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, rounds, saltText, hashText] = stored.split("$");
  const iterations = Number(rounds);
  const salt = unb64(saltText ?? "");
  const expected = unb64(hashText ?? "");
  if (scheme !== "pbkdf2" || !Number.isSafeInteger(iterations) || !salt || !expected) return false;
  if (iterations < 1 || iterations > ITERATIONS) return false;
  const actual = new Uint8Array(await derive(password, salt, iterations));
  return equal(actual, expected);
}

/** The unlock cookie's value for this form and password hash. */
export async function unlockToken(storedHash: string, formId: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(storedHash),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return b64(await crypto.subtle.sign("HMAC", key, enc.encode(`unlock:${formId}`)));
}

export async function checkUnlock(
  storedHash: string,
  formId: string,
  cookie: string | undefined,
): Promise<boolean> {
  if (!cookie) return false;
  const given = unb64(cookie);
  const want = unb64(await unlockToken(storedHash, formId));
  return given !== null && want !== null && equal(given, want);
}

/** Compares every byte, so the time taken does not say how much matched. */
function equal(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= (a[i] ?? 0) ^ (b[i] ?? 0);
  return diff === 0;
}
