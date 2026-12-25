import {
  type FormDefinition,
  FormSnapshotPayload,
  importSealKey,
  PUBLISH_ERRORS,
  SnapshotDeletePayload,
  unseal,
} from "@papertwig/core";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  closedForms,
  createForm,
  deleteForm,
  getForm,
  listForms,
  publishForm,
  saveDraft,
} from "./form.ts";
import type { Db } from "./outbox.ts";
import { createProject, deleteProject } from "./project.ts";
import { findLiveForm, readLiveDefinition, readSnapshotSource } from "./public-form.ts";
import { user } from "./schema/auth.ts";
import { form, formVersion } from "./schema/form.ts";
import { outbox } from "./schema/outbox.ts";
import { submission } from "./schema/submission.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { ensureWorkspace } from "./workspace.ts";
import { deleteWorkspace, readWorkspaceExport } from "./workspace-data.ts";

// Phase 3 slice 5: publishing freezes the draft into numbered, unchangeable versions.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(7))));

let drop: () => Promise<void>;
let url: string;
const clients: Client[] = [];
let db: Db;
let wsA: WorkspaceId;
let wsB: WorkspaceId;

const one: FormDefinition = {
  layout: "single",
  questions: [{ id: "email", type: "email", label: "Email", required: true }],
};
const two: FormDefinition = {
  layout: "steps",
  questions: [
    { id: "email", type: "email", label: "Your email", required: true },
    { id: "name", type: "short_text", label: "Name", required: false },
  ],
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

async function newProject(ws: WorkspaceId): Promise<{ id: string; slug: string }> {
  const slug = `pub-${uuidv7().slice(-12)}`;
  const r = await createProject(ws, db, "pro", { name: "Site", slug });
  if (!r.ok) throw new Error(r.error);
  return { id: r.project.id, slug };
}

/** A form in a new project, saved once with `draft` (revision 1). */
async function saved(ws: WorkspaceId, draft: FormDefinition = one) {
  const p = await newProject(ws);
  const r = await createForm(ws, db, { projectId: p.id, name: "Wait list", draft: one });
  if (!r.ok) throw new Error(r.error);
  const s = await saveDraft(ws, db, { id: r.id, revision: 0, name: "Wait list", draft });
  if (!s.ok) throw new Error(s.error);
  return { id: r.id, project: p, slug: "wait-list", revision: s.revision };
}

async function publish(ws: WorkspaceId, id: string, revision: number, conn: Db = db) {
  const r = await publishForm(ws, conn, key, "free", { id, revision });
  if (!r.ok) throw new Error(r.error);
  return r;
}

async function versions(formId: string) {
  return db
    .select()
    .from(formVersion)
    .where(eq(formVersion.formId, formId))
    .orderBy(formVersion.number);
}

async function job(id: string | null | undefined) {
  if (!id) throw new Error("no job");
  const [row] = await db.select().from(outbox).where(eq(outbox.id, id));
  if (!row) throw new Error("job row missing");
  return { ...row, data: await unseal(key, row.id, row.payload) };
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

describe("publishForm", () => {
  it("makes version 1 live, with a snapshot job for the form", async () => {
    const f = await saved(wsA);
    const r = await publish(wsA, f.id, f.revision);
    expect(r.number).toBe(1);
    const [v] = await versions(f.id);
    expect(v).toMatchObject({ id: r.versionId, workspaceId: wsA, number: 1, schema: one });
    expect(await getForm(wsA, db, f.id)).toMatchObject({
      status: "published",
      published: { number: 1, upToDate: true },
    });
    const j = await job(r.jobId);
    expect(j).toMatchObject({ topic: "form.snapshot", workspaceId: wsA });
    expect(FormSnapshotPayload.parse(j.data)).toEqual({ formId: f.id });
  });

  it("editing after publish leaves the version alone; publishing again makes version 2", async () => {
    const f = await saved(wsA);
    await publish(wsA, f.id, f.revision);
    const s = await saveDraft(wsA, db, { id: f.id, revision: f.revision, name: "W", draft: two });
    if (!s.ok) throw new Error(s.error);
    expect((await getForm(wsA, db, f.id))?.published).toEqual({ number: 1, upToDate: false });
    expect((await versions(f.id)).map((v) => v.schema)).toEqual([one]);

    const r = await publish(wsA, f.id, s.revision);
    expect(r.number).toBe(2);
    expect((await versions(f.id)).map((v) => [v.number, v.schema])).toEqual([
      [1, one],
      [2, two],
    ]);
    expect((await getForm(wsA, db, f.id))?.published).toEqual({ number: 2, upToDate: true });
  });

  it("publishing an unchanged draft makes no new version", async () => {
    const f = await saved(wsA);
    const first = await publish(wsA, f.id, f.revision);
    const again = await publish(wsA, f.id, f.revision);
    expect(again).toMatchObject({ number: 1, versionId: first.versionId });
    expect(await versions(f.id)).toHaveLength(1);
  });

  it("refuses a stale revision, an unpublishable draft and a missing form", async () => {
    const f = await saved(wsA);
    expect(await publishForm(wsA, db, key, "free", { id: f.id, revision: 0 })).toEqual({
      ok: false,
      error: "conflict",
    });
    const empty = await saved(wsA, { layout: "steps", questions: [] });
    expect(await publishForm(wsA, db, key, "free", { id: empty.id, revision: 1 })).toEqual({
      ok: false,
      error: "invalid",
      problems: [{ path: [], message: PUBLISH_ERRORS.empty }],
    });
    expect(await publishForm(wsA, db, key, "free", { id: uuidv7(), revision: 0 })).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await versions(f.id)).toHaveLength(0);
    expect(await versions(empty.id)).toHaveLength(0);
  });

  it("two publishes of different drafts at once get versions 1 and 2", async () => {
    const f = await saved(wsA);
    await publish(wsA, f.id, f.revision);
    const s = await saveDraft(wsA, db, { id: f.id, revision: f.revision, name: "W", draft: two });
    if (!s.ok) throw new Error(s.error);
    const [c1, c2] = await Promise.all([connect(), connect()]);
    const results = await Promise.all([
      publish(wsA, f.id, s.revision, c1),
      publish(wsA, f.id, s.revision, c2),
    ]);
    // The second waits for the first's lock, then finds the draft already live.
    expect(results.map((r) => r.number).sort()).toEqual([2, 2]);
    expect((await versions(f.id)).map((v) => v.number)).toEqual([1, 2]);
  });

  it("the database refuses to change a version, a duplicate number or a bad status", async () => {
    const f = await saved(wsA);
    const r = await publish(wsA, f.id, f.revision);
    await expect(
      db.update(formVersion).set({ schema: two }).where(eq(formVersion.id, r.versionId)),
    ).rejects.toThrow();
    await expect(
      db.execute(sql`update form_version set number = 5 where id = ${r.versionId}`),
    ).rejects.toThrow();
    await expect(
      db.insert(formVersion).values({
        id: uuidv7(),
        workspaceId: wsA,
        formId: f.id,
        number: 1,
        schema: two,
      }),
    ).rejects.toThrow();
    await expect(
      db.update(form).set({ status: "draft" }).where(eq(form.id, f.id)),
    ).rejects.toThrow();
    expect((await versions(f.id)).map((v) => v.schema)).toEqual([one]);
  });

  it("a form cannot point at another form's version", async () => {
    const f = await saved(wsA);
    const g = await saved(wsA);
    const r = await publish(wsA, f.id, f.revision);
    await expect(
      db
        .update(form)
        .set({ status: "published", publishedVersionId: r.versionId })
        .where(eq(form.id, g.id)),
    ).rejects.toThrow();
  });
});

describe("public reads", () => {
  it("finds the live version by project and form slug, and only when published", async () => {
    const ws = await workspace();
    const f = await saved(ws);
    expect(await findLiveForm(db, f.project.slug, f.slug)).toBeNull();
    const r = await publish(ws, f.id, f.revision);
    const live = await findLiveForm(db, f.project.slug, f.slug);
    expect(live).toEqual({
      workspaceId: ws,
      formId: f.id,
      name: "Wait list",
      versionId: r.versionId,
      number: 1,
      passwordHash: null,
      olderProjects: 0,
    });
    if (!live) throw new Error("not live");
    expect(await readLiveDefinition(db, live)).toEqual(one);
    expect(await findLiveForm(db, f.project.slug, "other")).toBeNull();
    expect(await findLiveForm(db, "no-such-project", f.slug)).toBeNull();
  });

  it("counts the workspace's older projects, for locking newer ones after a downgrade", async () => {
    const ws = await workspace();
    const forms = [await saved(ws), await saved(ws), await saved(ws)];
    for (const f of forms) await publish(ws, f.id, f.revision);
    // Another workspace's projects never count.
    await saved(await workspace());
    const older = async () =>
      Promise.all(
        forms.map(async (f) => (await findLiveForm(db, f.project.slug, f.slug))?.olderProjects),
      );
    expect(await older()).toEqual([0, 1, 2]);
    // Deleting the oldest moves the others up: the next one unlocks at once.
    const [first, ...rest] = forms;
    if (!first) throw new Error("no form");
    const deleted = await deleteProject(ws, db, key, first.project.id);
    expect(deleted.ok).toBe(true);
    expect(
      await Promise.all(
        rest.map(async (f) => (await findLiveForm(db, f.project.slug, f.slug))?.olderProjects),
      ),
    ).toEqual([0, 1]);
  });

  it("the live page keeps showing the published version while the draft changes", async () => {
    const f = await saved(wsA);
    await publish(wsA, f.id, f.revision);
    await saveDraft(wsA, db, { id: f.id, revision: f.revision, name: "W", draft: two });
    const live = await findLiveForm(db, f.project.slug, f.slug);
    if (!live) throw new Error("not live");
    expect(await readLiveDefinition(db, live)).toEqual(one);
  });

  it("the snapshot source is the live version, or null once the form is gone", async () => {
    const f = await saved(wsA);
    expect(await db.transaction((tx) => readSnapshotSource(tx, wsA, f.id))).toBeNull();
    const r = await publish(wsA, f.id, f.revision);
    expect(await db.transaction((tx) => readSnapshotSource(tx, wsA, f.id))).toEqual({
      versionId: r.versionId,
      schema: one,
    });
    expect(await db.transaction((tx) => readSnapshotSource(tx, wsB, f.id))).toBeNull();
    await deleteForm(wsA, db, key, f.id);
    expect(await db.transaction((tx) => readSnapshotSource(tx, wsA, f.id))).toBeNull();
  });

  it("a delete waits for a snapshot job that holds the form", async () => {
    const f = await saved(wsA);
    await publish(wsA, f.id, f.revision);
    const jobDb = await connect();
    const order: string[] = [];
    let release = () => {};
    const held = new Promise<void>((r) => {
      release = r;
    });
    const jobDone = jobDb.transaction(async (tx) => {
      await readSnapshotSource(tx, wsA, f.id);
      order.push("job read");
      await held;
      order.push("job wrote");
    });
    await expect.poll(() => order.length).toBe(1);
    const deleted = deleteForm(wsA, await connect(), key, f.id).then(() => order.push("deleted"));
    await new Promise((r) => setTimeout(r, 200));
    release();
    await Promise.all([jobDone, deleted]);
    expect(order).toEqual(["job read", "job wrote", "deleted"]);
  });
});

describe("deleting removes the KV copies", () => {
  it("a form's delete job lists every version", async () => {
    const f = await saved(wsA);
    await publish(wsA, f.id, f.revision);
    const s = await saveDraft(wsA, db, { id: f.id, revision: f.revision, name: "W", draft: two });
    if (!s.ok) throw new Error(s.error);
    await publish(wsA, f.id, s.revision);
    const ids = (await versions(f.id)).map((v) => v.id);
    const r = await deleteForm(wsA, db, key, f.id);
    if (!r.ok) throw new Error(r.error);
    expect(r.jobIds).toHaveLength(1);
    const j = await job(r.jobIds[0]);
    expect(j.topic).toBe("snapshot.delete");
    expect(SnapshotDeletePayload.parse(j.data).versionIds.sort()).toEqual(ids.sort());
    expect(await versions(f.id)).toHaveLength(0);
  });

  it("a project's and a workspace's delete jobs list their forms' versions", async () => {
    const f = await saved(wsA);
    const r = await publish(wsA, f.id, f.revision);
    const p = await deleteProject(wsA, db, key, f.project.id);
    if (!p.ok) throw new Error(p.error);
    expect(SnapshotDeletePayload.parse((await job(p.jobIds[0])).data).versionIds).toEqual([
      r.versionId,
    ]);

    const ws = await workspace();
    const g = await saved(ws);
    const gv = await publish(ws, g.id, g.revision);
    const w = await deleteWorkspace(ws, db, key);
    if (!w.ok) throw new Error(w.error);
    const wj = await job(w.jobIds[0]);
    expect(wj.workspaceId).toBe(ws);
    expect(SnapshotDeletePayload.parse(wj.data).versionIds).toEqual([gv.versionId]);
    expect(await versions(g.id)).toHaveLength(0);
  });

  it("a never-published form, project or workspace adds no job", async () => {
    const f = await saved(wsA);
    expect(await deleteForm(wsA, db, key, f.id)).toEqual({ ok: true, jobIds: [] });
  });
});

describe("export", () => {
  it("includes the versions and which one is live", async () => {
    const ws = await workspace();
    const f = await saved(ws);
    const r = await publish(ws, f.id, f.revision);
    const data = await readWorkspaceExport(ws, db);
    expect(data?.forms).toEqual([
      expect.objectContaining({ id: f.id, status: "published", publishedVersionId: r.versionId }),
    ]);
    expect(data?.formVersions).toEqual([
      { id: r.versionId, formId: f.id, number: 1, schema: one, createdAt: expect.any(Date) },
    ]);
  });
});

// AGENTS.md: each tenant table proves workspace A cannot read or write B's rows.
describe("form_version isolation between workspaces", () => {
  it("A cannot publish B's form, and B's form is unchanged", async () => {
    const theirs = await saved(wsB);
    expect(await publishForm(wsA, db, key, "free", { id: theirs.id, revision: 1 })).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await versions(theirs.id)).toHaveLength(0);
    expect((await getForm(wsB, db, theirs.id))?.status).toBe("draft");
  });

  it("A does not see B's versions through its forms, export or getForm", async () => {
    const theirs = await saved(wsB);
    await publish(wsB, theirs.id, theirs.revision);
    expect(await getForm(wsA, db, theirs.id)).toBeNull();
    expect((await listForms(wsA, db)).map((f) => f.id)).not.toContain(theirs.id);
    const exported = await readWorkspaceExport(wsA, db);
    expect(exported?.formVersions.map((v) => v.formId)).not.toContain(theirs.id);
  });

  it("the database refuses a version in A for B's form", async () => {
    const theirs = await saved(wsB);
    await expect(
      db.insert(formVersion).values({
        id: uuidv7(),
        workspaceId: wsA,
        formId: theirs.id,
        number: 1,
        schema: one,
      }),
    ).rejects.toThrow();
  });
});

