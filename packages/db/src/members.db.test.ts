import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { leaveWorkspace, listPeople, peopleCount, removeMember } from "./members.ts";
import type { Db } from "./outbox.ts";
import { createProject, listStarredProjectIds, setProjectStar } from "./project.ts";
import { member, user } from "./schema/auth.ts";
import { createTestDatabase } from "./test-database.ts";
import { ensureWorkspace } from "./workspace.ts";

let drop: () => Promise<void>;
let client: Client;
let db: Db;

async function newUser(name: string): Promise<string> {
  const id = uuidv7();
  await db.insert(user).values({ id, name, email: `${id}@example.test`, emailVerified: true });
  return id;
}

async function join(workspaceId: string, userId: string): Promise<string> {
  const id = uuidv7();
  await db
    .insert(member)
    .values({ id, organizationId: workspaceId, userId, role: "member", createdAt: new Date() });
  return id;
}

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

async function team() {
  const owner = await newUser("Priya");
  const ws = await ensureWorkspace(db, owner);
  const sam = await newUser("Sam");
  const samMembership = await join(ws.id, sam);
  return { owner, ws, sam, samMembership };
}

describe("people", () => {
  it("lists the owner first, then members by when they joined", async () => {
    const { ws, sam } = await team();
    const ana = await newUser("Ana");
    await join(ws.id, ana);
    const people = await listPeople(ws.id, db);
    expect(people.map((p) => [p.name, p.role])).toEqual([
      ["Priya", "owner"],
      ["Sam", "member"],
      ["Ana", "member"],
    ]);
    expect(people[1]?.userId).toBe(sam);
    expect(await peopleCount(ws.id, db)).toBe(3);
  });

  it("removes a member and the stars they left; never the owner", async () => {
    const { owner, ws, sam, samMembership } = await team();
    const p = await createProject(ws.id, db, "free", {
      name: "Site",
      slug: `m-${uuidv7().slice(-12)}`,
    });
    if (!p.ok) throw new Error(p.error);
    await setProjectStar(ws.id, db, sam, p.project.id, true);
    const ownerRow = (await listPeople(ws.id, db))[0];
    expect(await removeMember(ws.id, db, ownerRow?.id ?? "")).toBe(false);
    expect(await removeMember(ws.id, db, samMembership)).toBe(true);
    expect(await listStarredProjectIds(ws.id, db, sam)).toEqual([]);
    expect((await listPeople(ws.id, db)).map((x) => x.userId)).toEqual([owner]);
    expect(await removeMember(ws.id, db, samMembership)).toBe(false);
  });

  it("a member leaves; the owner cannot", async () => {
    const { owner, ws, sam } = await team();
    expect(await leaveWorkspace(ws.id, db, owner)).toBe(false);
    expect(await leaveWorkspace(ws.id, db, sam)).toBe(true);
    expect(await peopleCount(ws.id, db)).toBe(1);
  });

  it("workspace A cannot list or remove B's people", async () => {
    const a = await team();
    const b = await team();
    expect((await listPeople(a.ws.id, db)).map((p) => p.userId)).not.toContain(b.sam);
    expect(await removeMember(a.ws.id, db, b.samMembership)).toBe(false);
    expect(await leaveWorkspace(a.ws.id, db, b.sam)).toBe(false);
    const still = await db.select().from(member).where(eq(member.id, b.samMembership));
    expect(still).toHaveLength(1);
  });
});
