import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "./outbox.ts";
import { createProject, listProjects } from "./project.ts";
import { member, organization, user } from "./schema/auth.ts";
import { project } from "./schema/project.ts";
import { createTestDatabase } from "./test-database.ts";
import { ensureWorkspace, findWorkspace } from "./workspace.ts";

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
