import { currentPeriod, type FormDefinition, importSealKey } from "@papertwig/core";
import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addAccountUsage } from "./account.ts";
import { createForm, deleteForm, publishForm, saveDraft } from "./form.ts";
import { setFormPassword } from "./form-password.ts";
import type { Db } from "./outbox.ts";
import { createProject } from "./project.ts";
import {
  countResponses,
  findSubmitTarget,
  type NewSubmission,
  storeSubmission,
  submissionExists,
} from "./public-submission.ts";
import { insertUpload } from "./public-upload.ts";
import { user } from "./schema/auth.ts";
import { submission, submissionKey } from "./schema/submission.ts";
import { upload } from "./schema/upload.ts";
import { usageCounter } from "./schema/usage.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { getUsage } from "./usage.ts";
import { ensureWorkspace } from "./workspace.ts";

// Phase 3 slice 7: a response is stored once, counted once, points at the version the
// visitor answered, attaches only its own form's files, and stays in its own workspace.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(7))));
const GB = 1024 ** 3;
const NOW = new Date();
const PERIOD = currentPeriod(NOW);

let drop: () => Promise<void>;
let url: string;
const clients: Client[] = [];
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
    { id: "sig", type: "signature", label: "Sign", required: false },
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
  const slug = `sub-${uuidv7().slice(-12)}`;
  const p = await createProject(ws, db, "pro", { name: "Site", slug });
  if (!p.ok) throw new Error(p.error);
  const f = await createForm(ws, db, { projectId: p.project.id, name: "Apply", draft: def });
  if (!f.ok) throw new Error(f.error);
  const r = await publishForm(ws, db, key, "free", { id: f.id, revision: 0 });
  if (!r.ok) throw new Error(r.error);
  const target = await findSubmitTarget(db, slug, "apply", r.versionId);
  if (!target) throw new Error("no target");
  return { ws, id: f.id, projectSlug: slug, versionId: r.versionId, target };
}

type Live = Awaited<ReturnType<typeof liveForm>>;

function response(f: Live, over: Partial<NewSubmission> = {}): NewSubmission {
  return {
    formId: f.id,
    versionId: f.versionId,
    idempotencyKey: uuidv7(),
    answers: { name: "Ann" },
    hidden: {},
    variables: {},
    spam: false,
    uploads: [],
    responsesLimit: 1000,
    submissionFileBytes: 1000,
    now: NOW,
    ...over,
  };
}

async function file(f: Live, questionId = "cv", size = 100, ws: string = f.ws) {
  const id = uuidv7();
  const r = await insertUpload(
    db,
    ws,
    {
      id,
      formId: f.id,
      purpose: "answer",
      questionId,
      name: "cv.pdf",
      size,
      contentType: "application/pdf",
    },
    GB,
  );
  if (!r.ok) throw new Error(r.error);
  return id;
}

async function submissions(formId: string) {
  return db.select().from(submission).where(eq(submission.formId, formId));
}

