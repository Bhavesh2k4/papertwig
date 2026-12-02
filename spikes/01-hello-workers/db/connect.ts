import { env, waitUntil } from "cloudflare:workers";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import type { Db } from "./pings.ts";

// One pg client per request, as Cloudflare's Hyperdrive guide shows. Used by both spike
// Workers (01-hello-workers and 02-jobs), so it reads only the HYPERDRIVE binding.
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
