import type { FormDefinition } from "@papertwig/core";
import { importSealKey } from "@papertwig/core";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createForm, deleteForm, getForm, listForms, saveDraft } from "./form.ts";
import type { Db } from "./outbox.ts";
import { createProject, deleteProject } from "./project.ts";
import { user } from "./schema/auth.ts";
import { form } from "./schema/form.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { ensureWorkspace } from "./workspace.ts";
import { deleteWorkspace } from "./workspace-data.ts";

// Any 32-byte key: these tests read no payloads back.
const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(7))));

let drop: () => Promise<void>;
let url: string;
const clients: Client[] = [];
let db: Db;
let wsA: WorkspaceId;
let wsB: WorkspaceId;
let projectA: string;
let projectB: string;

const empty: FormDefinition = { layout: "steps", questions: [] };
const withQuestion: FormDefinition = {
  layout: "single",
  questions: [{ id: "q1", type: "email", label: "Email", required: true }],
};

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

async function newProject(ws: WorkspaceId): Promise<string> {
  const r = await createProject(ws, db, "pro", {
    name: "Site",
    slug: `forms-${uuidv7().slice(-12)}`,
  });
  if (!r.ok) throw new Error(r.error);
  return r.project.id;
}

async function make(ws: WorkspaceId, projectId: string, name = "Contact us"): Promise<string> {
  const r = await createForm(ws, db, { projectId, name, draft: empty });
  if (!r.ok) throw new Error(r.error);
  return r.id;
}

async function raw(id: string) {
  const [row] = await db.select().from(form).where(eq(form.id, id));
  return row;
}

beforeAll(async () => {
  ({ url, drop } = await createTestDatabase());
  db = await connect();
  wsA = await workspace();
  wsB = await workspace();
  projectA = await newProject(wsA);
  projectB = await newProject(wsB);
});

afterAll(async () => {
  await Promise.all(clients.map((c) => c.end()));
  await drop();
});