async function responses(ws: WorkspaceId) {
  return getUsage(ws, db, "responses", PERIOD);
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

describe("findSubmitTarget", () => {
  it("finds the live version of a published form on its own project's host", async () => {
    const f = await liveForm(wsA);
    expect(f.target).toMatchObject({ workspaceId: wsA, formId: f.id, versionId: f.versionId });
    expect(f.target.schema).toEqual(def);
  });

  it("still finds an older version after a republish, and its own schema", async () => {
    const f = await liveForm(wsA);
    const changed = { ...def, questions: def.questions.slice(0, 1) };
    const saved = await saveDraft(wsA, db, {
      id: f.id,
      revision: 0,
      name: "Apply",
      draft: changed,
    });
    if (!saved.ok) throw new Error(saved.error);
    const v2 = await publishForm(wsA, db, key, "free", { id: f.id, revision: saved.revision });
    if (!v2.ok) throw new Error(v2.error);
    const old = await findSubmitTarget(db, f.projectSlug, "apply", f.versionId);
    expect(old?.schema).toEqual(def);
    const live = await findSubmitTarget(db, f.projectSlug, "apply", v2.versionId);
    expect(live?.schema).toEqual(changed);
  });

  it("finds nothing for another project, another form's version or a draft", async () => {
    const f = await liveForm(wsA);
    const g = await liveForm(wsB);
    expect(await findSubmitTarget(db, g.projectSlug, "apply", f.versionId)).toBeNull();
    expect(await findSubmitTarget(db, f.projectSlug, "apply", g.versionId)).toBeNull();
    expect(await findSubmitTarget(db, f.projectSlug, "other", f.versionId)).toBeNull();
    expect(await findSubmitTarget(db, f.projectSlug, "apply", uuidv7())).toBeNull();
    const p = await createProject(wsA, db, "pro", {
      name: "Draft",
      slug: `d-${uuidv7().slice(-12)}`,
    });
    if (!p.ok) throw new Error(p.error);
    const d = await createForm(wsA, db, { projectId: p.project.id, name: "Apply", draft: def });
    if (!d.ok) throw new Error(d.error);
    expect(await findSubmitTarget(db, p.project.slug, "apply", f.versionId)).toBeNull();
  });

  it("finds nothing once the form is deleted", async () => {
    const f = await liveForm(wsA);
    expect((await deleteForm(wsA, db, key, f.id)).ok).toBe(true);
    expect(await findSubmitTarget(db, f.projectSlug, "apply", f.versionId)).toBeNull();
  });
});

describe("storeSubmission", () => {
  it("stores, counts and keys an accepted response that points at its version", async () => {
    const ws = await workspace();
    const f = await liveForm(ws);
    const r = response(f, { hidden: { src: "ad" }, variables: { score: 10 } });
    const out = await storeSubmission(db, ws, r);
    expect(out).toMatchObject({ ok: true, duplicate: false, status: "accepted" });
    expect(await submissions(f.id)).toMatchObject([
      {
        workspaceId: ws,
        versionId: f.versionId,
        answers: { name: "Ann" },
        hidden: { src: "ad" },
        variables: { score: 10 },
        email: null,
        status: "accepted",
      },
    ]);
    expect(await responses(ws)).toBe(1);
    expect(await submissionExists(db, ws, f.id, r.idempotencyKey)).toBe(true);
    expect(await submissionExists(db, ws, f.id, uuidv7())).toBe(false);
  });

  it("keeps a response on its version after the form is edited and republished", async () => {
    const f = await liveForm(wsA);
    const first = await storeSubmission(db, wsA, response(f));
    if (!first.ok || first.duplicate) throw new Error("not stored");
    const saved = await saveDraft(wsA, db, {
      id: f.id,
      revision: 0,
      name: "Apply",
      draft: { ...def, questions: def.questions.slice(0, 1) },
    });
    if (!saved.ok) throw new Error(saved.error);
    const v2 = await publishForm(wsA, db, key, "free", { id: f.id, revision: saved.revision });
    if (!v2.ok) throw new Error(v2.error);
    await storeSubmission(db, wsA, response(f, { versionId: v2.versionId }));
    const rows = await submissions(f.id);
    expect(rows.find((s) => s.id === first.id)?.versionId).toBe(f.versionId);
    expect(rows.map((s) => s.versionId).sort()).toEqual([f.versionId, v2.versionId].sort());
  });

  it("stores and counts once when the same key arrives ten times at once", async () => {
    const ws = await workspace();
    const f = await liveForm(ws);
    const r = response(f);
    const conns = await Promise.all(Array.from({ length: 10 }, () => connect()));
    const outs = await Promise.all(conns.map((c) => storeSubmission(c, ws, r)));
    expect(outs.filter((o) => o.ok && !o.duplicate)).toHaveLength(1);
    expect(outs.filter((o) => o.ok && o.duplicate)).toHaveLength(9);
    expect(await submissions(f.id)).toHaveLength(1);
    expect(await responses(ws)).toBe(1);
  });

  it("stores, counts and hides a response past the plan's monthly cap", async () => {
    const ws = await workspace();
    const f = await liveForm(ws);
    await db
      .insert(usageCounter)
      .values({ workspaceId: ws, metric: "responses", period: PERIOD, count: 2 });
    await addAccountUsage(db, ws, "responses", PERIOD, 2); // the plan's limit is the account's
    expect(await storeSubmission(db, ws, response(f, { responsesLimit: 3 }))).toMatchObject({
      status: "accepted",
    });
    expect(await storeSubmission(db, ws, response(f, { responsesLimit: 3 }))).toMatchObject({
      ok: true,
      status: "over_quota",
    });
    expect(await responses(ws)).toBe(4);
    expect((await submissions(f.id)).map((s) => `${s.status}:${s.counted}`).sort()).toEqual([
      "accepted:true",
      "over_quota:true",
    ]);
  });

  it("stores spam without counting it", async () => {
    const ws = await workspace();
    const f = await liveForm(ws);
    expect(await storeSubmission(db, ws, response(f, { spam: true }))).toMatchObject({
      status: "spam",
    });
    expect(await responses(ws)).toBe(0);
    expect((await submissions(f.id)).map((s) => s.counted)).toEqual([false]);
  });

  it("attaches the response's own files", async () => {
    const f = await liveForm(wsA);
    const cv1 = await file(f);
    const cv2 = await file(f);
    const sig = await file(f, "sig");
    const out = await storeSubmission(
      db,
      wsA,
      response(f, {
        uploads: [
          { questionId: "cv", ids: [cv1, cv2] },
          { questionId: "sig", ids: [sig] },
        ],
      }),
    );
    if (!out.ok || out.duplicate) throw new Error("not stored");
    const rows = await db.select().from(upload).where(eq(upload.formId, f.id));
    expect(rows.map((u) => u.submissionId)).toEqual([out.id, out.id, out.id]);
    expect(rows.every((u) => u.submissionCreatedAt?.getTime() === NOW.getTime())).toBe(true);
  });

  it("refuses files that are not this response's to take, and stores nothing", async () => {
    const ws = await workspace();
    const f = await liveForm(ws);
    const other = await liveForm(ws);
    const taken = await file(f);
    await storeSubmission(db, ws, response(f, { uploads: [{ questionId: "cv", ids: [taken] }] }));
    const before = await responses(ws);
    const cases: [string, string[]][] = [
      ["another form's file", [await file(other)]],
      ["a file for another question", [await file(f, "sig")]],
      ["a file another response took", [taken]],
      ["a file that does not exist", [uuidv7()]],
      ["one good file and one missing", [await file(f), uuidv7()]],
    ];
    for (const [name, ids] of cases) {
      const out = await storeSubmission(
        db,
        ws,
        response(f, { uploads: [{ questionId: "cv", ids }] }),
      );
      expect(out, name).toEqual({ ok: false, error: "files" });
    }
    expect(await submissions(f.id)).toHaveLength(1);
    expect(await responses(ws)).toBe(before);
  });

  it("refuses files over the plan's bytes per response, and leaves them unattached", async () => {
    const f = await liveForm(wsA);
    const a = await file(f, "cv", 600);
    const b = await file(f, "cv", 401);
    const uploads = [{ questionId: "cv", ids: [a, b] }];
    expect(await storeSubmission(db, wsA, response(f, { uploads }))).toEqual({
      ok: false,
      error: "files_too_big",
    });
    const rows = await db.select().from(upload).where(eq(upload.formId, f.id));
    expect(rows.every((u) => u.submissionId === null)).toBe(true);
  });

  it("deletes a form with its responses and their files", async () => {
    const f = await liveForm(wsA);
    const cv = await file(f);
    await storeSubmission(db, wsA, response(f, { uploads: [{ questionId: "cv", ids: [cv] }] }));
    expect((await deleteForm(wsA, db, key, f.id)).ok).toBe(true);
    expect(await submissions(f.id)).toEqual([]);
    expect(await db.select().from(upload).where(eq(upload.id, cv))).toEqual([]);
    expect(await db.select().from(submissionKey).where(eq(submissionKey.formId, f.id))).toEqual([]);
  });

  it("is form_not_found when the form went meanwhile", async () => {
    const f = await liveForm(wsA);
    await deleteForm(wsA, db, key, f.id);
    expect(await storeSubmission(db, wsA, response(f))).toEqual({
      ok: false,
      error: "form_not_found",
    });
  });
});

describe("workspace A cannot reach B", () => {
  it("cannot store a response in B's form, nor take B's files", async () => {
    const a = await liveForm(wsA);
    const b = await liveForm(wsB);
    // The workspace and the form must agree (composite foreign key).
    expect(await storeSubmission(db, wsA, response(b))).toEqual({
      ok: false,
      error: "form_not_found",
    });
    const bFile = await file(b);
    expect(
      await storeSubmission(
        db,
        wsA,
        response(a, { uploads: [{ questionId: "cv", ids: [bFile] }] }),
      ),
    ).toEqual({ ok: false, error: "files" });
    expect(await submissions(b.id)).toEqual([]);
  });

  it("cannot see B's idempotency keys", async () => {
    const b = await liveForm(wsB);
    const r = response(b);
    await storeSubmission(db, wsB, r);
    expect(await submissionExists(db, wsA, b.id, r.idempotencyKey)).toBe(false);
    expect(await submissionExists(db, wsB, b.id, r.idempotencyKey)).toBe(true);
  });

  it("cannot point a response or key at another workspace's rows", async () => {
    const a = await liveForm(wsA);
    const b = await liveForm(wsB);
    // A's workspace with B's form, and A's form with B's version.
    await expect(
      db.insert(submission).values({
        id: uuidv7(),
        workspaceId: wsA,
        formId: a.id,
        versionId: b.versionId,
        answers: {},
        hidden: {},
        status: "accepted",
        counted: true,
      }),
    ).rejects.toThrow();
    const out = await storeSubmission(db, wsB, response(b));
    if (!out.ok || out.duplicate) throw new Error("not stored");
    const [row] = await db.select().from(submission).where(eq(submission.id, out.id));
    if (!row) throw new Error("missing");
    await expect(
      db.insert(submissionKey).values({
        workspaceId: wsA,
        formId: a.id,
        idempotencyKey: uuidv7(),
        submissionId: row.id,
        submissionCreatedAt: row.createdAt,
      }),
    ).rejects.toThrow();
    const aFile = await file(a);
    await expect(
      db
        .update(upload)
        .set({ submissionId: row.id, submissionCreatedAt: row.createdAt })
        .where(and(eq(upload.id, aFile))),
    ).rejects.toThrow();
  });
});

describe("database checks", () => {
  it("refuses an uncounted response outside Spam; Spam may be either", async () => {
    const f = await liveForm(wsA);
    const base = {
      workspaceId: wsA,
      formId: f.id,
      versionId: f.versionId,
      answers: {},
      hidden: {},
    };
    for (const status of ["accepted", "over_quota"] as const) {
      await expect(
        db.insert(submission).values({ ...base, id: uuidv7(), status, counted: false }),
      ).rejects.toThrow();
    }
    for (const counted of [true, false]) {
      await db.insert(submission).values({ ...base, id: uuidv7(), status: "spam", counted });
    }
  });

  it("refuses an unknown status, non-object answers and half a file link", async () => {
    const f = await liveForm(wsA);
    const base = {
      workspaceId: wsA,
      formId: f.id,
      versionId: f.versionId,
      answers: {},
      hidden: {},
      status: "accepted" as const,
      counted: true,
    };
    await expect(
      db.insert(submission).values({ ...base, id: uuidv7(), status: sql`'maybe'` as never }),
    ).rejects.toThrow();
    await expect(
      db.insert(submission).values({ ...base, id: uuidv7(), answers: sql`'[]'::jsonb` }),
    ).rejects.toThrow();
    await expect(
      db.insert(submission).values({ ...base, id: uuidv7(), variables: sql`'[]'::jsonb` }),
    ).rejects.toThrow();
    const cv = await file(f);
    await expect(
      db.update(upload).set({ submissionId: uuidv7() }).where(eq(upload.id, cv)),
    ).rejects.toThrow();
  });
});

// Builder refresh (DECISIONS 2026-12-12): close after a number of responses, and the
// form's password.
describe("response cap and password", () => {
  it("refuses responses past the cap, even when they arrive together", async () => {
    const f = await liveForm(wsA);
    await storeSubmission(db, wsA, response(f, { spam: true, maxResponses: 2 }));
    // Separate connections, so the three really are at the same time.
    const conns = await Promise.all([connect(), connect(), connect()]);
    const [a, b, c] = await Promise.all(
      conns.map((c) => storeSubmission(c, wsA, response(f, { maxResponses: 2 }))),
    );
    const results = [a, b, c].map((r) => (r?.ok ? "stored" : r?.error));
    expect(results.sort()).toEqual(["full", "stored", "stored"]);
    // Spam is not a response; the third real one was refused.
    expect(await countResponses(db, wsA, f.id)).toBe(2);
    expect(await countResponses(db, wsB, f.id)).toBe(0);
  });

  it("sets and removes a password only in its own workspace", async () => {
    const f = await liveForm(wsA);
    expect(f.target.passwordHash).toBeNull();
    expect(await setFormPassword(wsB, db, f.id, "pbkdf2$1$a$b")).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await setFormPassword(wsA, db, f.id, "pbkdf2$1$a$b")).toEqual({ ok: true });
    const target = await findSubmitTarget(db, f.projectSlug, "apply", f.versionId);
    expect(target?.passwordHash).toBe("pbkdf2$1$a$b");
    await setFormPassword(wsA, db, f.id, null);
    expect(
      (await findSubmitTarget(db, f.projectSlug, "apply", f.versionId))?.passwordHash,
    ).toBeNull();
  });
});
