import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import type { APIRequestContext } from "@playwright/test";
import { Client } from "pg";

// Sign-in helpers for the e2e tests. They run against the local build (:4301), which
// writes magic links to the outbox; nothing sends email here. A test reads its link from
// the local database and opens it with the outbox key from secrets/.env.

export const app = "http://localhost:4301";
export const STATE_FILE = "e2e/.auth/user.json";

export function localEnv(): Record<string, string> {
  return parseEnv(readFileSync(new URL("../secrets/.env", import.meta.url), "utf8"));
}

export function uniqueEmail(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}@example.test`;
}

// A different client IP per test, so Better Auth's per-IP limit (5 links a minute) does
// not trip across tests. Only works locally: Cloudflare replaces this header.
export function uniqueIp(): string {
  const n = crypto.getRandomValues(new Uint8Array(2));
  return `198.18.${n[0]}.${n[1]}`;
}

const b64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function unseal(key: CryptoKey, id: string, payload: { iv: string; ct: string }) {
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: b64(payload.iv), additionalData: new TextEncoder().encode(id) },
    key,
    b64(payload.ct),
  );
  return JSON.parse(new TextDecoder().decode(plain)) as { email: string; url: string };
}

// The newest magic link sent to `email`. Retries for a few seconds while the row lands.
export function magicLinkFor(email: string): Promise<string> {
  return sealedLinkFor("auth.magic_link", email);
}

// The newest link in an outbox email of this topic to `email` (magic links, waitlist
// confirmations). Retries for a few seconds while the row lands.
export async function sealedLinkFor(topic: string, email: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    b64(localEnv().OUTBOX_KEY ?? ""),
    "AES-GCM",
    false,
    ["decrypt"],
  );
  const client = new Client({ connectionString: localEnv().DATABASE_URL });
  await client.connect();
  try {
    for (let attempt = 0; attempt < 20; attempt++) {
      const { rows } = await client.query<{ id: string; payload: { iv: string; ct: string } }>(
        `select id, payload from outbox where topic = $1 and payload is not null
         and created_at > now() - interval '5 minutes' order by created_at desc limit 50`,
        [topic],
      );
      for (const row of rows) {
        const data = await unseal(key, row.id, row.payload);
        if (data.email === email) return data.url;
      }
      await new Promise((r) => setTimeout(r, 250));
    }
  } finally {
    await client.end();
  }
  throw new Error(`No ${topic} link found for this address`);
}

// Asks for a link the way the sign-in form does (a same-origin form post).
export async function requestLink(request: APIRequestContext, email: string, ip: string) {
  return request.post(`${app}/sign-in/email`, {
    form: { email },
    headers: { origin: app, "cf-connecting-ip": ip },
    maxRedirects: 0,
  });
}
