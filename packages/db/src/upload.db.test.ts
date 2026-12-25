import { FilesDeletePayload, type FormDefinition, importSealKey, unseal } from "@papertwig/core";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createForm, deleteForm, PICTURE_GONE, publishForm, saveDraft } from "./form.ts";
import type { Db } from "./outbox.ts";
import { createProject, deleteProject } from "./project.ts";
import { findLiveForm } from "./public-form.ts";
import { storeSubmission } from "./public-submission.ts";
import {
  findServedFile,
  insertUpload,
  type NewUpload,
  sweepUnattachedUploads,
} from "./public-upload.ts";
import { user } from "./schema/auth.ts";
import { outbox } from "./schema/outbox.ts";
import { upload } from "./schema/upload.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { addPicture, findUploadForLink } from "./upload.ts";
import { ensureWorkspace } from "./workspace.ts";
import { deleteWorkspace } from "./workspace-data.ts";

// Phase 3 slice 6: uploads are counted against the workspace's storage, reachable only
// through their own workspace or their own project's host, and cleaned up.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(7))));
const GB = 1024 ** 3;

let drop: () => Promise<void>;
let url: string;
const clients: Client[] = [];
let db: Db;
let wsA: WorkspaceId;
let wsB: WorkspaceId;

const def: FormDefinition = {
  layout: "single",
  questions: [
    {
      id: "cv",
      type: "file_upload",
      label: "CV",
      required: false,
      maxFiles: 2,
      maxFileBytes: 1024,
      kinds: ["pdf"],
    },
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

/** A published form in a new project. */
async function liveForm(ws: WorkspaceId) {
  const slug = `up-${uuidv7().slice(-12)}`;
  const p = await createProject(ws, db, "pro", { name: "Site", slug });
  if (!p.ok) throw new Error(p.error);
  const f = await createForm(ws, db, { projectId: p.project.id, name: "Apply", draft: def });
  if (!f.ok) throw new Error(f.error);
  const r = await publishForm(ws, db, key, "free", { id: f.id, revision: 0 });
  if (!r.ok) throw new Error(r.error);
  return { id: f.id, projectId: p.project.id, projectSlug: slug, versionId: r.versionId };
}

const answer = (formId: string, size = 100): NewUpload => ({
  id: uuidv7(),
  formId,
  purpose: "answer",
  questionId: "cv",
  name: "cv.pdf",
  size,
  contentType: "application/pdf",
});

async function rows(formId: string) {
  return db.select().from(upload).where(eq(upload.formId, formId));
}

async function age(id: string, hours: number) {
  await db
    .update(upload)
    .set({ createdAt: sql`now() - make_interval(hours => ${hours})` })
    .where(eq(upload.id, id));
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

describe("insertUpload", () => {
  it("records an answer file in the form's workspace", async () => {
    const f = await liveForm(wsA);
    const a = answer(f.id);
    expect(await insertUpload(db, wsA, a, GB)).toEqual({ ok: true });
    expect(await rows(f.id)).toMatchObject([
      { id: a.id, workspaceId: wsA, purpose: "answer", questionId: "cv", submissionId: null },
    ]);
  });

  it("refuses a file that would go over the workspace's storage", async () => {
    const ws = await workspace();
    const f = await liveForm(ws);
    expect(await insertUpload(db, ws, answer(f.id, 600), 1000)).toEqual({ ok: true });
    expect(await insertUpload(db, ws, answer(f.id, 401), 1000)).toEqual({
      ok: false,
      error: "over_storage",
    });
    expect(await insertUpload(db, ws, answer(f.id, 400), 1000)).toEqual({ ok: true });
    // Another workspace's files do not count.
    const g = await liveForm(wsB);
    expect(await insertUpload(db, wsB, answer(g.id, 1000), 1000)).toEqual({ ok: true });
  });

  it("lets only one of two uploads arriving together take the last free space", async () => {
    const ws = await workspace();
    const f = await liveForm(ws);
    const conns = await Promise.all(Array.from({ length: 6 }, connect));
    const results = await Promise.all(
      conns.map((c) => insertUpload(c, ws, answer(f.id, 600), 1000)),
    );
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(await rows(f.id)).toHaveLength(1);
  });

  it("cannot put a file in another workspace's form", async () => {
    const f = await liveForm(wsB);
    expect(await insertUpload(db, wsA, answer(f.id), GB)).toEqual({
      ok: false,
      error: "form_not_found",
    });
    expect(await rows(f.id)).toHaveLength(0);
  });

  it("the database refuses rows that break the rules", async () => {
    const f = await liveForm(wsA);
    const bad: Partial<NewUpload>[] = [
      { size: 0 },
      { questionId: null },
      { purpose: "picture" }, // a picture with a question id
      { name: "" },
      { name: "x".repeat(121) },
    ];
    for (const change of bad) {
      await expect(insertUpload(db, wsA, { ...answer(f.id), ...change }, GB)).rejects.toThrow();
    }
  });
});

describe("pictures and links (dashboard)", () => {
  it("adds a picture to the workspace's own form only", async () => {
    const f = await liveForm(wsA);
    const id = uuidv7();
    const pic = { id, formId: f.id, name: "cat.png", size: 10, contentType: "image/png" };
    expect(await addPicture(wsA, db, pic, GB)).toEqual({ ok: true });
    expect(await addPicture(wsB, db, { ...pic, id: uuidv7() }, GB)).toEqual({
      ok: false,
      error: "form_not_found",
    });
    expect(await rows(f.id)).toMatchObject([{ id, purpose: "picture", questionId: null }]);
  });

  it("finds an upload for a link only in its own workspace", async () => {
    const f = await liveForm(wsA);
    const a = answer(f.id);
    await insertUpload(db, wsA, a, GB);
    expect(await findUploadForLink(wsA, db, a.id)).toEqual({
      id: a.id,
      projectSlug: f.projectSlug,
    });
    expect(await findUploadForLink(wsB, db, a.id)).toBeNull();
  });
});

describe("findServedFile (pages)", () => {
  it("finds a file only on its own project's host", async () => {
    const f = await liveForm(wsA);
    const other = await liveForm(wsA);
    const b = await liveForm(wsB);
    const a = answer(f.id);
    await insertUpload(db, wsA, a, GB);
    expect(await findServedFile(db, f.projectSlug, a.id)).toMatchObject({
      id: a.id,
      workspaceId: wsA,
      purpose: "answer",
      contentType: "application/pdf",
    });
    expect(await findServedFile(db, other.projectSlug, a.id)).toBeNull();
    expect(await findServedFile(db, b.projectSlug, a.id)).toBeNull();
    expect(await findServedFile(db, f.projectSlug, uuidv7())).toBeNull();
    // The live form, as the upload route resolves it, names this workspace.
    expect((await findLiveForm(db, f.projectSlug, "apply"))?.workspaceId).toBe(wsA);
  });
});

describe("sweepUnattachedUploads", () => {
  it("deletes only answer files left unattached for longer than the limit", async () => {
    const f = await liveForm(wsA);
    const old = answer(f.id);
    const fresh = answer(f.id);
    const attached = answer(f.id);
    const picture = { ...answer(f.id), purpose: "picture" as const, questionId: null };
    for (const u of [old, fresh, attached, picture]) await insertUpload(db, wsA, u, GB);
    const stored = await storeSubmission(db, wsA, {
      formId: f.id,
      versionId: f.versionId,
      idempotencyKey: uuidv7(),
      answers: { cv: [attached.id] },
      hidden: {},
      variables: {},
      spam: false,
      uploads: [{ questionId: "cv", ids: [attached.id] }],
      responsesLimit: 1000,
      submissionFileBytes: GB,
      now: new Date(),
    });
    expect(stored).toMatchObject({ ok: true, duplicate: false });
    for (const u of [old, attached, picture]) await age(u.id, 25);

    const removed: string[] = [];
    const swept = await sweepUnattachedUploads(db, 24 * 3600_000, 1000, async (r) => {
      removed.push(...r.map((x) => x.id));
    });
    expect(swept.map((s) => s.id)).toContain(old.id);
    expect(removed).toEqual(swept.map((s) => s.id));
    const left = (await rows(f.id)).map((r) => r.id).sort();
    expect(left).toEqual([fresh.id, attached.id, picture.id].sort());
  });

  it("keeps the rows when deleting the files fails", async () => {
    const f = await liveForm(wsA);
    const old = answer(f.id);
    await insertUpload(db, wsA, old, GB);
    await age(old.id, 25);
    await expect(
      sweepUnattachedUploads(db, 24 * 3600_000, 1000, async () => {
        throw new Error("R2 down");
      }),
    ).rejects.toThrow("R2 down");
    expect(await rows(f.id)).toHaveLength(1);
  });
});

describe("deleting forms removes their files", () => {
  async function filesJob(ids: string[]) {
    const all = await db.select().from(outbox);
    const jobs = all.filter((j) => ids.includes(j.id) && j.topic === "files.delete");
    return Promise.all(
      jobs.map(async (j) => ({
        workspaceId: j.workspaceId,
        ...FilesDeletePayload.parse(await unseal(key, j.id, j.payload)),
      })),
    );
  }

  it("a form's delete adds a files.delete job, and its rows go", async () => {
    const f = await liveForm(wsA);
    await insertUpload(db, wsA, answer(f.id), GB);
    const r = await deleteForm(wsA, db, key, f.id);
    if (!r.ok) throw new Error(r.error);
    expect(await filesJob(r.jobIds)).toEqual([
      { workspaceId: wsA, formIds: [f.id], projectIds: [], avatars: [] },
    ]);
    expect(await rows(f.id)).toHaveLength(0);
  });

  it("a project's and a workspace's deletes list only forms with files", async () => {
    const ws = await workspace();
    const withFiles = await liveForm(ws);
    await insertUpload(db, ws, answer(withFiles.id), GB);
    const p = await deleteProject(ws, db, key, withFiles.projectId);
    if (!p.ok) throw new Error(p.error);
    expect(await filesJob(p.jobIds)).toEqual([
      { workspaceId: ws, formIds: [withFiles.id], projectIds: [], avatars: [] },
    ]);

    const a = await liveForm(ws);
    await liveForm(ws); // no files
    await insertUpload(db, ws, answer(a.id), GB);
    const w = await deleteWorkspace(ws, db, key);
    if (!w.ok) throw new Error(w.error);
    expect(await filesJob(w.jobIds)).toEqual([
      { workspaceId: ws, formIds: [a.id], projectIds: [], avatars: [] },
    ]);
    expect(await rows(a.id)).toHaveLength(0);
  });

  it("a form without files adds no files.delete job", async () => {
    const f = await liveForm(wsA);
    const r = await deleteForm(wsA, db, key, f.id);
    if (!r.ok) throw new Error(r.error);
    expect(await filesJob(r.jobIds)).toEqual([]);
  });

  it("another workspace cannot delete a form's files", async () => {
    const f = await liveForm(wsA);
    await insertUpload(db, wsA, answer(f.id), GB);
    expect(await deleteForm(wsB, db, key, f.id)).toEqual({ ok: false, error: "not_found" });
    expect(await deleteProject(wsB, db, key, f.projectId)).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await rows(f.id)).toHaveLength(1);
  });
});

describe("publishing a picture choice", () => {
  const withPicture = (imageId: string | undefined): FormDefinition => ({
    layout: "single",
    questions: [
      {
        id: "pick",
        type: "picture_choice",
        label: "Pick",
        required: false,
        multiple: false,
        options: [{ id: "a", label: "A", ...(imageId ? { imageId } : {}) }],
      },
    ],
  });

  async function publishWith(ws: WorkspaceId, formId: string, imageId: string | undefined) {
    const s = await saveDraft(ws, db, {
      id: formId,
      revision: await revision(formId),
      name: "Apply",
      draft: withPicture(imageId),
    });
    if (!s.ok) throw new Error(s.error);
    return publishForm(ws, db, key, "free", { id: formId, revision: s.revision });
  }

  async function revision(formId: string) {
    const r = await db.execute(sql`select draft_revision from form where id = ${formId}`);
    return Number((r.rows[0] as { draft_revision: number }).draft_revision);
  }

  async function picture(ws: WorkspaceId, formId: string) {
    const id = uuidv7();
    const r = await addPicture(
      ws,
      db,
      { id, formId, name: "a.png", size: 10, contentType: "image/png" },
      GB,
    );
    if (!r.ok) throw new Error(r.error);
    return id;
  }

  it("publishes when every picture was uploaded to this form", async () => {
    const f = await liveForm(wsA);
    const r = await publishWith(wsA, f.id, await picture(wsA, f.id));
    expect(r.ok).toBe(true);
  });

  it("refuses an option without a picture, or with one from another form or workspace", async () => {
    const f = await liveForm(wsA);
    const otherForm = await liveForm(wsA);
    const otherWs = await liveForm(wsB);
    const path = ["questions", 0, "options", 0, "imageId"];
    expect(await publishWith(wsA, f.id, undefined)).toMatchObject({
      ok: false,
      error: "invalid",
      problems: [{ path }],
    });
    for (const imageId of [
      await picture(wsA, otherForm.id),
      await picture(wsB, otherWs.id),
      uuidv7(),
    ]) {
      expect(await publishWith(wsA, f.id, imageId)).toEqual({
        ok: false,
        error: "invalid",
        problems: [{ path, message: PICTURE_GONE }],
      });
    }
    // An answer file is not a picture either.
    const a = answer(f.id);
    await insertUpload(db, wsA, a, GB);
    expect((await publishWith(wsA, f.id, a.id)).ok).toBe(false);
  });

  it("checks ending covers the same way (builder refresh)", async () => {
    const f = await liveForm(wsA);
    const own = await picture(wsA, f.id);
    const other = await picture(wsB, (await liveForm(wsB)).id);
    const publishCover = async (imageId: string) => {
      const s = await saveDraft(wsA, db, {
        id: f.id,
        revision: await revision(f.id),
        name: "Apply",
        draft: { ...withPicture(own), endings: [{ id: "e1", title: "Thanks", imageId }] },
      });
      if (!s.ok) throw new Error(s.error);
      return publishForm(wsA, db, key, "free", { id: f.id, revision: s.revision });
    };
    expect(await publishCover(other)).toEqual({
      ok: false,
      error: "invalid",
      problems: [{ path: ["endings", 0, "imageId"], message: PICTURE_GONE }],
    });
    expect((await publishCover(own)).ok).toBe(true);
  });

  it("checks the pictures on questions' and endings' pages the same way (Phase 10)", async () => {
    const f = await liveForm(wsA);
    const own = await picture(wsA, f.id);
    const other = await picture(wsA, (await liveForm(wsA)).id);
    const publishPages = async (imageId: string) => {
      const def = withPicture(own);
      const page = { picture: { imageId, layout: "split" as const } };
      const s = await saveDraft(wsA, db, {
        id: f.id,
        revision: await revision(f.id),
        name: "Apply",
        draft: {
          ...def,
          questions: def.questions.map((q) => ({ ...q, ...page })),
          endings: [{ id: "e1", title: "Thanks", ...page }],
        },
      });
      if (!s.ok) throw new Error(s.error);
      return publishForm(wsA, db, key, "free", { id: f.id, revision: s.revision });
    };
    expect(await publishPages(other)).toEqual({
      ok: false,
      error: "invalid",
      problems: [
        { path: ["questions", 0, "picture", "imageId"], message: PICTURE_GONE },
        { path: ["endings", 0, "picture", "imageId"], message: PICTURE_GONE },
      ],
    });
    expect((await publishPages(own)).ok).toBe(true);
  });

  it("a logo needs a paid plan, but one that is already live stays after a downgrade", async () => {
    const f = await liveForm(wsA);
    const own = await picture(wsA, f.id);
    const another = await picture(wsA, f.id);
    const publishLogo = async (plan: "free" | "starter", logoId: string, label: string) => {
      const s = await saveDraft(wsA, db, {
        id: f.id,
        revision: await revision(f.id),
        name: "Apply",
        draft: {
          layout: "single",
          questions: [{ id: "name", type: "short_text", label, required: false }],
          settings: { theme: { logoId } },
        },
      });
      if (!s.ok) throw new Error(s.error);
      return publishForm(wsA, db, key, plan, { id: f.id, revision: s.revision });
    };
    const refused = {
      ok: false,
      error: "invalid",
      problems: [{ path: ["settings", "theme", "logoId"], message: "Logo needs a paid plan." }],
    };
    expect(await publishLogo("free", own, "Name")).toEqual(refused);
    expect((await publishLogo("starter", own, "Name")).ok).toBe(true);
    expect((await publishLogo("free", own, "Your name")).ok).toBe(true);
    expect(await publishLogo("free", another, "Your name")).toEqual(refused);
  });
});
