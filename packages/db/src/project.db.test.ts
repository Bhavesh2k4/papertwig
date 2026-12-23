import { importSealKey } from "@papertwig/core";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "./outbox.ts";
import {
  createProject,
  deleteProject,
  getProject,
  listProjects,
  type Project,
  renameProject,
} from "./project.ts";
import { user } from "./schema/auth.ts";
import { project } from "./schema/project.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { ensureWorkspace } from "./workspace.ts";

// Any 32-byte key: these tests read no payloads back.
const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(7))));

let drop: () => Promise<void>;
let url: string;
const clients: Client[] = [];
let db: Db;
let wsA: WorkspaceId;
let wsB: WorkspaceId;
let n = 0;

async function connect(): Promise<Db> {
  const client = new Client({ connectionString: url });
  await client.connect();
  clients.push(client);
  return drizzle(client);
}

async function workspace(): Promise<WorkspaceId> {
  const id = uuidv7();
  await db
    .insert(user)
    .values({ id, name: "Test", email: `${id}@example.test`, emailVerified: true });
  return (await ensureWorkspace(db, id)).id;
}

const slug = () => `site-${++n}-${uuidv7().slice(-6)}`;

async function make(workspaceId: WorkspaceId, name = "Site"): Promise<Project> {
  const r = await createProject(workspaceId, db, "pro", { name, slug: slug() });
  if (!r.ok) throw new Error(r.error);
  return r.project;
}

async function raw(id: string) {
  const [row] = await db.select().from(project).where(eq(project.id, id));
  return row;
}

beforeAll(async () => {
  ({ url, drop } = await createTestDatabase());
  db = await connect();
  wsA = await workspace();
  wsB = await workspace();
});

afterAll(async () => {
  await Promise.all(clients.map((c) => c.end()));
  await drop();
});

describe("project repository", () => {
  it("creates and lists a workspace's projects, oldest first", async () => {
    const ws = await workspace();
    const one = await make(ws, "One");
    const two = await make(ws, "Two");
    expect(await listProjects(ws, db)).toEqual([
      { ...one, older: 0 },
      { ...two, older: 1 },
    ]);
    expect(await getProject(ws, db, one.id)).toEqual(one);
  });

  it("renames, and updated_at moves", async () => {
    const p = await make(wsA);
    const before = await raw(p.id);
    expect(await renameProject(wsA, db, key, p.id, "Renamed")).toEqual({ ok: true, jobIds: [] });
    const after = await raw(p.id);
    expect(after?.name).toBe("Renamed");
    expect(after?.slug).toBe(p.slug);
    expect(after?.updatedAt.getTime()).toBeGreaterThanOrEqual(before?.updatedAt.getTime() ?? 0);
  });

  it("deletes, then the id is not found", async () => {
    const p = await make(wsA);
    expect(await deleteProject(wsA, db, key, p.id)).toEqual({ ok: true, jobIds: [] });
    expect(await getProject(wsA, db, p.id)).toBeNull();
    expect(await deleteProject(wsA, db, key, p.id)).toEqual({ ok: false, error: "not_found" });
    expect(await renameProject(wsA, db, key, p.id, "x")).toEqual({ ok: false, error: "not_found" });
  });

  it("returns slug_taken for a slug used in any workspace", async () => {
    const p = await make(wsA);
    expect(await createProject(wsA, db, "pro", { name: "Again", slug: p.slug })).toEqual({
      ok: false,
      error: "slug_taken",
    });
    expect(await createProject(wsB, db, "pro", { name: "Theirs", slug: p.slug })).toEqual({
      ok: false,
      error: "slug_taken",
    });
  });

  it("gives exactly one winner when two workspaces take a slug at once", async () => {
    const s = slug();
    const [c1, c2] = await Promise.all([connect(), connect()]);
    const results = await Promise.all([
      createProject(wsA, c1, "pro", { name: "A", slug: s }),
      createProject(wsB, c2, "pro", { name: "B", slug: s }),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok)).toEqual([{ ok: false, error: "slug_taken" }]);
  });

  it("frees the slug when the project is deleted", async () => {
    const p = await make(wsA);
    await deleteProject(wsA, db, key, p.id);
    const r = await createProject(wsB, db, "pro", { name: "Reuse", slug: p.slug });
    expect(r.ok).toBe(true);
  });

  it("database refuses a bad slug or name even without the core checks", async () => {
    for (const bad of ["ab", "-abc", "abc-", "a--b", "ABC", "café", "a_b", "x".repeat(41)]) {
      await expect(createProject(wsA, db, "pro", { name: "Bad", slug: bad })).rejects.toThrow();
    }
    await expect(createProject(wsA, db, "pro", { name: "", slug: slug() })).rejects.toThrow();
    await expect(
      createProject(wsA, db, "pro", { name: "x".repeat(61), slug: slug() }),
    ).rejects.toThrow();
  });

  it("needs an existing workspace", async () => {
    await expect(
      createProject(uuidv7() as WorkspaceId, db, "pro", { name: "Orphan", slug: slug() }),
    ).rejects.toThrow();
  });
});

