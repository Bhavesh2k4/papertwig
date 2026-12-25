import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { currentPeriod, type FormDefinition, importSealKey } from "@papertwig/core";
import { eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ownerOf } from "./account.ts";
import { createForm, publishForm, saveDraft } from "./form.ts";
import type { Db } from "./outbox.ts";
import { createProject } from "./project.ts";
import {
  findSubmitTarget,
  type NewSubmission,
  storeSubmission,
  submissionExists,
} from "./public-submission.ts";
import { insertUpload, sweepUnattachedUploads } from "./public-upload.ts";
import { user } from "./schema/auth.ts";
import { submission } from "./schema/submission.ts";
import { upload } from "./schema/upload.ts";
import { usageCounter } from "./schema/usage.ts";
import {
  deleteSubmissions,
  getSubmission,
  listSubmissions,
  markSubmissionsSpam,
  responseFileNames,
  restoreSubmissions,
} from "./submission.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { getUsage } from "./usage.ts";
import { ensureWorkspace } from "./workspace.ts";

// Phase 3 slice 8, the inbox: listing, search, detail, delete, spam and restore, each only
// within the workspace's own forms; hidden (over_quota) responses are only counted; a
// response is counted once however often it moves between Spam and the Inbox.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(9))));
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
  ],
  hiddenFields: [{ id: "src" }],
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

async function liveForm(ws: WorkspaceId) {
  const slug = `inb-${uuidv7().slice(-12)}`;
  const p = await createProject(ws, db, "pro", { name: "Site", slug });
  if (!p.ok) throw new Error(p.error);
  const f = await createForm(ws, db, { projectId: p.project.id, name: "Apply", draft: def });
  if (!f.ok) throw new Error(f.error);
  const r = await publishForm(ws, db, key, "free", { id: f.id, revision: 0 });
  if (!r.ok) throw new Error(r.error);
  const target = await findSubmitTarget(db, slug, "apply", r.versionId);
  if (!target) throw new Error("no target");
  return { ws, id: f.id, versionId: r.versionId };
}

type Live = Awaited<ReturnType<typeof liveForm>>;

