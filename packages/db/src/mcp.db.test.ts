import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  connectionScopes,
  connectionWorkspaceIds,
  disconnect,
  isConnected,
  listConnections,
  setConnectionWorkspaces,
  takeDailyCall,
  tickedWorkspaces,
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
import { mcpCallDaily } from "./schema/usage.ts";
import { createTestDatabase } from "./test-database.ts";
import { connectionWorkspace, ensureWorkspace } from "./workspace.ts";

const connectionAllows = async (workspaceId: string, _db: Db, userId: string, clientId: string) =>
  (await connectionWorkspace(db, userId, clientId, workspaceId))?.id === workspaceId;

let drop: () => Promise<void>;
let url: string;
let client: Client;
let db: Db;

beforeAll(async () => {
  const made = await createTestDatabase();
  drop = made.drop;
  url = made.url;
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

  it("gives the scopes the connection grants now, for that person and app only", async () => {
    const a = await newUser();
    const b = await newUser();
    const app = await newClient();
    expect(await connectionScopes(db, a.id, app)).toBeNull();
    await consent(a.id, app);
    expect(await connectionScopes(db, a.id, app)).toEqual(["read", "offline_access"]);
    expect(await connectionScopes(db, b.id, app)).toBeNull();
    await disconnect(db, a.id, app);
    expect(await connectionScopes(db, a.id, app)).toBeNull();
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

describe("connectionWorkspace's owner (whose limits a call counts against)", () => {
  it("is the workspace's owner, not the member calling", async () => {
    const owner = await newUser("pro");
    const sam = await newUser();
    await join(owner.ws, sam.id);
    const app = await newClient();
    await consent(sam.id, app);
    await setConnectionWorkspaces(db, sam.id, app, [owner.ws]);
    expect(await connectionWorkspace(db, sam.id, app, owner.ws)).toMatchObject({
      id: owner.ws,
      plan: "pro",
      role: "member",
      ownerId: owner.id,
    });
  });
});

describe("tickedWorkspaces (list_workspaces)", () => {
  it("lists this person's ticks for this app, marks a Free owner's, drops one they left", async () => {
    const owner = await newUser();
    const sam = await newUser();
    const other = await newUser();
    const membership = await join(owner.ws, sam.id);
    const app = await newClient();
    await consent(sam.id, app);
    await consent(other.id, app);
    await setConnectionWorkspaces(db, sam.id, app, [owner.ws, sam.ws]);
    await setConnectionWorkspaces(db, other.id, app, [other.ws]);
    const ids = async () => (await tickedWorkspaces(db, sam.id, app)).map((w) => w.id).sort();
    expect(await ids()).toEqual([owner.ws, sam.ws].sort());

    await db.delete(subscription).where(eq(subscription.userId, owner.id));
    const owners = (await tickedWorkspaces(db, sam.id, app)).find((w) => w.id === owner.ws);
    expect(owners?.usable).toBe(false);

    await removeMember(owner.ws, db, membership);
    expect(await ids()).toEqual([sam.ws]);
    expect(await tickedWorkspaces(db, sam.id, await newClient())).toEqual([]);
  });
});

// One connection each, so the calls really run at the same time.
async function createParallelClients(n: number) {
  const clients = Array.from({ length: n }, () => new Client({ connectionString: url }));
  await Promise.all(clients.map((c) => c.connect()));
  return {
    dbs: clients.map((c) => drizzle(c)),
    close: () => Promise.all(clients.map((c) => c.end())),
  };
}

describe("takeDailyCall", () => {
  const countOf = async (userId: string, day: string) =>
    (
      await db
        .select({ count: mcpCallDaily.count })
        .from(mcpCallDaily)
        .where(and(eq(mcpCallDaily.userId, userId), eq(mcpCallDaily.day, day)))
    )[0]?.count;

  it("counts up to the limit, then refuses and changes nothing", async () => {
    const { id } = await newUser();
    for (let i = 0; i < 3; i++) expect(await takeDailyCall(db, id, "2026-12-23", 3)).toBe(true);
    expect(await takeDailyCall(db, id, "2026-12-23", 3)).toBe(false);
    expect(await countOf(id, "2026-12-23")).toBe(3);
    // A new UTC day starts again; another account has its own count.
    expect(await takeDailyCall(db, id, "2026-12-24", 3)).toBe(true);
    const other = await newUser();
    expect(await takeDailyCall(db, other.id, "2026-12-23", 3)).toBe(true);
  });

  it("refuses everything at a limit of 0 and writes nothing", async () => {
    const { id } = await newUser();
    expect(await takeDailyCall(db, id, "2026-12-23", 0)).toBe(false);
    expect(await countOf(id, "2026-12-23")).toBeUndefined();
  });

  it("lets exactly the limit through when calls arrive at once", async () => {
    const { id } = await newUser();
    const made = await createParallelClients(10);
    try {
      const results = await Promise.all(made.dbs.map((d) => takeDailyCall(d, id, "2026-12-23", 5)));
      expect(results.filter(Boolean)).toHaveLength(5);
      expect(await countOf(id, "2026-12-23")).toBe(5);
    } finally {
      await made.close();
    }
  });
});
