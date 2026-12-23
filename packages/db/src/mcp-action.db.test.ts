import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { recentMcpActions } from "./mcp.ts";
import { recordMcpAction } from "./mcp-action.ts";
import type { Db } from "./outbox.ts";
import { member, user } from "./schema/auth.ts";
import { mcpAction, oauthClient } from "./schema/oauth.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { ensureWorkspace } from "./workspace.ts";

// Phase 8b slice 6: what AI apps changed is recorded per workspace, kept 90 days, and listed
// for the person and app only, in workspaces they still belong to.

let drop: () => Promise<void>;
let client: Client;
let db: Db;
const NOW = new Date("2026-12-23T12:00:00Z");
const days = (n: number) => new Date(NOW.getTime() - n * 24 * 60 * 60 * 1000);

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

const record = (
  ws: WorkspaceId,
  who: { userId: string; clientId: string },
  tool: string,
  now: Date,
  detail: Record<string, string | number> = { form: "f1", version: 2 },
) => recordMcpAction(ws, db, { ...who, tool, detail, now });

describe("recordMcpAction and recentMcpActions", () => {
  it("lists the person's changes through this app, newest first, up to the limit", async () => {
    const p = await person();
    const clientId = await app();
    const other = await app();
    const who = { userId: p.userId, clientId };
    await record(p.ws, who, "create_form_draft", days(2), { form: "f1" });
    await record(p.ws, who, "publish_form", days(1));
    await record(p.ws, { ...who, clientId: other }, "set_idea_status", NOW);
    expect(await recentMcpActions(db, p.userId, clientId)).toEqual([
      {
        tool: "publish_form",
        detail: { form: "f1", version: 2 },
        workspace: "My workspace",
        at: days(1),
      },
      { tool: "create_form_draft", detail: { form: "f1" }, workspace: "My workspace", at: days(2) },
    ]);
    expect(await recentMcpActions(db, p.userId, clientId, 1)).toHaveLength(1);
    expect((await recentMcpActions(db, p.userId, other)).map((a) => a.tool)).toEqual([
      "set_idea_status",
    ]);
  });

  it("deletes the workspace's records older than 90 days when it records a new one", async () => {
    const p = await person();
    const q = await person();
    const clientId = await app();
    await record(p.ws, { userId: p.userId, clientId }, "publish_form", days(91));
    await record(p.ws, { userId: p.userId, clientId }, "publish_form", days(89));
    await record(q.ws, { userId: q.userId, clientId }, "publish_form", days(91));
    await record(p.ws, { userId: p.userId, clientId }, "publish_form", NOW);
    expect((await recentMcpActions(db, p.userId, clientId)).map((a) => a.at)).toEqual([
      NOW,
      days(89),
    ]);
    // Another workspace's old record waits for that workspace's next one.
    expect(await recentMcpActions(db, q.userId, clientId)).toHaveLength(1);
  });

  it("drops a workspace the person left from their list", async () => {
    const p = await person();
    const owner = await person();
    const clientId = await app();
    await db.insert(member).values({
      id: uuidv7(),
      organizationId: owner.ws,
      userId: p.userId,
      role: "member",
      createdAt: NOW,
    });
    await record(owner.ws, { userId: p.userId, clientId }, "publish_form", NOW);
    expect(await recentMcpActions(db, p.userId, clientId)).toHaveLength(1);
    await db.delete(member).where(eq(member.userId, p.userId));
    expect(await recentMcpActions(db, p.userId, clientId)).toEqual([]);
  });

  it("keeps workspaces apart: A's records are A's, and A's list shows none of B's", async () => {
    const a = await person();
    const b = await person();
    const clientId = await app();
    await record(a.ws, { userId: a.userId, clientId }, "publish_form", NOW);
    await record(b.ws, { userId: b.userId, clientId }, "tag_testimonials", NOW);
    const rows = await db.select().from(mcpAction).where(eq(mcpAction.workspaceId, a.ws));
    expect(rows.map((r) => [r.userId, r.tool])).toEqual([[a.userId, "publish_form"]]);
    expect((await recentMcpActions(db, a.userId, clientId)).map((r) => r.tool)).toEqual([
      "publish_form",
    ]);
    // Even B's own record in B is not on A's list, and A's cleanup leaves B's rows alone.
    await record(a.ws, { userId: a.userId, clientId }, "publish_form", new Date("2028-01-01"));
    expect(await recentMcpActions(db, b.userId, clientId)).toHaveLength(1);
  });
});