/** Stores a response and returns its id and idempotency key. */
async function store(f: Live, over: Partial<NewSubmission> = {}) {
  const input: NewSubmission = {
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
  const out = await storeSubmission(db, f.ws, input);
  if (!out.ok || out.duplicate) throw new Error("not stored");
  return { id: out.id, status: out.status, idempotencyKey: input.idempotencyKey };
}

async function file(f: Live): Promise<string> {
  const id = uuidv7();
  const r = await insertUpload(
    db,
    f.ws,
    {
      id,
      formId: f.id,
      purpose: "answer",
      questionId: "cv",
      name: "cv.pdf",
      size: 100,
      contentType: "application/pdf",
    },
    GB,
  );
  if (!r.ok) throw new Error(r.error);
  return id;
}

const list = (
  ws: WorkspaceId,
  formId: string,
  over: {
    view?: "inbox" | "spam";
    q?: string;
    before?: string;
    skip?: number;
    limit?: number;
  } = {},
) => listSubmissions(ws, db, { formId, view: "inbox", q: "", limit: 50, ...over });

async function rowsOf(ids: string[]) {
  return db
    .select({ id: submission.id, status: submission.status, counted: submission.counted })
    .from(submission)
    .where(inArray(submission.id, ids));
}

const usage = (ws: WorkspaceId) => getUsage(ws, db, "responses", PERIOD);

async function setUsage(ws: WorkspaceId, count: number) {
  await db
    .insert(usageCounter)
    .values({ workspaceId: ws, metric: "responses", period: PERIOD, count })
    .onConflictDoUpdate({
      target: [usageCounter.workspaceId, usageCounter.metric, usageCounter.period],
      set: { count },
    });
  // The plan's limit is the account's month (Phase 6b slice 1).
  await db.execute(sql`
    insert into account_usage (user_id, metric, period, count)
    select ${ownerOf(ws)}, 'responses', ${PERIOD}, ${count}
    on conflict (user_id, metric, period) do update set count = excluded.count`);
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

describe("listSubmissions", () => {
  it("lists the Inbox and Spam apart, newest first, and only counts hidden responses", async () => {
    const ws = await workspace();
    const f = await liveForm(ws);
    const other = await liveForm(ws);
    const older = await store(f, { now: new Date(NOW.getTime() - 60_000) });
    const newer = await store(f);
    const spam = await store(f, { spam: true });
    await setUsage(ws, 5000);
    await store(f, { responsesLimit: 1000 }); // over_quota
    await store(other);

    const inbox = await list(ws, f.id);
    expect(inbox?.rows.map((r) => r.id)).toEqual([newer.id, older.id]);
    expect(inbox?.hidden).toBe(1);
    expect(inbox?.next).toBeNull();
    expect(inbox).toMatchObject({ matched: 2, counts: { inbox: 2, spam: 1 } });
    expect(inbox?.rows[0]?.questions).toEqual(def.questions);
    expect(inbox?.form).toEqual({ id: f.id, name: "Apply", kind: "form", live: def });
    expect((await list(ws, f.id, { view: "spam" }))?.rows.map((r) => r.id)).toEqual([spam.id]);
  });

  it("finds nothing for another workspace's form or a missing one", async () => {
    const f = await liveForm(wsA);
    await store(f);
    expect(await list(wsB, f.id)).toBeNull();
    expect(await list(wsA, uuidv7())).toBeNull();
  });

  it("pages through responses stored in the same millisecond without repeats", async () => {
    const f = await liveForm(wsA);
    const ids = new Set<string>();
    for (let i = 0; i < 5; i++) ids.add((await store(f)).id);
    const seen: string[] = [];
    let before: string | undefined;
    for (let pages = 0; pages < 3; pages++) {
      const page = await list(wsA, f.id, { limit: 2, ...(before ? { before } : {}) });
      seen.push(...(page?.rows.map((r) => r.id) ?? []));
      before = page?.next ?? undefined;
      if (pages < 2) expect(before).toBeDefined();
      else expect(before).toBeUndefined();
    }
    expect(seen).toHaveLength(5);
    expect(new Set(seen)).toEqual(ids);
    expect((await list(wsA, f.id, { before: uuidv7() }))?.rows).toEqual([]);
  });

  it("searches answer and hidden values, ignoring case, with % and _ taken literally", async () => {
    const f = await liveForm(wsA);
    const ann = await store(f, { answers: { name: "Ann Smith" } });
    const pct = await store(f, { answers: { name: "Grew 100%" } });
    const plain = await store(f, { answers: { name: "1000 people" } });
    const under = await store(f, { answers: { name: "a_b" } });
    const src = await store(f, { answers: { name: "Bo" }, hidden: { src: "Newsletter" } });
    const ids = async (q: string) => (await list(wsA, f.id, { q }))?.rows.map((r) => r.id).sort();
    expect(await ids("ann")).toEqual([ann.id]);
    // Numbered pages, and how many match in all.
    const second = await list(wsA, f.id, { q: "10", skip: 1, limit: 1 });
    expect(second).toMatchObject({ matched: 2, next: null, counts: { inbox: 5, spam: 0 } });
    expect(second?.rows.map((r) => r.id)).toEqual([pct.id]);
    expect(await ids("0%")).toEqual([pct.id]);
    expect(await ids("a_b")).toEqual([under.id]);
    expect(await ids("newsletter")).toEqual([src.id]);
    expect(await ids("10")).toEqual([pct.id, plain.id].sort());
    // Question ids are keys, not answers.
    expect(await ids("name")).toEqual([]);
    expect(await ids("\\")).toEqual([]);
  });
});

describe("getSubmission", () => {
  it("returns a response with the version it answered and its files", async () => {
    const f = await liveForm(wsA);
    const cv = await file(f);
    const r = await store(f, {
      answers: { name: "Ann", cv: [cv] },
      hidden: { src: "ad" },
      variables: { score: 10 },
      uploads: [{ questionId: "cv", ids: [cv] }],
    });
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

    const got = await getSubmission(wsA, db, f.id, r.id);
    expect(got).toMatchObject({
      id: r.id,
      status: "accepted",
      answers: { name: "Ann", cv: [cv] },
      hidden: { src: "ad" },
      variables: { score: 10 },
      form: { id: f.id, name: "Apply" },
      version: { number: 1, schema: def },
      files: [{ id: cv, questionId: "cv", name: "cv.pdf", size: 100 }],
    });
  });

  it("hides over-quota responses and other workspaces' and forms'", async () => {
    const ws = await workspace();
    const f = await liveForm(ws);
    const g = await liveForm(ws);
    const r = await store(f);
    await setUsage(ws, 5000);
    const over = await store(f);
    expect(over.status).toBe("over_quota");
    expect(await getSubmission(ws, db, f.id, over.id)).toBeNull();
    expect(await getSubmission(wsB, db, f.id, r.id)).toBeNull();
    expect(await getSubmission(ws, db, g.id, r.id)).toBeNull();
    expect(await getSubmission(ws, db, f.id, r.id)).not.toBeNull();
  });
});

describe("deleteSubmissions", () => {
  it("deletes responses and keys, detaches files for the sweep, and keeps the count", async () => {
    const ws = await workspace();
    const f = await liveForm(ws);
    const cv = await file(f);
    const r = await store(f, { answers: { cv: [cv] }, uploads: [{ questionId: "cv", ids: [cv] }] });
    const s = await store(f, { spam: true });
    const keep = await store(f);
    expect(await usage(ws)).toBe(2);

    expect(await deleteSubmissions(ws, db, f.id, [r.id, s.id])).toBe(2);
    expect((await rowsOf([r.id, s.id, keep.id])).map((x) => x.id)).toEqual([keep.id]);
    expect(await submissionExists(db, ws, f.id, r.idempotencyKey)).toBe(false);
    expect(await usage(ws)).toBe(2);
    const [detached] = await db.select().from(upload).where(eq(upload.id, cv));
    expect(detached).toMatchObject({ submissionId: null, submissionCreatedAt: null });

    // The unattached-file sweep now takes it (rows and stored object).
    const removed: string[] = [];
    await sweepUnattachedUploads(db, 0, 1000, async (rows) => {
      removed.push(...rows.map((x) => x.id));
    });
    expect(removed).toContain(cv);
    expect(await db.select().from(upload).where(eq(upload.id, cv))).toEqual([]);
  });

  it("deletes nothing hidden, nothing of another workspace or form", async () => {
    const ws = await workspace();
    const f = await liveForm(ws);
    const g = await liveForm(ws);
    const r = await store(f);
    await setUsage(ws, 5000);
    const over = await store(f);
    expect(await deleteSubmissions(ws, db, f.id, [over.id])).toBe(0);
    expect(await deleteSubmissions(wsB, db, f.id, [r.id])).toBe(0);
    expect(await deleteSubmissions(ws, db, g.id, [r.id])).toBe(0);
    expect(await rowsOf([r.id, over.id])).toHaveLength(2);
  });
});

describe("markSubmissionsSpam and restoreSubmissions", () => {
  const rules = (responsesLimit = 1000) => ({ responsesLimit, now: NOW });

  it("counts restored honeypot spam once, even when restored twice", async () => {
    const ws = await workspace();
    const f = await liveForm(ws);
    const s = await store(f, { spam: true });
    expect(await usage(ws)).toBe(0);
    expect(await restoreSubmissions(ws, db, f.id, [s.id], rules())).toEqual({
      restored: 1,
      overQuota: 0,
    });
    expect(await restoreSubmissions(ws, db, f.id, [s.id], rules())).toEqual({
      restored: 0,
      overQuota: 0,
    });
    expect(await rowsOf([s.id])).toEqual([{ id: s.id, status: "accepted", counted: true }]);
    expect(await usage(ws)).toBe(1);
  });

  it("never counts a response twice however often it moves", async () => {
    const ws = await workspace();
    const f = await liveForm(ws);
    const r = await store(f);
    const s = await store(f, { spam: true });
    for (let i = 0; i < 3; i++) {
      expect(await markSubmissionsSpam(ws, db, f.id, [r.id, s.id])).toBe(i === 0 ? 1 : 2);
      expect((await restoreSubmissions(ws, db, f.id, [r.id, s.id], rules())).restored).toBe(2);
    }
    expect(await usage(ws)).toBe(2);
    expect((await rowsOf([r.id, s.id])).every((x) => x.status === "accepted" && x.counted)).toBe(
      true,
    );
  });

  it("restores past the cap as hidden, oldest first, like a new response", async () => {
    const ws = await workspace();
    const f = await liveForm(ws);
    const first = await store(f, { spam: true, now: new Date(NOW.getTime() - 2000) });
    const second = await store(f, { spam: true, now: new Date(NOW.getTime() - 1000) });
    await setUsage(ws, 2);
    expect(await restoreSubmissions(ws, db, f.id, [second.id, first.id], rules(3))).toEqual({
      restored: 2,
      overQuota: 1,
    });
    const rows = await rowsOf([first.id, second.id]);
    expect(rows.find((x) => x.id === first.id)?.status).toBe("accepted");
    expect(rows.find((x) => x.id === second.id)?.status).toBe("over_quota");
    expect(await usage(ws)).toBe(4);
  });

  it("counts once when the same response is restored five times at once", async () => {
    const ws = await workspace();
    const f = await liveForm(ws);
    const s = await store(f, { spam: true });
    const conns = await Promise.all(Array.from({ length: 5 }, () => connect()));
    const outs = await Promise.all(
      conns.map((c) => restoreSubmissions(ws, c, f.id, [s.id], rules())),
    );
    expect(outs.reduce((n, o) => n + o.restored, 0)).toBe(1);
    expect(await usage(ws)).toBe(1);
  });

  it("moves nothing hidden, nothing of another workspace or form", async () => {
    const ws = await workspace();
    const f = await liveForm(ws);
    const g = await liveForm(ws);
    const r = await store(f);
    const s = await store(f, { spam: true });
    await setUsage(ws, 5000);
    const over = await store(f);
    expect(await markSubmissionsSpam(ws, db, f.id, [over.id])).toBe(0);
    expect(await markSubmissionsSpam(wsB, db, f.id, [r.id])).toBe(0);
    expect(await markSubmissionsSpam(ws, db, g.id, [r.id])).toBe(0);
    expect((await restoreSubmissions(wsB, db, f.id, [s.id], rules())).restored).toBe(0);
    expect((await restoreSubmissions(ws, db, g.id, [s.id], rules())).restored).toBe(0);
    expect((await restoreSubmissions(ws, db, f.id, [over.id], rules())).restored).toBe(0);
    expect((await rowsOf([r.id, s.id, over.id])).map((x) => x.status).sort()).toEqual([
      "accepted",
      "over_quota",
      "spam",
    ]);
    expect(await getUsage(wsB, db, "responses", PERIOD)).toBe(0);
  });
});

describe("migration 0008", () => {
  it("fills counted from the status of responses stored before it", async () => {
    // A database migrated to 0007 only, with one response of each status, then to 0008.
    const { url: oldUrl, drop: dropOld } = await createEmptyDatabase();
    const folder = mkdtempSync(join(tmpdir(), "papertwig-0007-"));
    const client = new Client({ connectionString: oldUrl });
    await client.connect();
    try {
      const src = join(import.meta.dirname, "../drizzle");
      cpSync(src, folder, { recursive: true });
      const journal = JSON.parse(readFileSync(join(folder, "meta/_journal.json"), "utf8")) as {
        entries: { tag: string }[];
      };
      journal.entries = journal.entries.filter((e) => e.tag < "0008");
      writeFileSync(join(folder, "meta/_journal.json"), JSON.stringify(journal));
      const old = drizzle(client);
      await migrate(old, { migrationsFolder: folder });

      await client.query(
        `insert into organization (id, name, slug, created_at) values ('w1', 'W', 'w1', now())`,
      );
      await client.query(
        `insert into project (id, workspace_id, name, slug) values ($1, 'w1', 'P', 'p-old')`,
        [PROJECT],
      );
      await client.query(
        `insert into form (id, workspace_id, project_id, name, slug, kind, draft_schema)
         values ($1, 'w1', $2, 'F', 'f', 'form', $3)`,
        [FORM, PROJECT, JSON.stringify(def)],
      );
      await client.query(
        `insert into form_version (id, workspace_id, form_id, number, schema)
         values ($1, 'w1', $2, 1, $3)`,
        [VERSION, FORM, JSON.stringify(def)],
      );
      for (const status of ["accepted", "over_quota", "spam"]) {
        await client.query(
          `insert into submission (id, workspace_id, form_id, version_id, answers, hidden, status)
           values ($1, 'w1', $2, $3, '{}', '{}', $4)`,
          [uuidv7(), FORM, VERSION, status],
        );
      }

      await migrate(old, { migrationsFolder: join(import.meta.dirname, "../drizzle") });
      const rows = await client.query<{ status: string; counted: boolean }>(
        "select status, counted from submission order by status",
      );
      expect(rows.rows).toEqual([
        { status: "accepted", counted: true },
        { status: "over_quota", counted: true },
        { status: "spam", counted: false },
      ]);
    } finally {
      rmSync(folder, { recursive: true, force: true });
      await client.end();
      await dropOld();
    }
  });
});

const PROJECT = uuidv7();
const FORM = uuidv7();
const VERSION = uuidv7();

/** An empty database next to the test one, for migrating step by step. */
async function createEmptyDatabase(): Promise<{ url: string; drop: () => Promise<void> }> {
  const base = new URL(url);
  const name = `papertwig_test_${uuidv7().replaceAll("-", "")}`;
  const admin = new Client({ connectionString: url });
  await admin.connect();
  await admin.query(`create database "${name}"`);
  await admin.end();
  base.pathname = `/${name}`;
  return {
    url: base.toString(),
    drop: async () => {
      const c = new Client({ connectionString: url });
      await c.connect();
      await c.query(`drop database if exists "${name}" with (force)`);
      await c.end();
    },
  };
}

describe("responseFileNames (Phase 8b list_responses)", () => {
  it("names the files of these responses, only in the workspace's own form", async () => {
    const f = await liveForm(wsA);
    const cv = await file(f);
    const r = await store(f, { answers: { cv: [cv] }, uploads: [{ questionId: "cv", ids: [cv] }] });
    const plain = await store(f);
    expect(await responseFileNames(wsA, db, f.id, [r.id, plain.id])).toEqual(
      new Map([[cv, "cv.pdf"]]),
    );
    expect(await responseFileNames(wsB, db, f.id, [r.id])).toEqual(new Map());
    expect(await responseFileNames(wsA, db, f.id, [])).toEqual(new Map());
  });
});
