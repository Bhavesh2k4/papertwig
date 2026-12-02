import { env, waitUntil } from "cloudflare:workers";
import { timingSafeEqual } from "node:crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import type { Db } from "./pings.ts";

// One pg client per request, as Cloudflare's Hyperdrive guide shows.
// Spike only: in apps/ this belongs in packages/platform.
export async function withDb<T>(fn: (db: Db) => Promise<T>): Promise<T> {
  const client = new Client({ connectionString: env.HYPERDRIVE.connectionString });
  await client.connect();
  try {
    return await fn(drizzle(client));
  } finally {
    waitUntil(client.end());
  }
}

export async function spikeTokenMatches(given: string | null): Promise<boolean> {
  const expected = env.SPIKE_TOKEN;
  if (!given || !expected) return false;
  const a = new TextEncoder().encode(given);
  const b = new TextEncoder().encode(expected);
  return a.byteLength === b.byteLength && timingSafeEqual(a, b);
}
