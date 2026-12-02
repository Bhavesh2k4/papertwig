// Usage: node --env-file=<env file> db/outbox-effect.ts add [--stale] | status <id>
// Spike helper for the forced-failure test: adds a spike.effect job (sealed with
// OUTBOX_KEY) for the sweeper to pick up, or prints a job's state. --stale backdates it
// 10 minutes so the next sweep finds it.
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { importOutboxKey } from "../lib/outbox-crypto.ts";
import { insertOutbox } from "./outbox.ts";
import { outbox, spikeEffect } from "./schema.ts";

const [cmd, arg] = process.argv.slice(2);
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const client = new Client({ connectionString: url });
await client.connect();
const db = drizzle(client);
try {
  if (cmd === "add") {
    const key = await importOutboxKey(process.env.OUTBOX_KEY ?? "");
    const { id } = await insertOutbox("spike-workspace", db, key, "spike.effect", { at: Date.now() });
    if (arg === "--stale") await db.update(outbox).set({ createdAt: sql`now() - interval '10 minutes'` }).where(eq(outbox.id, id));
    console.log(id);
  } else if (cmd === "status" && arg) {
    const [row] = await db.select().from(outbox).where(eq(outbox.id, arg));
    const effects = await db.select().from(spikeEffect).where(eq(spikeEffect.outboxId, arg));
    console.log(JSON.stringify({ attempts: row?.attempts, lastErrorCode: row?.lastErrorCode, processed: Boolean(row?.processedAt), payloadCleared: row?.payload === null, effects: effects.length }));
  } else {
    throw new Error("usage: add [--stale] | status <id>");
  }
} finally {
  await client.end();
}
