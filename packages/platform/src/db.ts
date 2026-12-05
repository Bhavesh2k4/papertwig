import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Client } from "pg";

// The parts of the Hyperdrive binding and the Worker context this file needs, so the
// package typechecks without the Workers runtime types.
export type HyperdriveBinding = { connectionString: string };
export type WaitUntil = (promise: Promise<unknown>) => void;

// One pg client per request, as Cloudflare's Hyperdrive guide shows. Hyperdrive pools in
// transaction mode, so nothing here relies on session settings. The client is closed after
// the response through waitUntil, so closing never delays it.
export async function withDb<T>(
  hyperdrive: HyperdriveBinding,
  waitUntil: WaitUntil,
  fn: (db: NodePgDatabase) => Promise<T>,
): Promise<T> {
  const client = new Client({ connectionString: hyperdrive.connectionString });
  await client.connect();
  try {
    return await fn(drizzle(client));
  } finally {
    waitUntil(client.end());
  }
}
