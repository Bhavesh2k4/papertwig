import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type FormDefinition, importSealKey, PermanentError, unseal } from "@papertwig/core";
import { and, eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createForm, publishForm } from "./form.ts";
import { type Db, type OutboxHandlers, processOutboxMessage } from "./outbox.ts";
import { createProject } from "./project.ts";
import { type NewSubmission, storeSubmission } from "./public-submission.ts";
import {
  claimResponseDigest,
  queueResponseDigests,
  replyAddress,
  workspaceOwners,
} from "./response-digest.ts";
import { member, user } from "./schema/auth.ts";
import { outbox } from "./schema/outbox.ts";
import { submission } from "./schema/submission.ts";
import { deleteSubmissions, markSubmissionsSpam, restoreSubmissions } from "./submission.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { ensureWorkspace } from "./workspace.ts";

// Phase 3 slice 9, the owners' daily summary: once a day one job per workspace with new
// responses; a job takes every accepted response of its workspace not yet summarised,
// once, and only its own; a failed email puts them back, so a response is never lost to a
// mail failure, and a missed day rolls into the next summary.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(5))));
const NOW = new Date();
const DAY = "2026-12-10";

let drop: () => Promise<void>;
let url: string;
const clients: Client[] = [];
let db: Db;

const def: FormDefinition = {
  layout: "single",
  questions: [{ id: "name", type: "short_text", label: "Name", required: false }],
};

async function connect(): Promise<Db> {
  const client = new Client({ connectionString: url });
  await client.connect();
  clients.push(client);
  return drizzle(client);
}

async function newUser(verified = true): Promise<string> {
  const id = uuidv7();
  await db
    .insert(user)
    .values({ id, name: "Test", email: `${id}@example.test`, emailVerified: verified });
  return id;
}

/** A workspace of its own per test, so the global "which workspaces wait" stays readable. */
async function workspace(): Promise<{ ws: WorkspaceId; owner: string }> {
  const owner = await newUser();
  return { ws: (await ensureWorkspace(db, owner)).id, owner };
}

async function addMember(ws: WorkspaceId, userId: string, role: string) {
  await db
    .insert(member)
    .values({ id: uuidv7(), organizationId: ws, userId, role, createdAt: new Date() });
}

async function liveForm(ws: WorkspaceId, name = "Contact") {
  const slug = `dig-${uuidv7().slice(-12)}`;
  const p = await createProject(ws, db, "pro", { name: "Site", slug });
  if (!p.ok) throw new Error(p.error);
  const f = await createForm(ws, db, { projectId: p.project.id, name, draft: def });
  if (!f.ok) throw new Error(f.error);
  const r = await publishForm(ws, db, key, "free", { id: f.id, revision: 0 });
  if (!r.ok) throw new Error(r.error);
  return { ws, id: f.id, versionId: r.versionId };
}

type Live = Awaited<ReturnType<typeof liveForm>>;

async function store(f: Live, over: Partial<NewSubmission> = {}) {
  const out = await storeSubmission(db, f.ws, {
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
  });
  if (!out.ok || out.duplicate) throw new Error("not stored");
  return out;
}

async function waiting(ws: string): Promise<number> {
  const rows = await db
    .select({ id: submission.id })
    .from(submission)
    .where(
      and(
        eq(submission.workspaceId, ws),
        eq(submission.status, "accepted"),
        sql`${submission.alertedAt} is null`,
      ),
    );
  return rows.length;
}

/** The digest rows `ids` that belong to `ws`. */
async function digestRowsOf(ws: string, ids: string[]) {
  if (ids.length === 0) return [];
  return db
    .select()
    .from(outbox)
    .where(and(inArray(outbox.id, ids), eq(outbox.workspaceId, ws)));
}

const claim = (ws: string, on: Db = db) => on.transaction((tx) => claimResponseDigest(tx, ws));

beforeAll(async () => {
  ({ url, drop } = await createTestDatabase());
  db = await connect();
});

afterAll(async () => {
  await Promise.all(clients.map((c) => c.end()));
  await drop();
});

