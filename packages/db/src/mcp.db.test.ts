import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  connectionWorkspaceIds,
  disconnect,
  isConnected,
  listConnections,
  setConnectionWorkspaces,
  workspaceChoices,
} from "./mcp.ts";
import { removeMember } from "./members.ts";
import type { Db } from "./outbox.ts";
import { member, organization, user } from "./schema/auth.ts";
import { subscription } from "./schema/billing.ts";
import {
  mcpConnectionWorkspace,
  oauthAccessToken,
  oauthClient,
  oauthConsent,
  oauthRefreshToken,
} from "./schema/oauth.ts";
import { createTestDatabase } from "./test-database.ts";
import { connectionWorkspace, ensureWorkspace } from "./workspace.ts";

const connectionAllows = async (workspaceId: string, _db: Db, userId: string, clientId: string) =>
  (await connectionWorkspace(db, userId, clientId, workspaceId))?.id === workspaceId;

let drop: () => Promise<void>;
let client: Client;
let db: Db;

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

async function newUser(plan: "free" | "starter" | "pro" = "starter") {
  const id = uuidv7();
  await db.insert(user).values({ id, name: "N", email: `${id}@example.test`, emailVerified: true });
  if (plan !== "free") {
    await db.insert(subscription).values({
      userId: id,
      provider: "dodo",
      providerCustomerId: `cus_${id}`,
      providerSubscriptionId: `sub_${id}`,
      planKey: plan,
      status: "active",
    });
  }
  return { id, ws: (await ensureWorkspace(db, id)).id };
}

async function newClient(): Promise<string> {
  const clientId = `https://claude.ai/${uuidv7()}`;
  await db.insert(oauthClient).values({
    id: uuidv7(),
    clientId,
    name: "Claude",
    redirectUris: ["https://claude.ai/api/mcp/auth_callback"],
  });
  return clientId;
}

async function consent(userId: string, clientId: string) {
  const now = new Date();
  await db.insert(oauthConsent).values({
    id: uuidv7(),
    clientId,
    userId,
    scopes: ["read", "offline_access"],
    createdAt: now,
    updatedAt: now,
  });
}

async function refreshToken(userId: string, clientId: string): Promise<string> {
  const id = uuidv7();
  await db.insert(oauthRefreshToken).values({
    id,
    token: `rt_${id}`,
    clientId,
    userId,
    scopes: ["read"],
    expiresAt: new Date(Date.now() + 3_600_000),
    createdAt: new Date(),
  });
  await db.insert(oauthAccessToken).values({
    id: uuidv7(),
    token: `at_${id}`,
    clientId,
    userId,
    refreshId: id,
    scopes: ["read"],
    expiresAt: new Date(Date.now() + 60_000),
    createdAt: new Date(),
  });
  return id;
}

async function join(workspaceId: string, userId: string): Promise<string> {
  const id = uuidv7();
  await db
    .insert(member)
    .values({ id, organizationId: workspaceId, userId, role: "member", createdAt: new Date() });
  return id;
}

describe("workspace choices", () => {
  it("lists the person's workspaces, allowed only where the owner's plan includes MCP", async () => {
    const free = await newUser("free");
    const paid = await newUser("pro");
    await join(paid.ws, free.id);
    const choices = await workspaceChoices(db, free.id);
    expect(choices.map((c) => [c.id, c.plan, c.allowed])).toEqual([
      [free.ws, "free", false],
      [paid.ws, "pro", true],
    ]);
  });
});

describe("ticking workspaces", () => {
  it("keeps exactly the ticked workspaces, replacing the earlier ticks", async () => {
    const a = await newUser();
    const other = await newUser();
    await join(other.ws, a.id);
    const app = await newClient();
    await consent(a.id, app);
    expect(await setConnectionWorkspaces(db, a.id, app, [a.ws, other.ws])).toEqual({ ok: true });
    expect((await connectionWorkspaceIds(db, a.id, app)).sort()).toEqual([a.ws, other.ws].sort());
    expect(await setConnectionWorkspaces(db, a.id, app, [other.ws, other.ws])).toEqual({
      ok: true,
    });
    expect(await connectionWorkspaceIds(db, a.id, app)).toEqual([other.ws]);
  });

  it("refuses no workspace, a workspace of someone else, and one whose owner is on Free", async () => {
    const a = await newUser();
    const b = await newUser();
    const freeOwner = await newUser("free");
    await join(freeOwner.ws, a.id);
    const app = await newClient();
    await setConnectionWorkspaces(db, a.id, app, [a.ws]);
    expect(await setConnectionWorkspaces(db, a.id, app, [])).toEqual({ ok: false, error: "none" });
    expect(await setConnectionWorkspaces(db, a.id, app, [a.ws, b.ws])).toEqual({
      ok: false,
      error: "not_allowed",
    });
    expect(await setConnectionWorkspaces(db, a.id, app, [freeOwner.ws])).toEqual({
      ok: false,
      error: "not_allowed",
    });
    // Nothing changed on a refusal.
    expect(await connectionWorkspaceIds(db, a.id, app)).toEqual([a.ws]);
  });
});

