import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import { assertLocalDatabaseUrl } from "./local.ts";

const migrationsFolder = fileURLToPath(new URL("../drizzle", import.meta.url).href);

// Applies pending migrations from packages/db/drizzle. Already applied ones are skipped
// (drizzle records them in drizzle.__drizzle_migrations). Callers check the target first.
async function applyMigrations(databaseUrl: string): Promise<void> {
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await migrate(drizzle(client), { migrationsFolder });
  } finally {
    await client.end();
  }
}

// `pnpm db:migrate`: local database only.
export async function runMigrations(databaseUrl: string): Promise<void> {
  assertLocalDatabaseUrl(databaseUrl);
  await applyMigrations(databaseUrl);
}

// `pnpm db:migrate:remote`: only after checkRemoteTarget (remote.ts) has passed.
export async function runRemoteMigrations(databaseUrl: string): Promise<void> {
  await applyMigrations(databaseUrl);
}