describe("storeSubmission", () => {
  it("leaves an accepted response waiting, marks spam and hidden ones, and writes no outbox row", async () => {
    const { ws } = await workspace();
    const f = await liveForm(ws);
    const before = (await db.select({ id: outbox.id }).from(outbox)).length;
    const ok = await store(f);
    const spam = await store(f, { spam: true });
    const over = await store(f, { responsesLimit: 0 });
    expect([ok.status, spam.status, over.status]).toEqual(["accepted", "spam", "over_quota"]);
    const rows = await db
      .select({ id: submission.id, alertedAt: submission.alertedAt })
      .from(submission)
      .where(eq(submission.formId, f.id));
    const marked = Object.fromEntries(rows.map((r) => [r.id, r.alertedAt !== null]));
    expect(marked).toEqual({ [ok.id]: false, [spam.id]: true, [over.id]: true });
    expect(await db.select({ id: outbox.id }).from(outbox)).toHaveLength(before);
  });
});

describe("queueResponseDigests", () => {
  it("writes one sealed job per workspace with waiting responses, and none twice", async () => {
    const a = await workspace();
    const b = await workspace();
    const quiet = await workspace();
    const fa = await liveForm(a.ws);
    await store(fa);
    await store(await liveForm(a.ws));
    await store(await liveForm(b.ws));
    await store(await liveForm(quiet.ws), { spam: true });

    const ids = await queueResponseDigests(db, key, DAY);
    const [rowA] = await digestRowsOf(a.ws, ids);
    expect(rowA).toMatchObject({ topic: "workspace.response_digest", processedAt: null });
    expect(await digestRowsOf(a.ws, ids)).toHaveLength(1);
    expect(await digestRowsOf(b.ws, ids)).toHaveLength(1);
    expect(await digestRowsOf(quiet.ws, ids)).toHaveLength(0);
    if (!rowA) throw new Error("no row");
    expect(await unseal(key, rowA.id, rowA.payload)).toEqual({ day: DAY });

    // Run again while A's job still waits (a second run of the cron): nothing new for A.
    const again = await queueResponseDigests(db, key, DAY);
    expect(await digestRowsOf(a.ws, again)).toHaveLength(0);

    // Once A's job is done and a new response waits, the next day writes one again.
    await db.update(outbox).set({ processedAt: sql`now()` }).where(eq(outbox.id, rowA.id));
    await claim(a.ws);
    expect(await digestRowsOf(a.ws, await queueResponseDigests(db, key, DAY))).toHaveLength(0);
    await store(fa);
    expect(await digestRowsOf(a.ws, await queueResponseDigests(db, key, DAY))).toHaveLength(1);
  });
});

