import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { issueConfirmation, useConfirmation } from "./mcp-confirm.ts";
import type { Db } from "./outbox.ts";
import { user } from "./schema/auth.ts";
import { mcpConfirmation, oauthClient } from "./schema/oauth.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { ensureWorkspace } from "./workspace.ts";

// Phase 8b slice 5: a publish tool's confirmation code works once, for its person, AI app,
// workspace, tool and arguments, until it expires; only its hash is stored.

let drop: () => Promise<void>;
let client: Client;
let db: Db;
const NOW = new Date("2026-12-23T12:00:00Z");
const LATER = new Date(NOW.getTime() + 10 * 60_000);

beforeAll(async () => {
  const made = await createTestDatabase();
  drop = made.drop;
  client = new Client({ connectionString: made.url });
  await client.connect();
  db = drizzle(client);
});

afterAll(async () => {
  await client.end();
  await drop();
});

async function person(): Promise<{ userId: string; ws: WorkspaceId }> {
  const userId = uuidv7();
  await db
    .insert(user)
    .values({ id: userId, name: "N", email: `${userId}@example.test`, emailVerified: true });
  return { userId, ws: (await ensureWorkspace(db, userId)).id };
}

async function app(): Promise<string> {
  const clientId = `https://claude.ai/${uuidv7()}`;
  await db
    .insert(oauthClient)
    .values({ id: uuidv7(), clientId, name: "Claude", redirectUris: ["https://claude.ai/cb"] });
  return clientId;
}

async function issued() {
  const p = await person();
  const clientId = await app();
  const binding = { userId: p.userId, clientId, tool: "publish_form", argsHash: "args-1" };
  const tokenHash = `hash-${uuidv7()}`;
  await issueConfirmation(p.ws, db, { ...binding, tokenHash, expiresAt: LATER, now: NOW });
  return { ...p, binding, tokenHash };
}

describe("useConfirmation", () => {
  it("works once, with everything matching, before it expires", async () => {
    const { ws, binding, tokenHash } = await issued();
    const spend = { ...binding, tokenHash, now: NOW };
    expect(await useConfirmation(ws, db, spend)).toBe(true);
    expect(await useConfirmation(ws, db, spend)).toBe(false);
  });

  it("is refused for another person, app, tool or arguments, a wrong code, or once expired", async () => {
    const { ws, binding, tokenHash } = await issued();
    const other = await person();
    const spend = { ...binding, tokenHash, now: NOW };
    for (const wrong of [
      { ...spend, userId: other.userId },
      { ...spend, clientId: await app() },
      { ...spend, tool: "set_idea_status" },
      { ...spend, argsHash: "args-2" },
      { ...spend, tokenHash: "hash-of-something-else" },
      { ...spend, now: LATER },
    ]) {
      expect(await useConfirmation(ws, db, wrong)).toBe(false);
    }
    // None of those spent it.
    expect(await useConfirmation(ws, db, spend)).toBe(true);
  });

  it("keeps only the hash", async () => {
    const { tokenHash } = await issued();
    const [row] = await db
      .select()
      .from(mcpConfirmation)
      .where(eq(mcpConfirmation.tokenHash, tokenHash));
    expect(row).toMatchObject({ tokenHash, usedAt: null, expiresAt: LATER });
  });

  it("deletes the workspace's codes a day past their expiry when a new one is made", async () => {
    const { ws, binding, tokenHash } = await issued();
    const dayLater = new Date(LATER.getTime() + 24 * 60 * 60_000 + 1);
    await issueConfirmation(ws, db, {
      ...binding,
      tokenHash: `hash-${uuidv7()}`,
      expiresAt: new Date(dayLater.getTime() + 600_000),
      now: dayLater,
    });
    const left = await db
      .select()
      .from(mcpConfirmation)
      .where(eq(mcpConfirmation.tokenHash, tokenHash));
    expect(left).toEqual([]);
  });
});

describe("workspace isolation", () => {
  it("B can't spend A's code, and B's clean-up leaves A's codes alone", async () => {
    const a = await issued();
    const b = await person();
    const spend = { ...a.binding, tokenHash: a.tokenHash, now: NOW };
    expect(await useConfirmation(b.ws, db, spend)).toBe(false);
    await issueConfirmation(b.ws, db, {
      ...a.binding,
      userId: b.userId,
      tokenHash: `hash-${uuidv7()}`,
      expiresAt: new Date(LATER.getTime() + 2 * 24 * 60 * 60_000),
      now: new Date(LATER.getTime() + 2 * 24 * 60 * 60_000),
    });
    expect(await useConfirmation(a.ws, db, spend)).toBe(true);
  });
});