describe("connectionWorkspace (workspace A never reaches B)", () => {
  it("allows only a ticked workspace, for that person and app", async () => {
    const a = await newUser();
    const b = await newUser();
    const app = await newClient();
    const otherApp = await newClient();
    await consent(a.id, app);
    await consent(b.id, app);
    await setConnectionWorkspaces(db, a.id, app, [a.ws]);
    await setConnectionWorkspaces(db, b.id, app, [b.ws]);
    expect(await connectionAllows(a.ws, db, a.id, app)).toBe(true);
    expect(await connectionAllows(b.ws, db, a.id, app)).toBe(false);
    expect(await connectionAllows(a.ws, db, b.id, app)).toBe(false);
    expect(await connectionAllows(a.ws, db, a.id, otherApp)).toBe(false);
  });

  it("stops at once when the person leaves the workspace or its owner moves to Free", async () => {
    const owner = await newUser();
    const sam = await newUser();
    const membership = await join(owner.ws, sam.id);
    const app = await newClient();
    await consent(sam.id, app);
    await setConnectionWorkspaces(db, sam.id, app, [owner.ws, sam.ws]);
    expect(await connectionAllows(owner.ws, db, sam.id, app)).toBe(true);
    await removeMember(owner.ws, db, membership);
    expect(await connectionAllows(owner.ws, db, sam.id, app)).toBe(false);
    expect(await connectionAllows(sam.ws, db, sam.id, app)).toBe(true);
    await db.delete(subscription).where(eq(subscription.userId, sam.id));
    expect(await connectionAllows(sam.ws, db, sam.id, app)).toBe(false);
  });

  it("refuses a ticked workspace once the consent is gone", async () => {
    const a = await newUser();
    const app = await newClient();
    await setConnectionWorkspaces(db, a.id, app, [a.ws]);
    expect(await connectionAllows(a.ws, db, a.id, app)).toBe(false);
  });
});

describe("listing and disconnecting", () => {
  it("lists the person's apps with their workspaces, and no one else's", async () => {
    const a = await newUser();
    const b = await newUser();
    const app = await newClient();
    await consent(a.id, app);
    await consent(b.id, app);
    await setConnectionWorkspaces(db, a.id, app, [a.ws]);
    await setConnectionWorkspaces(db, b.id, app, [b.ws]);
    const list = await listConnections(db, a.id);
    expect(list).toHaveLength(1);
    expect(list[0]?.clientId).toBe(app);
    expect(list[0]?.name).toBe("Claude");
    expect(list[0]?.workspaces.map((w) => w.id)).toEqual([a.ws]);
  });

  it("removes the consent, tokens and ticks for that person and app only", async () => {
    const a = await newUser();
    const b = await newUser();
    const app = await newClient();
    await consent(a.id, app);
    await consent(b.id, app);
    await setConnectionWorkspaces(db, a.id, app, [a.ws]);
    await setConnectionWorkspaces(db, b.id, app, [b.ws]);
    await refreshToken(a.id, app);
    const bToken = await refreshToken(b.id, app);

    expect(await disconnect(db, a.id, app)).toBe(true);
    expect(await isConnected(db, a.id, app)).toBe(false);
    expect(await connectionWorkspaceIds(db, a.id, app)).toEqual([]);
    const aTokens = await db
      .select()
      .from(oauthRefreshToken)
      .where(and(eq(oauthRefreshToken.userId, a.id), eq(oauthRefreshToken.clientId, app)));
    expect(aTokens).toEqual([]);
    const aAccess = await db
      .select()
      .from(oauthAccessToken)
      .where(eq(oauthAccessToken.userId, a.id));
    expect(aAccess).toEqual([]);

    expect(await isConnected(db, b.id, app)).toBe(true);
    expect(await connectionAllows(b.ws, db, b.id, app)).toBe(true);
    const bTokens = await db
      .select({ id: oauthRefreshToken.id })
      .from(oauthRefreshToken)
      .where(eq(oauthRefreshToken.userId, b.id));
    expect(bTokens.map((t) => t.id)).toEqual([bToken]);
    expect(await disconnect(db, a.id, app)).toBe(false);
  });

  it("drops ticks when the workspace is deleted (cascade)", async () => {
    const a = await newUser();
    const app = await newClient();
    await setConnectionWorkspaces(db, a.id, app, [a.ws]);
    await db.delete(member).where(eq(member.organizationId, a.ws));
    await db.delete(organization).where(eq(organization.id, a.ws));
    const rows = await db
      .select()
      .from(mcpConnectionWorkspace)
      .where(eq(mcpConnectionWorkspace.workspaceId, a.ws));
    expect(rows).toEqual([]);
  });
});