describe("claimResponseDigest", () => {
  it("takes every waiting response of the workspace once, per form, for the verified people in it", async () => {
    const { ws, owner } = await workspace();
    const teammate = await newUser();
    await addMember(ws, teammate, "member");
    // Not told: no verified address.
    await addMember(ws, await newUser(false), "member");
    const contact = await liveForm(ws, "Contact us");
    const apply = await liveForm(ws, "Apply");
    const quiet = await liveForm(ws, "Quiet");
    for (let i = 0; i < 3; i++) await store(contact);
    for (let i = 0; i < 2; i++) await store(apply);
    await store(quiet, { spam: true });

    expect(await claim(ws)).toEqual({
      total: 5,
      forms: [
        { formId: contact.id, name: "Contact us", count: 3 },
        { formId: apply.id, name: "Apply", count: 2 },
      ],
      recipients: [owner, teammate]
        .sort()
        .map((userId) => ({ userId, email: `${userId}@example.test` })),
    });
    // The notices and alerts stay the owner's.
    expect(await workspaceOwners(db, ws)).toEqual([
      { userId: owner, email: `${owner}@example.test` },
    ]);
    expect(await claim(ws)).toBeNull();
    await store(apply);
    expect(await claim(ws)).toMatchObject({ total: 1 });
  });

  it("sends replies to the member picked, and to the owner once they have left", async () => {
    const { ws, owner } = await workspace();
    const other = await workspace();
    const id = await newUser();
    await addMember(ws, id, "member");
    const ownerEmail = `${owner}@example.test`;
    expect(await replyAddress(db, ws, undefined)).toBe(ownerEmail);
    expect(await replyAddress(db, ws, id)).toBe(`${id}@example.test`);
    // Someone from another workspace is never picked.
    expect(await replyAddress(db, ws, other.owner)).toBe(ownerEmail);
    await db.delete(member).where(eq(member.userId, id));
    expect(await replyAddress(db, ws, id)).toBe(ownerEmail);
  });

  it("takes only its own workspace's responses", async () => {
    const a = await workspace();
    const b = await workspace();
    await store(await liveForm(a.ws));
    await store(await liveForm(b.ws));
    expect(await claim(b.ws)).toMatchObject({ total: 1 });
    expect(await waiting(a.ws)).toBe(1);
  });

  it("leaves out deleted responses, those moved to Spam and restored honeypot ones", async () => {
    const { ws } = await workspace();
    const f = await liveForm(ws);
    const gone = await store(f);
    const moved = await store(f);
    await store(f);
    const honeypot = await store(f, { spam: true });
    expect(await deleteSubmissions(ws, db, f.id, [gone.id])).toBe(1);
    expect(await markSubmissionsSpam(ws, db, f.id, [moved.id])).toBe(1);
    expect(
      await restoreSubmissions(ws, db, f.id, [honeypot.id], { responsesLimit: 1000, now: NOW }),
    ).toEqual({ restored: 1, overQuota: 0 });
    expect(await claim(ws)).toMatchObject({ total: 1 });
  });

  it("puts the responses back when the transaction rolls back", async () => {
    const { ws } = await workspace();
    const f = await liveForm(ws);
    await store(f);
    await store(f);
    await expect(
      db.transaction(async (tx) => {
        expect(await claimResponseDigest(tx, ws)).toMatchObject({ total: 2 });
        throw new Error("email failed");
      }),
    ).rejects.toThrow("email failed");
    expect(await waiting(ws)).toBe(2);
    expect(await claim(ws)).toMatchObject({ total: 2 });
  });

  it("gives each response to one of two concurrent jobs", async () => {
    const { ws } = await workspace();
    const f = await liveForm(ws);
    for (let i = 0; i < 5; i++) await store(f);
    const [c1, c2] = [await connect(), await connect()];
    // The first holds its rows while "sending"; the second waits for them, then finds none.
    const first = c1.transaction(async (tx) => {
      const got = await claimResponseDigest(tx, ws);
      await tx.execute(sql`select pg_sleep(0.3)`);
      return got;
    });
    await new Promise((r) => setTimeout(r, 50));
    const second = claim(ws, c2);
    const totals = (await Promise.all([first, second])).map((x) => x?.total ?? 0);
    expect(totals).toEqual([5, 0]);
  });
});