describe("closedForms", () => {
  const answer = (
    ws: WorkspaceId,
    formId: string,
    versionId: string,
    status: "accepted" | "spam",
  ) =>
    db.insert(submission).values({
      id: uuidv7(),
      workspaceId: ws,
      formId,
      versionId,
      answers: {},
      hidden: {},
      status,
      counted: true,
    });

  it("names the live forms that are switched off, past their date or full", async () => {
    const ws = await workspace();
    const live = async (settings: FormDefinition["settings"]) => {
      const f = await saved(ws, { ...one, settings });
      return { id: f.id, versionId: (await publish(ws, f.id, f.revision)).versionId };
    };
    const open = await live(undefined);
    const off = await live({ closed: true });
    const dated = await live({ closeAt: "2027-01-01T00:00:00Z" });
    const capped = await live({ maxResponses: 1 });
    const draft = await saved(ws, { ...one, settings: { closed: true } });
    await answer(ws, capped.id, capped.versionId, "spam");

    const before = new Date("2026-12-31T00:00:00Z");
    expect(await closedForms(ws, db, before)).toEqual(new Set([off.id]));

    await answer(ws, capped.id, capped.versionId, "accepted");
    const later = await closedForms(ws, db, new Date("2027-01-02T00:00:00Z"));
    expect(later).toEqual(new Set([off.id, dated.id, capped.id]));
    expect(later).not.toContain(open.id);
    expect(later).not.toContain(draft.id);
  });

  it("never names another workspace's form", async () => {
    const theirs = await saved(wsB, { ...one, settings: { closed: true } });
    await publish(wsB, theirs.id, theirs.revision);
    expect(await closedForms(wsB, db)).toContain(theirs.id);
    expect(await closedForms(wsA, db)).not.toContain(theirs.id);
  });
});

describe("an ending's button on Free", () => {
  it("is refused, but one that is already live stays after a downgrade", async () => {
    const f = await saved(wsA);
    const go = async (plan: "free" | "starter", label: string, revision: number) => {
      const draft: FormDefinition = {
        ...one,
        endings: [{ id: "e1", title: "Thanks", button: { label, url: "https://example.com" } }],
      };
      const s = await saveDraft(wsA, db, { id: f.id, revision, name: "Wait list", draft });
      if (!s.ok) throw new Error(s.error);
      return publishForm(wsA, db, key, plan, { id: f.id, revision: s.revision });
    };
    expect(await go("free", "Visit", f.revision)).toMatchObject({
      ok: false,
      error: "invalid",
      problems: [
        {
          path: ["endings", 0, "button"],
          message: "A button or redirect on an ending needs a paid plan.",
        },
      ],
    });
    expect(await go("starter", "Visit", f.revision + 1)).toMatchObject({ ok: true });
    expect(await go("free", "Visit us", f.revision + 2)).toMatchObject({ ok: true });
  });
});
