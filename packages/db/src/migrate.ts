import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import { assertLocalDatabaseUrl } from "./local.ts";

const migrationsFolder = fileURLToPath(new URL("../drizzle", import.meta.url));

// Applies pending migrations from packages/db/drizzle. Already applied ones are skipped
// (drizzle records them in drizzle.__drizzle_migrations).
export async function runMigrations(databaseUrl: string): Promise<void> {
  assertLocalDatabaseUrl(databaseUrl);
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await migrate(drizzle(client), { migrationsFolder });
  } finally {
    await client.end();
  }
}
