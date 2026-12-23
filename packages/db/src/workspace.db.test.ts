import { MAX_WORKSPACES } from "@papertwig/core/plans";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { leaveWorkspace, removeMember } from "./members.ts";
import type { Db } from "./outbox.ts";
import { createProject, listProjects } from "./project.ts";
import { member, organization, session, user } from "./schema/auth.ts";
import { subscription } from "./schema/billing.ts";
import { project } from "./schema/project.ts";
import { createTestDatabase } from "./test-database.ts";
import {
  createWorkspace,
  ensureWorkspace,
  findWorkspace,
  listWorkspaces,
  ownedWorkspaceCount,
  setOpenWorkspace,
} from "./workspace.ts";

let drop: () => Promise<void>;
let url: string;
const clients: Client[] = [];
let db: Db;

async function connect(): Promise<Db> {
  const client = new Client({ connectionString: url });
  await client.connect();
  clients.push(client);
  return drizzle(client);
}

async function newUser(): Promise<string> {
  const id = uuidv7();
  await db
    .insert(user)
    .values({ id, name: "Test", email: `${id}@example.test`, emailVerified: true });
  return id;
}

async function subscribe(userId: string, planKey: "starter" | "pro") {
  await db.insert(subscription).values({
    userId,
    provider: "dodo",
    providerCustomerId: `cus_${uuidv7()}`,
    providerSubscriptionId: `sub_${uuidv7()}`,
    planKey,
    status: "active",
  });
}

async function newSession(userId: string): Promise<string> {
  const id = uuidv7();
  await db.insert(session).values({
    id,
    userId,
    token: uuidv7(),
    expiresAt: new Date(Date.now() + 86_400_000),
  });
  return id;
}

async function made(userId: string, name: string) {
  const result = await createWorkspace(db, userId, name);
  if (!result.ok) throw new Error("refused");
  return result.id;
}

/** Workspaces the user owns, added directly until there are `count`. */
async function owning(userId: string, count: number) {
  await ensureWorkspace(db, userId);
  const ids = Array.from({ length: count - 1 }, () => uuidv7());
  const now = new Date();
  await db
    .insert(organization)
    .values(ids.map((id) => ({ id, name: "Extra", slug: id, createdAt: now })));
  await db.insert(member).values(
    ids.map((id) => ({
      id: uuidv7(),
      organizationId: id,
      userId,
      role: "owner",
      createdAt: now,
    })),
  );
}

beforeAll(async () => {
  ({ url, drop } = await createTestDatabase());
  db = await connect();
});

afterAll(async () => {
  await Promise.all(clients.map((c) => c.end()));
  await drop();
});

describe("ensureWorkspace", () => {
  it("creates a workspace owned by the user the first time", async () => {
    const userId = await newUser();
    expect(await findWorkspace(db, userId)).toBeNull();
    const ws = await ensureWorkspace(db, userId);
    expect(ws).toMatchObject({ name: "My workspace", role: "owner" });
    const members = await db.select().from(member).where(eq(member.userId, userId));
    expect(members).toHaveLength(1);
    expect(members[0]).toMatchObject({ organizationId: ws.id, role: "owner" });
  });

  it("returns the same workspace on later calls", async () => {
    const userId = await newUser();
    const first = await ensureWorkspace(db, userId);
    const second = await ensureWorkspace(db, userId);
    expect(second).toEqual(first);
  });

  it("creates one workspace when many first requests arrive at once", async () => {
    const userId = await newUser();
    const conns = await Promise.all(Array.from({ length: 8 }, () => connect()));
    const results = await Promise.all(conns.map((c) => ensureWorkspace(c, userId)));
    expect(new Set(results.map((r) => r.id)).size).toBe(1);
    const members = await db.select().from(member).where(eq(member.userId, userId));
    expect(members).toHaveLength(1);
  });

  it("gives each user their own workspace", async () => {
    const a = await ensureWorkspace(db, await newUser());
    const b = await ensureWorkspace(db, await newUser());
    expect(a.id).not.toBe(b.id);
  });

  it("fails for a user that does not exist", async () => {
    await expect(ensureWorkspace(db, uuidv7())).rejects.toThrow();
  });

  it("deleting the user leaves no membership; deleting the workspace removes its projects", async () => {
    const userId = await newUser();
    const ws = await ensureWorkspace(db, userId);
    await createProject(ws.id, db, ws.plan, { name: "Gone", slug: `gone-${userId.slice(-8)}` });
    await db.delete(user).where(eq(user.id, userId));
    expect(await findWorkspace(db, userId)).toBeNull();
    await db.delete(organization).where(eq(organization.id, ws.id));
    expect(await listProjects(ws.id, db)).toEqual([]);
    expect(await db.select().from(project).where(eq(project.workspaceId, ws.id))).toEqual([]);
  });
});

describe("createWorkspace", () => {
  it("refuses the 21st, on every plan", async () => {
    for (const plan of ["free", "starter", "pro"] as const) {
      const userId = await newUser();
      if (plan !== "free") await subscribe(userId, plan);
      await owning(userId, MAX_WORKSPACES - 1);
      await made(userId, "Twenty");
      expect(await createWorkspace(db, userId, "Twenty-one")).toEqual({
        ok: false,
        reason: "limit_reached",
        limit: 20,
        used: 20,
      });
      expect(await ownedWorkspaceCount(db, userId)).toBe(20);
    }
  });

  it("makes one when two arrive together with room for one", async () => {
    const userId = await newUser();
    await owning(userId, MAX_WORKSPACES - 1);
    const conns = await Promise.all([connect(), connect()]);
    const results = await Promise.all(conns.map((c, i) => createWorkspace(c, userId, `R${i}`)));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await ownedWorkspaceCount(db, userId)).toBe(MAX_WORKSPACES);
  });

  it("counts only the workspaces the user owns", async () => {
    const userId = await newUser();
    await owning(userId, MAX_WORKSPACES - 1);
    const other = await ensureWorkspace(db, await newUser());
    await db.insert(member).values({
      id: uuidv7(),
      organizationId: other.id,
      userId,
      role: "member",
      createdAt: new Date(),
    });
    expect(await ownedWorkspaceCount(db, userId)).toBe(MAX_WORKSPACES - 1);
    await made(userId, "Mine");
    expect(await createWorkspace(db, userId, "Another")).toMatchObject({ ok: false, used: 20 });
    expect(await listWorkspaces(db, userId)).toHaveLength(MAX_WORKSPACES + 1);
  });
});

