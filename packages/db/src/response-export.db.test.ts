import { type FormDefinition, importSealKey } from "@papertwig/core";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createForm, publishForm, saveDraft } from "./form.ts";
import type { Db } from "./outbox.ts";
import { createProject } from "./project.ts";
import { type NewSubmission, storeSubmission } from "./public-submission.ts";
import { insertUpload } from "./public-upload.ts";
import {
  type ExportCursor,
  findResponseExport,
  readResponseExportBatch,
} from "./response-export.ts";
import { user } from "./schema/auth.ts";
import { submission } from "./schema/submission.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { ensureWorkspace } from "./workspace.ts";

// Phase 5 slice 3: the responses export reads a form's Inbox in batches, oldest first,
// with every response exactly once, its files' names, and nothing of another workspace.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(7))));
const GB = 1024 ** 3;

let drop: () => Promise<void>;
let client: Client;
let db: Db;
let wsA: WorkspaceId;
let wsB: WorkspaceId;

const def: FormDefinition = {
  layout: "single",
  questions: [
    { id: "name", type: "short_text", label: "Name", required: false },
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

async function workspace(): Promise<WorkspaceId> {
  const id = uuidv7();
  await db
    .insert(user)
    .values({ id, name: "Test", email: `${id}@example.test`, emailVerified: true });
  return (await ensureWorkspace(db, id)).id;
}

async function liveForm(ws: WorkspaceId) {
  const slug = `exp-${uuidv7().slice(-12)}`;
  const p = await createProject(ws, db, "pro", { name: "Site", slug });
  if (!p.ok) throw new Error(p.error);
  const f = await createForm(ws, db, { projectId: p.project.id, name: "Apply", draft: def });
  if (!f.ok) throw new Error(f.error);
  const r = await publishForm(ws, db, key, "free", { id: f.id, revision: 0 });
  if (!r.ok) throw new Error(r.error);
  return { ws, id: f.id, versionId: r.versionId };
}

type Live = Awaited<ReturnType<typeof liveForm>>;

async function respond(f: Live, over: Partial<NewSubmission> = {}): Promise<string> {
  const out = await storeSubmission(db, f.ws, {
    formId: f.id,
    versionId: f.versionId,
    idempotencyKey: uuidv7(),
    answers: { name: "Ann" },
    hidden: {},
    variables: {},
    spam: false,
    uploads: [],
    responsesLimit: 100_000,
    submissionFileBytes: 1000,
    now: new Date(),
    ...over,
  });
  if (!out.ok) throw new Error("not stored");
  const [row] = await db
    .select({ id: submission.id })
    .from(submission)
    .where(eq(submission.formId, f.id))
    .orderBy(sql`${submission.createdAt} desc, ${submission.id} desc`)
    .limit(1);
  if (!row) throw new Error("no row");
  return row.id;
}

async function file(f: Live, name: string): Promise<string> {
  const id = uuidv7();
  const r = await insertUpload(
    db,
    f.ws,
    {
      id,
      formId: f.id,
      purpose: "answer",
      questionId: "cv",
      name,
      size: 10,
      contentType: "application/pdf",
    },
    GB,
  );
  if (!r.ok) throw new Error(r.error);
  return id;
}

/** Every batch, as the route reads them. */
async function readAll(ws: WorkspaceId, formId: string, size: number) {
  const out: string[] = [];
  let after: ExportCursor | null = null;
  let batches = 0;
  do {
    const b = await readResponseExportBatch(ws, db, formId, after, size);
    out.push(...b.responses.map((r) => r.id));
    after = b.next;
    batches++;
  } while (after);
  return { ids: out, batches };
}

beforeAll(async () => {
  const t = await createTestDatabase();
  drop = t.drop;
  client = new Client({ connectionString: t.url });
  await client.connect();
  db = drizzle(client);
  wsA = await workspace();
  wsB = await workspace();
});

afterAll(async () => {
  await client.end();
  await drop();
});

describe("findResponseExport", () => {
  it("gives the live version first, then older versions that have responses", async () => {
    const f = await liveForm(wsA);
    await respond(f);
    const v2def: FormDefinition = {
      ...def,
      questions: [{ id: "name", type: "short_text", label: "Full name", required: false }],
    };
    const saved = await saveDraft(wsA, db, { id: f.id, revision: 0, name: "Apply", draft: v2def });
    if (!saved.ok) throw new Error(saved.error);
    const v2 = await publishForm(wsA, db, key, "free", { id: f.id, revision: saved.revision });
    if (!v2.ok) throw new Error(v2.error);
    const out = await findResponseExport(wsA, db, f.id);
    expect(out?.versions.map((v) => v.questions.map((q) => q.label))).toEqual([
      ["Full name"],
      ["Name", "CV"],
    ]);
  });

  it("leaves out an old version only spam or hidden responses used", async () => {
    const f = await liveForm(wsA);
    await respond(f, { spam: true });
    const saved = await saveDraft(wsA, db, {
      id: f.id,
      revision: 0,
      name: "Apply",
      draft: { ...def, questions: def.questions.slice(0, 1) },
    });
    if (!saved.ok) throw new Error(saved.error);
    const v2 = await publishForm(wsA, db, key, "free", { id: f.id, revision: saved.revision });
    if (!v2.ok) throw new Error(v2.error);
    expect((await findResponseExport(wsA, db, f.id))?.versions).toHaveLength(1);
  });

  it("is not found for another workspace's form", async () => {
    const theirs = await liveForm(wsB);
    expect(await findResponseExport(wsA, db, theirs.id)).toBeNull();
  });
});

describe("readResponseExportBatch", () => {
  it("reads every Inbox response once, oldest first, across batches", async () => {
    const f = await liveForm(wsA);
    const ids: string[] = [];
    for (let i = 0; i < 7; i++) ids.push(await respond(f, { answers: { name: `R${i}` } }));
    await respond(f, { spam: true });
    await db.execute(sql`update submission set status = 'over_quota' where id = ${ids[6]}`);
    const all = await readAll(wsA, f.id, 3);
    expect(all.ids).toEqual(ids.slice(0, 6));
    expect(all.batches).toBe(2);
  });

  it("keeps rows with the same time apart by id, to the microsecond", async () => {
    const f = await liveForm(wsA);
    const ids = [await respond(f), await respond(f), await respond(f), await respond(f)];
    // Two pairs share a time that differs from the other pair only in microseconds. The
    // time is part of the key idempotency rows point at; the export does not read them.
    await db.execute(sql`delete from submission_key where form_id = ${f.id}`);
    await db.execute(sql`update submission set created_at = '2026-12-13 09:00:00.000001+00'
      where id in (${ids[0]}, ${ids[1]})`);
    await db.execute(sql`update submission set created_at = '2026-12-13 09:00:00.000002+00'
      where id in (${ids[2]}, ${ids[3]})`);
    const all = await readAll(wsA, f.id, 1);
    expect(all.ids).toEqual(
      [...ids].sort((a, b) => {
        const pair = (id: string) => (id === ids[0] || id === ids[1] ? 0 : 1);
        return pair(a) - pair(b) || a.localeCompare(b);
      }),
    );
    expect(new Set(all.ids).size).toBe(4);
  });

  it("reads each response's variables, and none on one from before they were kept", async () => {
    const f = await liveForm(wsA);
    await respond(f, { variables: { score: 10 }, now: new Date("2026-12-25T10:00:00Z") });
    const old = await respond(f, { now: new Date("2026-12-25T11:00:00Z") });
    await db.execute(sql`update submission set variables = default where id = ${old}`);
    const { responses } = await readResponseExportBatch(wsA, db, f.id, null, 10);
    expect(responses.map((r) => r.variables)).toEqual([{ score: 10 }, {}]);
  });

  it("names each response's own files", async () => {
    const f = await liveForm(wsA);
    const a = await file(f, "a.pdf");
    const b = await file(f, "b.pdf");
    const mine = await respond(f, {
      answers: { cv: [a] },
      uploads: [{ questionId: "cv", ids: [a] }],
    });
    await respond(f, { answers: { cv: [b] }, uploads: [{ questionId: "cv", ids: [b] }] });
    const { responses } = await readResponseExportBatch(wsA, db, f.id, null, 10);
    expect(responses.map((r) => [r.id === mine, [...r.files.values()]])).toEqual([
      [true, ["a.pdf"]],
      [false, ["b.pdf"]],
    ]);
  });

  it("reads nothing of another workspace's form", async () => {
    const theirs = await liveForm(wsB);
    await respond(theirs);
    const b = await readResponseExportBatch(wsA, db, theirs.id, null, 10);
    expect(b).toEqual({ responses: [], next: null });
  });

  it("ends with an empty batch for a form with no responses", async () => {
    const f = await liveForm(wsA);
    expect(await readResponseExportBatch(wsA, db, f.id, null, 10)).toEqual({
      responses: [],
      next: null,
    });
  });
});