describe("form repository", () => {
  it("creates a draft, reads it back and lists it with its project", async () => {
    const id = await make(wsA, projectA, "Sign up");
    const f = await getForm(wsA, db, id);
    expect(f).toMatchObject({
      id,
      name: "Sign up",
      slug: "sign-up",
      status: "draft",
      kind: "form",
      projectId: projectA,
      projectName: "Site",
      questionCount: 0,
      revision: 0,
      draft: empty,
    });
    expect((await listForms(wsA, db)).map((x) => x.id)).toContain(id);
  });

  it("stores a waitlist's kind and lists it; saving the draft keeps it", async () => {
    const r = await createForm(wsA, db, {
      projectId: projectA,
      name: "Waitlist",
      kind: "waitlist",
      draft: empty,
    });
    if (!r.ok) throw new Error(r.error);
    expect((await getForm(wsA, db, r.id))?.kind).toBe("waitlist");
    expect((await listForms(wsA, db)).find((x) => x.id === r.id)?.kind).toBe("waitlist");
    await saveDraft(wsA, db, { id: r.id, revision: 0, name: "Renamed", draft: empty });
    expect((await raw(r.id))?.kind).toBe("waitlist");
  });

  it("refuses a second waitlist in a project and names the first, even in a race", async () => {
    const p = await newProject(wsA);
    const waitlist = (c = db, projectId = p, ws = wsA) =>
      createForm(ws, c, { projectId, name: "Waitlist", kind: "waitlist", draft: empty });
    const conns = await Promise.all([connect(), connect(), connect(), connect()]);
    const results = await Promise.all(conns.map((c) => waitlist(c)));
    const made = results.filter((r) => r.ok);
    expect(made).toHaveLength(1);
    const id = made[0]?.id;
    for (const r of results.filter((r) => !r.ok)) {
      expect(r).toEqual({ ok: false, error: "waitlist_exists", id });
    }
    // Forms are not limited, and other projects and workspaces have their own.
    await make(wsA, p, "Waitlist");
    expect((await waitlist(db, await newProject(wsA))).ok).toBe(true);
    expect((await waitlist(db, await newProject(wsB), wsB)).ok).toBe(true);
    // Another workspace learns nothing about it.
    expect(await waitlist(db, p, wsB)).toEqual({ ok: false, error: "project_not_found" });
    // Deleting it makes room for a new one.
    if (!id) throw new Error("no waitlist");
    await deleteForm(wsA, db, key, id);
    expect((await waitlist()).ok).toBe(true);
  });

  it("numbers slugs within a project and reuses them in another", async () => {
    const p = await newProject(wsA);
    const ids = [
      await make(wsA, p, "Poll"),
      await make(wsA, p, "Poll"),
      await make(wsA, p, "Poll"),
    ];
    const slugs = await Promise.all(ids.map(async (id) => (await getForm(wsA, db, id))?.slug));
    expect(slugs).toEqual(["poll", "poll-2", "poll-3"]);
    const other = await newProject(wsA);
    expect((await getForm(wsA, db, await make(wsA, other, "Poll")))?.slug).toBe("poll");
  });

  it("gives distinct slugs to creates racing in one project", async () => {
    const p = await newProject(wsA);
    const conns = await Promise.all([connect(), connect(), connect(), connect()]);
    const results = await Promise.all(
      conns.map((c) => createForm(wsA, c, { projectId: p, name: "Race", draft: empty })),
    );
    expect(results.every((r) => r.ok)).toBe(true);
    const slugs = (await listForms(wsA, db)).filter((f) => f.projectId === p).map((f) => f.slug);
    expect(new Set(slugs).size).toBe(4);
  });

  it("saves with the current revision, then refuses the stale one", async () => {
    const id = await make(wsA, projectA);
    expect(
      await saveDraft(wsA, db, { id, revision: 0, name: "Renamed", draft: withQuestion }),
    ).toEqual({
      ok: true,
      revision: 1,
    });
    const stale = await saveDraft(wsA, db, { id, revision: 0, name: "Old tab", draft: empty });
    expect(stale).toEqual({ ok: false, error: "conflict" });
    const f = await getForm(wsA, db, id);
    expect(f).toMatchObject({
      name: "Renamed",
      revision: 1,
      draft: withQuestion,
      questionCount: 1,
    });
  });

  it("two saves from the same revision at once: one wins, one conflicts", async () => {
    const id = await make(wsA, projectA);
    const [c1, c2] = await Promise.all([connect(), connect()]);
    const results = await Promise.all([
      saveDraft(wsA, c1, { id, revision: 0, name: "One", draft: empty }),
      saveDraft(wsA, c2, { id, revision: 0, name: "Two", draft: withQuestion }),
    ]);
    expect(results.filter((r) => r.ok)).toEqual([{ ok: true, revision: 1 }]);
    expect(results.filter((r) => !r.ok)).toEqual([{ ok: false, error: "conflict" }]);
  });

  it("deletes, then the id is not found", async () => {
    const id = await make(wsA, projectA);
    expect(await deleteForm(wsA, db, key, id)).toEqual({ ok: true, jobIds: [] });
    expect(await getForm(wsA, db, id)).toBeNull();
    expect(await deleteForm(wsA, db, key, id)).toEqual({ ok: false, error: "not_found" });
    expect(await saveDraft(wsA, db, { id, revision: 0, name: "x", draft: empty })).toEqual({
      ok: false,
      error: "not_found",
    });
  });

  it("deleting the project or the workspace deletes its forms", async () => {
    const p = await newProject(wsA);
    const id = await make(wsA, p);
    await deleteProject(wsA, db, key, p);
    expect(await raw(id)).toBeUndefined();

    const ws = await workspace();
    const wp = await newProject(ws);
    const wid = await make(ws, wp);
    await deleteWorkspace(ws, db, key);
    expect(await raw(wid)).toBeUndefined();
  });

  it("database refuses a bad slug, name, kind or non-object draft", async () => {
    const base = {
      workspaceId: wsA,
      projectId: projectA,
      name: "X",
      slug: "ok",
      draftSchema: empty,
    };
    for (const bad of [
      { slug: "Bad" },
      { slug: "a--b" },
      { slug: "" },
      { name: "" },
      { name: "x".repeat(61) },
      { kind: "survey" as "form" },
      { draftSchema: [] },
      { draftRevision: -1 },
    ]) {
      await expect(db.insert(form).values({ id: uuidv7(), ...base, ...bad })).rejects.toThrow();
    }
  });
});

// AGENTS.md: each tenant table proves workspace A cannot read or write B's rows.
describe("form isolation between workspaces", () => {
  it("A does not see B's forms in a list", async () => {
    const theirs = await make(wsB, projectB);
    expect((await listForms(wsA, db)).map((f) => f.id)).not.toContain(theirs);
  });

  it("A gets not found reading, saving or deleting B's form, and B's row is unchanged", async () => {
    const theirs = await make(wsB, projectB, "B's form");
    const before = await raw(theirs);
    expect(await getForm(wsA, db, theirs)).toBeNull();
    expect(
      await saveDraft(wsA, db, { id: theirs, revision: 0, name: "Taken", draft: withQuestion }),
    ).toEqual({ ok: false, error: "not_found" });
    expect(await deleteForm(wsA, db, key, theirs)).toEqual({ ok: false, error: "not_found" });
    expect(await raw(theirs)).toEqual(before);
  });

  it("A cannot create a form in B's project", async () => {
    expect(
      await createForm(wsA, db, { projectId: projectB, name: "Sneaky", draft: empty }),
    ).toEqual({
      ok: false,
      error: "project_not_found",
    });
    expect((await listForms(wsB, db)).map((f) => f.name)).not.toContain("Sneaky");
  });

  it("the database refuses a form row pointing at another workspace's project", async () => {
    await expect(
      db.insert(form).values({
        id: uuidv7(),
        workspaceId: wsA,
        projectId: projectB,
        name: "Direct",
        slug: "direct",
        draftSchema: empty,
      }),
    ).rejects.toThrow();
  });
});