describe("the open workspace", () => {
  it("is the one this login opened, else the oldest", async () => {
    const userId = await newUser();
    await subscribe(userId, "pro");
    const first = await ensureWorkspace(db, userId);
    const second = await made(userId, "Second");
    const [laptop, phone] = [await newSession(userId), await newSession(userId)];
    expect((await findWorkspace(db, userId, laptop))?.id).toBe(first.id);
    expect(await setOpenWorkspace(db, userId, laptop, second)).toBe(true);
    expect((await ensureWorkspace(db, userId, laptop)).id).toBe(second);
    expect((await findWorkspace(db, userId, phone))?.id).toBe(first.id);
    expect((await findWorkspace(db, userId))?.id).toBe(first.id);
  });

  it("cannot be a workspace the user does not belong to, or another user's login", async () => {
    const userId = await newUser();
    const mine = await ensureWorkspace(db, userId);
    const theirs = await ensureWorkspace(db, await newUser());
    const login = await newSession(userId);
    expect(await setOpenWorkspace(db, userId, login, theirs.id)).toBe(false);
    expect((await findWorkspace(db, userId, login))?.id).toBe(mine.id);
    const otherLogin = await newSession(await newUser());
    expect(await setOpenWorkspace(db, userId, otherLogin, mine.id)).toBe(false);
    const [row] = await db.select().from(session).where(eq(session.id, otherLogin));
    expect(row?.activeOrganizationId).toBeNull();
  });

  it("falls back to the oldest once the open one is deleted", async () => {
    const userId = await newUser();
    await subscribe(userId, "starter");
    const first = await ensureWorkspace(db, userId);
    const second = await made(userId, "Second");
    const login = await newSession(userId);
    await setOpenWorkspace(db, userId, login, second);
    await db.delete(organization).where(eq(organization.id, second));
    expect((await ensureWorkspace(db, userId, login)).id).toBe(first.id);
  });
});

// Phase 6b exit gate: tenant queries take the workspace the login has open, so for a member
// the one thing that differs from an owner is which workspace that is. These check it is
// only ever one they belong to, as a member, on the owner's plan, and never the old one
// once they are removed or leave.
describe("a member's workspace", () => {
  async function join(workspaceId: string, userId: string): Promise<string> {
    const id = uuidv7();
    await db
      .insert(member)
      .values({ id, organizationId: workspaceId, userId, role: "member", createdAt: new Date() });
    return id;
  }

  it("is the owner's, as a member, on the owner's plan, with the owner's projects", async () => {
    const priya = await newUser();
    await subscribe(priya, "starter");
    const team = await ensureWorkspace(db, priya);
    const slug = `team-${priya.slice(-8)}`;
    await createProject(team.id, db, team.plan, { name: "Acme site", slug });
    const sam = await newUser();
    await join(team.id, sam);
    const login = await newSession(sam);
    expect(await setOpenWorkspace(db, sam, login, team.id)).toBe(true);

    const open = await ensureWorkspace(db, sam, login);
    expect(open).toMatchObject({ id: team.id, role: "member", plan: "starter" });
    expect((await listProjects(open.id, db)).map((p) => p.slug)).toEqual([slug]);
    // Joining made no workspace of his own.
    expect(await listWorkspaces(db, sam)).toHaveLength(1);
  });

  it("can't be another owner's workspace he doesn't belong to", async () => {
    const team = await ensureWorkspace(db, await newUser());
    const other = await ensureWorkspace(db, await newUser());
    const sam = await newUser();
    await join(team.id, sam);
    const login = await newSession(sam);
    expect(await setOpenWorkspace(db, sam, login, other.id)).toBe(false);
    expect((await ensureWorkspace(db, sam, login)).id).toBe(team.id);
  });

  it("once removed, is never the old one: his own, made fresh if he has none", async () => {
    const priya = await newUser();
    const team = await ensureWorkspace(db, priya);
    await createProject(team.id, db, team.plan, { name: "Kept", slug: `kept-${priya.slice(-8)}` });
    const sam = await newUser();
    const membership = await join(team.id, sam);
    const login = await newSession(sam);
    await setOpenWorkspace(db, sam, login, team.id);

    expect(await removeMember(team.id, db, membership)).toBe(true);
    const after = await ensureWorkspace(db, sam, login);
    expect(after.id).not.toBe(team.id);
    expect(after).toMatchObject({ role: "owner", plan: "free" });
    expect(await listProjects(after.id, db)).toEqual([]);
  });

  it("after leaving, is the next one he belongs to", async () => {
    const sam = await newUser();
    const own = await ensureWorkspace(db, sam);
    const team = await ensureWorkspace(db, await newUser());
    await join(team.id, sam);
    const login = await newSession(sam);
    await setOpenWorkspace(db, sam, login, team.id);
    expect(await leaveWorkspace(team.id, db, sam)).toBe(true);
    expect((await ensureWorkspace(db, sam, login)).id).toBe(own.id);
  });
});
