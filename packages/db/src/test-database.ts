import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { loadScriptsEnv } from "../scripts/env.ts";
import { setConnectionWorkspaces } from "./mcp.ts";
import { runMigrations } from "./migrate.ts";
import type { Db } from "./outbox.ts";
import { member, organization, user } from "./schema/auth.ts";
import { subscription } from "./schema/billing.ts";
import { oauthClient, oauthConsent } from "./schema/oauth.ts";
import type { WorkspaceId } from "./tenant.ts";
import { connectionWorkspace, ensureWorkspace } from "./workspace.ts";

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

export type McpTestOwner = {
  db: Db;
  userId: string;
  clientId: string;
  wsA: WorkspaceId;
  wsB: WorkspaceId;
  /** Owned, but not ticked for the app. */
  wsC: string;
  end: () => Promise<void>;
};

/**
 * For the MCP Worker's database tests (Phase 8b): a throwaway database with one person on
 * Starter who owns workspaces A, B and C and has connected one AI app, A and B ticked.
 */
export async function mcpTestDatabase(): Promise<McpTestOwner> {
  const made = await createTestDatabase();
  const { db, close } = await connectTestDatabase(made.url);
  const userId = uuidv7();
  const clientId = `https://claude.ai/${uuidv7()}`;
  await db
    .insert(user)
    .values({ id: userId, name: "Owner", email: `${userId}@example.test`, emailVerified: true });
  await db.insert(subscription).values({
    userId,
    provider: "dodo",
    providerCustomerId: `cus_${userId}`,
    providerSubscriptionId: `sub_${userId}`,
    planKey: "starter",
    status: "active",
  });
  const wsA = (await ensureWorkspace(db, userId)).id;
  const now = new Date();
  const [b, c] = [uuidv7(), uuidv7()];
  for (const [id, name] of [
    [b, "Second"],
    [c, "Third"],
  ] as const) {
    await db.insert(organization).values({ id, name, slug: id, createdAt: now });
    await db
      .insert(member)
      .values({ id: uuidv7(), organizationId: id, userId, role: "owner", createdAt: now });
  }
  await db
    .insert(oauthClient)
    .values({ id: uuidv7(), clientId, name: "Claude", redirectUris: ["https://claude.ai/cb"] });
  await db.insert(oauthConsent).values({
    id: uuidv7(),
    clientId,
    userId,
    scopes: ["read"],
    createdAt: now,
    updatedAt: now,
  });
  const ticked = await setConnectionWorkspaces(db, userId, clientId, [wsA, b]);
  if (!ticked.ok) throw new Error(ticked.error);
  // B's id as a WorkspaceId, read back the way the MCP Worker reads it (no cast).
  const wsB = (await connectionWorkspace(db, userId, clientId, b))?.id;
  if (!wsB) throw new Error("workspace B not reachable");
  return {
    db,
    userId,
    clientId,
    wsA,
    wsB,
    wsC: c,
    end: async () => {
      await close();
      await made.drop();
    },
  };
}
