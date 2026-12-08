import { importSealKey } from "@papertwig/core";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createForm } from "./form.ts";
import type { Db } from "./outbox.ts";
import { createProject } from "./project.ts";
import { member, organization, user } from "./schema/auth.ts";
import { form } from "./schema/form.ts";
import { outbox } from "./schema/outbox.ts";
import { project } from "./schema/project.ts";
import { usageCounter } from "./schema/usage.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { addUsage } from "./usage.ts";
import { ensureWorkspace } from "./workspace.ts";
import { deleteWorkspace, readWorkspaceExport, renameWorkspace } from "./workspace-data.ts";

// Any 32-byte key: these tests read no payloads back.
const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(7))));

let drop: () => Promise<void>;
let url: string;
const clients: Client[] = [];
let db: Db;

async function connect(): Promise<{ client: Client; db: Db }> {
  const client = new Client({ connectionString: url });
  await client.connect();
  clients.push(client);
  return { client, db: drizzle(client) };
}

// A user, their workspace, one project with one form, one usage row and one outbox row.
async function filled(): Promise<{ userId: string; ws: WorkspaceId; slug: string }> {
  const userId = uuidv7();
  await db
    .insert(user)
    .values({ id: userId, name: "Test", email: `${userId}@example.test`, emailVerified: true });
  const ws = (await ensureWorkspace(db, userId)).id;
  const slug = `ws-${uuidv7().slice(-8)}`;
  const made = await createProject(ws, db, "pro", { name: "Site", slug });
  if (!made.ok) throw new Error(made.error);
  const formMade = await createForm(ws, db, {
    projectId: made.project.id,
    name: `Form ${slug}`,
    draft: { layout: "steps", questions: [] },
  });
  if (!formMade.ok) throw new Error(formMade.error);
  await addUsage(ws, db, "responses", "2026-12", 4);
  await db.insert(outbox).values({ id: uuidv7(), workspaceId: ws, topic: "test.effect" });
  return { userId, ws, slug };
}

const rowsOf = async (ws: string) => ({
  organization: await db.select().from(organization).where(eq(organization.id, ws)),
  member: await db.select().from(member).where(eq(member.organizationId, ws)),
  project: await db.select().from(project).where(eq(project.workspaceId, ws)),
  form: await db.select().from(form).where(eq(form.workspaceId, ws)),
  usage: await db.select().from(usageCounter).where(eq(usageCounter.workspaceId, ws)),
  outbox: await db.select().from(outbox).where(eq(outbox.workspaceId, ws)),
});

const counts = async (ws: string) =>
  Object.fromEntries(Object.entries(await rowsOf(ws)).map(([k, v]) => [k, v.length]));

const ALL_ONE = { organization: 1, member: 1, project: 1, form: 1, usage: 1, outbox: 1 };
const ALL_ZERO = { organization: 0, member: 0, project: 0, form: 0, usage: 0, outbox: 0 };

beforeAll(async () => {
  ({ url, drop } = await createTestDatabase());
  ({ db } = await connect());
});

afterAll(async () => {
  await Promise.all(clients.map((c) => c.end()));
  await drop();
});

describe("renameWorkspace", () => {
  it("renames only the given workspace", async () => {
    const a = await filled();
    const b = await filled();
    expect(await renameWorkspace(a.ws, db, "Acme")).toEqual({ ok: true });
    const [rowA] = await db.select().from(organization).where(eq(organization.id, a.ws));
    const [rowB] = await db.select().from(organization).where(eq(organization.id, b.ws));
    expect(rowA?.name).toBe("Acme");
    expect(rowB?.name).toBe("My workspace");
  });

  it("is not found once the workspace is gone", async () => {
    const a = await filled();
    await deleteWorkspace(a.ws, db, key);
    expect(await renameWorkspace(a.ws, db, "Late")).toEqual({ ok: false, error: "not_found" });
  });
});

describe("readWorkspaceExport", () => {
  it("returns this workspace's rows and none of B's", async () => {
    const a = await filled();
    const b = await filled();
    const data = await readWorkspaceExport(a.ws, db);
    expect(data?.workspace).toMatchObject({ id: a.ws, name: "My workspace" });
    expect(data?.members).toEqual([
      expect.objectContaining({ email: `${a.userId}@example.test`, role: "owner" }),
    ]);
    expect(data?.projects.map((p) => p.slug)).toEqual([a.slug]);
    expect(data?.forms).toEqual([
      expect.objectContaining({
        name: `Form ${a.slug}`,
        status: "draft",
        draft: { layout: "steps", questions: [] },
      }),
    ]);
    expect(data?.usage).toEqual([{ metric: "responses", period: "2026-12", count: 4 }]);
    expect(JSON.stringify(data)).not.toContain(b.ws);
    expect(JSON.stringify(data)).not.toContain(b.userId);
    expect(JSON.stringify(data)).not.toContain(b.slug);
  });

  it("is null for a deleted workspace", async () => {
    const a = await filled();
    await deleteWorkspace(a.ws, db, key);
    expect(await readWorkspaceExport(a.ws, db)).toBeNull();
  });
});

describe("deleteWorkspace", () => {
  it("removes the workspace and everything in it, and leaves B and the user alone", async () => {
    const a = await filled();
    const b = await filled();
    const authRow = uuidv7();
    await db.insert(outbox).values({ id: authRow, workspaceId: null, topic: "auth.magic_link" });
    expect(await counts(a.ws)).toEqual(ALL_ONE);

    expect(await deleteWorkspace(a.ws, db, key)).toEqual({ ok: true, jobId: null });
    expect(await counts(a.ws)).toEqual(ALL_ZERO);
    expect(await counts(b.ws)).toEqual(ALL_ONE);
    expect(await db.select().from(user).where(eq(user.id, a.userId))).toHaveLength(1);
    expect(await db.select().from(outbox).where(eq(outbox.id, authRow))).toHaveLength(1);
  });

  it("frees the project address at once", async () => {
    const a = await filled();
    const b = await filled();
    await deleteWorkspace(a.ws, db, key);
    expect((await createProject(b.ws, db, "pro", { name: "Taken", slug: a.slug })).ok).toBe(true);
  });

  it("is not found the second time, and the user gets a new empty workspace", async () => {
    const a = await filled();
    expect(await deleteWorkspace(a.ws, db, key)).toEqual({ ok: true, jobId: null });
    expect(await deleteWorkspace(a.ws, db, key)).toEqual({ ok: false, error: "not_found" });
    const fresh = await ensureWorkspace(db, a.userId);
    expect(fresh.id).not.toBe(a.ws);
    expect(await counts(fresh.id)).toEqual({ ...ALL_ZERO, organization: 1, member: 1 });
  });

  it("a project create waiting on a delete fails and leaves no orphan row", async () => {
    const a = await filled();
    const deleter = await connect();
    const creator = await connect();
    // Hold the delete open, so the create runs while it is in progress.
    await deleter.client.query("begin");
    await deleter.client.query("delete from organization where id = $1", [a.ws]);
    const create = createProject(a.ws, creator.db, "pro", { name: "Late", slug: "late-ws-x1" });
    const settled = create.then(
      () => "created",
      () => "failed",
    );
    await new Promise((r) => setTimeout(r, 200));
    await deleter.client.query("commit");
    expect(await settled).toBe("failed");
    expect(await db.select().from(project).where(eq(project.workspaceId, a.ws))).toEqual([]);
    expect(await db.select().from(project).where(eq(project.slug, "late-ws-x1"))).toEqual([]);
  });
});
