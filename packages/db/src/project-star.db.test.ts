import { importSealKey } from "@papertwig/core";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "./outbox.ts";
import {
  createProject,
  deleteProject,
  getProjectBySlug,
  listStarredProjectIds,
  type Project,
  setProjectStar,
} from "./project.ts";
import { user } from "./schema/auth.ts";
import { projectStar } from "./schema/project.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { ensureWorkspace } from "./workspace.ts";

// Stars and project addresses: one person's stars stay theirs and inside their workspace.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(7))));

let drop: () => Promise<void>;
let client: Client;
let db: Db;

type Owner = { userId: string; ws: WorkspaceId };

async function owner(): Promise<Owner> {
  const userId = uuidv7();
  await db
    .insert(user)
    .values({ id: userId, name: "Test", email: `${userId}@example.test`, emailVerified: true });
  return { userId, ws: (await ensureWorkspace(db, userId)).id };
}

async function make(ws: WorkspaceId): Promise<Project> {
  const r = await createProject(ws, db, "pro", {
    name: "Site",
    slug: `star-${uuidv7().slice(-10)}`,
  });
  if (!r.ok) throw new Error(r.error);
  return r.project;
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

describe("project stars", () => {
  it("stars and unstars; starring twice keeps one star", async () => {
    const a = await owner();
    const one = await make(a.ws);
    const two = await make(a.ws);
    expect(await setProjectStar(a.ws, db, a.userId, two.id, true)).toEqual({ ok: true });
    expect(await setProjectStar(a.ws, db, a.userId, one.id, true)).toEqual({ ok: true });
    expect(await setProjectStar(a.ws, db, a.userId, one.id, true)).toEqual({ ok: true });
    expect(await listStarredProjectIds(a.ws, db, a.userId)).toEqual([two.id, one.id]);
    expect(await setProjectStar(a.ws, db, a.userId, two.id, false)).toEqual({ ok: true });
    expect(await listStarredProjectIds(a.ws, db, a.userId)).toEqual([one.id]);
  });

  it("another workspace's project cannot be starred or read", async () => {
    const a = await owner();
    const b = await owner();
    const theirs = await make(b.ws);
    await setProjectStar(b.ws, db, b.userId, theirs.id, true);
    expect(await setProjectStar(a.ws, db, a.userId, theirs.id, true)).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await listStarredProjectIds(a.ws, db, a.userId)).toEqual([]);
    // B's own star is not A's to read or remove.
    expect(await listStarredProjectIds(a.ws, db, b.userId)).toEqual([]);
    expect(await setProjectStar(a.ws, db, b.userId, theirs.id, false)).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await listStarredProjectIds(b.ws, db, b.userId)).toEqual([theirs.id]);
  });

  it("a row pairing a workspace with another's project is refused", async () => {
    const a = await owner();
    const b = await owner();
    const theirs = await make(b.ws);
    await expect(
      db.insert(projectStar).values({ workspaceId: a.ws, userId: a.userId, projectId: theirs.id }),
    ).rejects.toThrow();
  });

  it("stars go with a deleted project", async () => {
    const a = await owner();
    const p = await make(a.ws);
    await setProjectStar(a.ws, db, a.userId, p.id, true);
    expect(await deleteProject(a.ws, db, key, p.id)).toMatchObject({ ok: true });
    const left = await db.select().from(projectStar).where(eq(projectStar.projectId, p.id));
    expect(left).toEqual([]);
  });
});

describe("getProjectBySlug", () => {
  it("finds a project by its address only in its own workspace", async () => {
    const a = await owner();
    const b = await owner();
    const mine = await make(a.ws);
    expect(await getProjectBySlug(a.ws, db, mine.slug)).toEqual(mine);
    expect(await getProjectBySlug(b.ws, db, mine.slug)).toBeNull();
    expect(await getProjectBySlug(a.ws, db, "no-such-site")).toBeNull();
  });
});