// AGENTS.md: each tenant table proves workspace A cannot read or write B's rows.
describe("project isolation between workspaces", () => {
  it("A does not see B's projects in a list", async () => {
    const theirs = await make(wsB, "B's");
    const mine = await listProjects(wsA, db);
    expect(mine.map((p) => p.id)).not.toContain(theirs.id);
    expect(mine.length).toBeGreaterThan(0);
  });

  it("A gets not found reading, renaming or deleting B's project, and B's row is unchanged", async () => {
    const theirs = await make(wsB, "B's own");
    const before = await raw(theirs.id);
    expect(await getProject(wsA, db, theirs.id)).toBeNull();
    expect(await renameProject(wsA, db, key, theirs.id, "Taken over")).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await deleteProject(wsA, db, key, theirs.id)).toEqual({ ok: false, error: "not_found" });
    expect(await raw(theirs.id)).toEqual(before);
    expect(await getProject(wsB, db, theirs.id)).toEqual(theirs);
  });

  it("an unknown workspace sees nothing", async () => {
    // A test may cast; tenant.test.ts allows casts only in workspace.ts among app code.
    expect(await listProjects(uuidv7() as WorkspaceId, db)).toEqual([]);
    const [{ count } = { count: 0 }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(project);
    expect(count).toBeGreaterThan(0);
  });
});

// Plan limits (PRODUCT.md): Free 1 project, Starter 3. Each test uses a fresh workspace.
describe("project limit", () => {
  const create = (ws: WorkspaceId, plan: "free" | "starter", conn: Db = db) =>
    createProject(ws, conn, plan, { name: "Site", slug: slug() });

  it("Free: the first project is allowed, the second is refused and not stored", async () => {
    const ws = await workspace();
    expect((await create(ws, "free")).ok).toBe(true);
    expect(await create(ws, "free")).toEqual({ ok: false, error: "limit_reached", limit: 1 });
    expect(await listProjects(ws, db)).toHaveLength(1);
  });

  it("Starter: 2 and 3 are allowed, 4 is refused", async () => {
    const ws = await workspace();
    for (let i = 0; i < 3; i++) expect((await create(ws, "starter")).ok).toBe(true);
    expect(await create(ws, "starter")).toEqual({ ok: false, error: "limit_reached", limit: 3 });
    expect(await listProjects(ws, db)).toHaveLength(3);
  });

  it("deleting a project frees its place", async () => {
    const ws = await workspace();
    const first = await create(ws, "free");
    if (!first.ok) throw new Error(first.error);
    await deleteProject(ws, db, key, first.project.id);
    expect((await create(ws, "free")).ok).toBe(true);
  });

  it("another workspace's projects do not count", async () => {
    const [ws1, ws2] = [await workspace(), await workspace()];
    expect((await create(ws1, "free")).ok).toBe(true);
    expect((await create(ws2, "free")).ok).toBe(true);
  });

  it("a workspace already over its limit keeps its projects but cannot add", async () => {
    const ws = await workspace();
    for (let i = 0; i < 3; i++) expect((await create(ws, "starter")).ok).toBe(true);
    expect(await create(ws, "free")).toEqual({ ok: false, error: "limit_reached", limit: 1 });
    expect(await listProjects(ws, db)).toHaveLength(3);
  });

  it("five creates at once on Free make exactly one project", async () => {
    const ws = await workspace();
    const conns = await Promise.all(Array.from({ length: 5 }, () => connect()));
    const results = await Promise.all(conns.map((c) => create(ws, "free", c)));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok && r.error === "limit_reached")).toHaveLength(4);
    expect(await listProjects(ws, db)).toHaveLength(1);
  });
});
