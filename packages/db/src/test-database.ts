import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { loadScriptsEnv } from "../scripts/env.ts";
import { runMigrations } from "./migrate.ts";
import type { Db } from "./outbox.ts";

// For *.db.test.ts only: a throwaway, migrated database on the local Docker server
// (pnpm db:up), so development data is never touched. Needs secrets/.env.

async function run(url: string, statement: string): Promise<void> {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await client.query(statement);
  } finally {
    await client.end();
  }
}

export async function createTestDatabase(): Promise<{ url: string; drop: () => Promise<void> }> {
  const baseUrl = loadScriptsEnv().DATABASE_URL;
  const name = `papertwig_test_${uuidv7().replaceAll("-", "")}`;
  const u = new URL(baseUrl);
  u.pathname = `/${name}`;
  const url = u.toString();
  await run(baseUrl, `create database "${name}"`);
  await runMigrations(url);
  return { url, drop: () => run(baseUrl, `drop database if exists "${name}" with (force)`) };
}

/** A connection to a test database, for database tests in apps without their own pg. */
export async function connectTestDatabase(
  url: string,
): Promise<{ db: Db; close: () => Promise<void> }> {
  const client = new Client({ connectionString: url });
  await client.connect();
  return { db: drizzle(client), close: () => client.end() };
}