describe("a mail failure through the outbox", () => {
  // The jobs Worker's handler in short (apps/jobs handlers.ts, unit tested there): take the
  // responses in a savepoint, then send; `outcome` says how the send goes.
  function handlers(outcome: () => "sent" | "retry" | "refused", totals: number[]) {
    const none = async () => {};
    return {
      "auth.magic_link": none,
      "form.snapshot": none,
      "snapshot.delete": none,
      "files.delete": none,
      "waitlist.verify_email": none,
      "form.email_code": none,
      "waitlist.positions": none,
      "webhook.fanout": none,
      "domain.check": none,
      "domain.remove": none,
      "usage.views_notice": none,
      "usage.responses_notice": none,
      "usage.views_alert": none,
      "response.notify": none,
      "response.thank_you": none,
      "workspace.invite": none,
      "board.snapshot": none,
      "board.delete": none,
      "board.verify_email": none,
      "changelog.notify": none,
      "board.digest": none,
      "webhook.feedback": none,
      "wall.snapshot": none,
      "wall.delete": none,
      "testimonial.posts_gone": none,
      "testimonial.payments_refused": none,
      "testimonial.invite": none,
      "workspace.response_digest": async (job, tx) => {
        await tx.transaction(async (sp) => {
          const digest = await claimResponseDigest(sp, job.workspaceId ?? "");
          if (!digest) return;
          const result = outcome();
          if (result === "retry") throw new Error("email send failed");
          if (result === "refused") throw new PermanentError("validation_error");
          totals.push(digest.total);
        });
      },
    } satisfies OutboxHandlers;
  }

  it("keeps the responses for the next try and the next day; one email takes them all", async () => {
    const { ws } = await workspace();
    const f = await liveForm(ws);
    for (let i = 0; i < 3; i++) await store(f);
    const [day1] = await digestRowsOf(ws, await queueResponseDigests(db, key, "2026-12-09"));
    if (!day1) throw new Error("no job");
    const totals: number[] = [];

    // A temporary failure: the job is retried and nothing is taken.
    await expect(
      processOutboxMessage(
        db,
        key,
        { id: day1.id },
        handlers(() => "retry", totals),
      ),
    ).rejects.toThrow("email send failed");
    expect(await waiting(ws)).toBe(3);

    // A permanent failure closes that day's job, but the responses wait for the next day.
    expect(
      await processOutboxMessage(
        db,
        key,
        { id: day1.id },
        handlers(() => "refused", totals),
      ),
    ).toBe("failed_permanent");
    expect(await waiting(ws)).toBe(3);

    // The next day, two more arrived: one email takes all five.
    await store(f);
    await store(f);
    const [day2] = await digestRowsOf(ws, await queueResponseDigests(db, key, DAY));
    if (!day2) throw new Error("no job");
    expect(
      await processOutboxMessage(
        db,
        key,
        { id: day2.id },
        handlers(() => "sent", totals),
      ),
    ).toBe("done");
    expect(totals).toEqual([5]);
    expect(await waiting(ws)).toBe(0);
    const stored = await db
      .select({ id: submission.id })
      .from(submission)
      .where(eq(submission.formId, f.id));
    expect(stored).toHaveLength(5);
  });
});

describe("migration 0009", () => {
  it("marks responses stored before it as already summarised", async () => {
    const base = new URL(url);
    const name = `papertwig_test_${uuidv7().replaceAll("-", "")}`;
    const admin = new Client({ connectionString: url });
    await admin.connect();
    await admin.query(`create database "${name}"`);
    base.pathname = `/${name}`;
    const folder = mkdtempSync(join(tmpdir(), "papertwig-0008-"));
    const client = new Client({ connectionString: base.toString() });
    await client.connect();
    try {
      const src = join(import.meta.dirname, "../drizzle");
      cpSync(src, folder, { recursive: true });
      const journal = JSON.parse(readFileSync(join(folder, "meta/_journal.json"), "utf8")) as {
        entries: { tag: string }[];
      };
      journal.entries = journal.entries.filter((e) => e.tag < "0009");
      writeFileSync(join(folder, "meta/_journal.json"), JSON.stringify(journal));
      const old = drizzle(client);
      await migrate(old, { migrationsFolder: folder });

      const [p, f, v] = [uuidv7(), uuidv7(), uuidv7()];
      await client.query(
        `insert into organization (id, name, slug, created_at) values ('w1', 'W', 'w1', now())`,
      );
      await client.query(
        `insert into project (id, workspace_id, name, slug) values ($1, 'w1', 'P', 'p-old')`,
        [p],
      );
      await client.query(
        `insert into form (id, workspace_id, project_id, name, slug, kind, draft_schema)
         values ($1, 'w1', $2, 'F', 'f', 'form', $3)`,
        [f, p, JSON.stringify(def)],
      );
      await client.query(
        `insert into form_version (id, workspace_id, form_id, number, schema)
         values ($1, 'w1', $2, 1, $3)`,
        [v, f, JSON.stringify(def)],
      );
      await client.query(
        `insert into submission (id, workspace_id, created_at, form_id, version_id, answers,
           hidden, status, counted)
         values ($1, 'w1', '2026-12-01T10:00:00Z', $2, $3, '{}', '{}', 'accepted', true)`,
        [uuidv7(), f, v],
      );

      await migrate(old, { migrationsFolder: src });
      const rows = await client.query<{ same: boolean }>(
        "select alerted_at = created_at as same from submission",
      );
      expect(rows.rows).toEqual([{ same: true }]);
    } finally {
      rmSync(folder, { recursive: true, force: true });
      await client.end();
      await admin.query(`drop database if exists "${name}" with (force)`);
      await admin.end();
    }
  });
});
