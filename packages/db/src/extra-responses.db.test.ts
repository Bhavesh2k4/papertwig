import { type FormDefinition, importSealKey, unseal } from "@papertwig/core";
import { PLANS } from "@papertwig/core/plans";
import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addAccountUsage } from "./account.ts";
import { extraResponses } from "./extra-responses.ts";
import { createForm, publishForm } from "./form.ts";
import type { Db } from "./outbox.ts";
import { createProject } from "./project.ts";
import { storeSubmission } from "./public-submission.ts";
import { releaseResponses } from "./release.ts";
import { queueResponsesNotices } from "./responses-notice.ts";
import { member, organization, user } from "./schema/auth.ts";
import { subscription } from "./schema/billing.ts";
import { outbox } from "./schema/outbox.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { accountMonth } from "./usage.ts";
import { ensureWorkspace } from "./workspace.ts";

// Phase 9 slice 5: at the most extra responses the plan takes, every form of the account
// stops, and only that account's: locked ones until an upgrade, or on Pro, which locks none,
// the month's until the next. And the owners' emails about it.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(7))));
const FREE = PLANS.free.limits; // 1,000 responses, 5,000 more locked
const PRO = PLANS.pro.limits; // 25,000 responses, 50,000 more shown
const NOW = new Date("2026-12-27T12:00:00Z");
const NEXT = new Date("2027-01-05T12:00:00Z");
const def: FormDefinition = {
  layout: "single",
  questions: [{ id: "name", type: "short_text", label: "Name", required: false }],
};

let drop: () => Promise<void>;
let url: string;
const clients: Client[] = [];
let db: Db;

async function connect(): Promise<Db> {
  const client = new Client({ connectionString: url });
  await client.connect();
  clients.push(client);
  return drizzle(client);
}

beforeAll(async () => {
  ({ url, drop } = await createTestDatabase());
  db = await connect();
});

afterAll(async () => {
  await Promise.all(clients.map((c) => c.end()));
  await drop();
});

async function person(): Promise<{ userId: string; ws: WorkspaceId }> {
  const userId = uuidv7();
  await db
    .insert(user)
    .values({ id: userId, name: "Test", email: `${userId}@example.test`, emailVerified: true });
  return { userId, ws: (await ensureWorkspace(db, userId)).id };
}

async function secondWorkspace(userId: string): Promise<WorkspaceId> {
  const id = uuidv7();
  const createdAt = new Date();
  await db.insert(organization).values({ id, name: "Second", slug: id, createdAt });
  await db
    .insert(member)
    .values({ id: uuidv7(), organizationId: id, userId, role: "owner", createdAt });
  return id as WorkspaceId;
}

async function subscribe(userId: string, planKey: "starter" | "pro") {
  await db.insert(subscription).values({
    userId,
    provider: "dodo",
    providerCustomerId: `cus_${uuidv7()}`,
    providerSubscriptionId: `sub_${uuidv7()}`,
    planKey,
    status: "active",
  });
}

async function liveForm(ws: WorkspaceId) {
  const slug = `lock-${uuidv7().slice(-12)}`;
  const p = await createProject(ws, db, "pro", { name: "Site", slug });
  if (!p.ok) throw new Error(p.error);
  const f = await createForm(ws, db, { projectId: p.project.id, name: "Survey", draft: def });
  if (!f.ok) throw new Error(f.error);
  const r = await publishForm(ws, db, key, "pro", { id: f.id, revision: 0 });
  if (!r.ok) throw new Error(r.error);
  return { ws, id: f.id, versionId: r.versionId };
}
type Live = Awaited<ReturnType<typeof liveForm>>;

/** `n` locked responses from this month, and the month counted full. */
async function lock(f: Live, n: number) {
  await db.execute(sql`
    insert into submission (id, workspace_id, form_id, version_id, created_at, answers, hidden,
      status, counted, alerted_at)
    select gen_random_uuid(), ${f.ws}, ${f.id}, ${f.versionId},
      ${NOW.toISOString()}::timestamptz - n * interval '1 minute', '{}', '{}', 'over_quota',
      true, now()
    from generate_series(1, ${n}::int) as n`);
  await addAccountUsage(db, f.ws, "responses", "2026-12", FREE.responses + n);
}

const respond = (f: Live, locked: number, on: Db = db) =>
  storeSubmission(on, f.ws, {
    formId: f.id,
    versionId: f.versionId,
    idempotencyKey: uuidv7(),
    answers: { name: "Ann" },
    hidden: {},
    variables: {},
    spam: false,
    uploads: [],
    responsesLimit: FREE.responses,
    most: { locked },
    submissionFileBytes: 1000,
    now: NOW,
  });

describe("at the plan's most locked responses", () => {
  it("every form of the account stops, in all its workspaces, and nothing is counted", async () => {
    const { userId, ws } = await person();
    const [a, b] = [await liveForm(ws), await liveForm(await secondWorkspace(userId))];
    await lock(a, 3);
    expect(await respond(b, 5)).toMatchObject({ ok: true, status: "over_quota" });
    expect(await respond(a, 5)).toMatchObject({ ok: true, status: "over_quota" });
    expect(await respond(a, 5)).toEqual({ ok: false, error: "stopped" });
    expect(await respond(b, 5)).toEqual({ ok: false, error: "stopped" });
    expect(await accountMonth(ws, db, "responses", "2026-12")).toBe(FREE.responses + 5);
  });

  it("never stops another owner's forms, even where this one is a member", async () => {
    const [mine, theirs] = [await person(), await person()];
    await db.insert(member).values({
      id: uuidv7(),
      organizationId: theirs.ws,
      userId: mine.userId,
      role: "member",
      createdAt: new Date(),
    });
    await lock(await liveForm(mine.ws), 5);
    expect(await respond(await liveForm(theirs.ws), 5)).toMatchObject({ status: "accepted" });
    expect(await extraResponses(db, theirs.ws, "free")).toEqual({ extra: 0, stopped: false });
  });

  it("takes only the last one when several come at once", async () => {
    const { ws } = await person();
    const f = await liveForm(ws);
    await lock(f, 4);
    const conns = await Promise.all(Array.from({ length: 5 }, connect));
    const out = await Promise.all(conns.map((c) => respond(f, 5, c)));
    expect(out.filter((r) => r.ok)).toHaveLength(1);
    expect(out.filter((r) => !r.ok && r.error === "stopped")).toHaveLength(4);
  });

  it("is 5,000 on Free; Starter keeps more, so an upgrade opens the forms at once", async () => {
    const { userId, ws } = await person();
    const f = await liveForm(ws);
    await lock(f, FREE.extraResponses - 1);
    expect(await extraResponses(db, ws, "free")).toEqual({ extra: 4_999, stopped: false });
    await lock(f, 1);
    expect(await extraResponses(db, ws, "free")).toEqual({ extra: 5_000, stopped: true });
    expect(await extraResponses(db, ws, "starter")).toEqual({ extra: 5_000, stopped: false });
    await subscribe(userId, "starter");
    expect((await releaseResponses(db, userId, NOW))?.shown).toBe(100);
    expect(await extraResponses(db, ws, "starter")).toEqual({ extra: 4_900, stopped: false });
  });
});

describe("on Pro, which locks none", () => {
  const month = (ws: WorkspaceId, n: number) => addAccountUsage(db, ws, "responses", "2026-12", n);
  const send = (f: Live, over: { spam?: boolean; now?: Date } = {}, on: Db = db) =>
    storeSubmission(on, f.ws, {
      formId: f.id,
      versionId: f.versionId,
      idempotencyKey: uuidv7(),
      answers: { name: "Ann" },
      hidden: {},
      variables: {},
      spam: false,
      uploads: [],
      responsesLimit: null,
      most: { month: PRO.responses + PRO.extraResponses },
      submissionFileBytes: 1000,
      now: NOW,
      ...over,
    });

  it("extra ones show, up to 50,000 in a month; then the forms close until the next", async () => {
    const { userId, ws } = await person();
    await subscribe(userId, "pro");
    const f = await liveForm(ws);
    await month(ws, PRO.responses);
    expect(await extraResponses(db, ws, "pro", NOW)).toEqual({ extra: 0, stopped: false });
    expect(await send(f)).toMatchObject({ ok: true, status: "accepted" });
    expect(await extraResponses(db, ws, "pro", NOW)).toEqual({ extra: 1, stopped: false });

    await month(ws, PRO.extraResponses - 2);
    const conns = await Promise.all(Array.from({ length: 4 }, connect));
    const out = await Promise.all(conns.map((c) => send(f, {}, c)));
    expect(out.filter((r) => r.ok)).toHaveLength(1); // the 75,000th
    expect(out.filter((r) => !r.ok && r.error === "stopped")).toHaveLength(3);
    expect(await send(f, { spam: true })).toEqual({ ok: false, error: "stopped" });
    expect(await accountMonth(ws, db, "responses", "2026-12")).toBe(75_000);
    expect(await extraResponses(db, ws, "pro", NOW)).toEqual({ extra: 50_000, stopped: true });

    expect(await extraResponses(db, ws, "pro", NEXT)).toEqual({ extra: 0, stopped: false });
    expect(await send(f, { now: NEXT })).toMatchObject({ ok: true, status: "accepted" });
  });
});

describe("the owners' emails", () => {
  /** What this check queued for the workspace. */
  async function queued(ws: WorkspaceId, now = NOW) {
    const ids = await queueResponsesNotices(db, key, now);
    const rows = await db
      .select()
      .from(outbox)
      .where(and(eq(outbox.workspaceId, ws), eq(outbox.topic, "usage.responses_notice")));
    const mine = rows.filter((r) => ids.includes(r.id));
    return Promise.all(mine.map((r) => unseal(key, r.id, r.payload)));
  }

  it("go once at 80% and once at 100% of the month, and again the next month", async () => {
    const { ws } = await person();
    const use = (n: number, month = "2026-12") => addAccountUsage(db, ws, "responses", month, n);
    await use(799);
    expect(await queued(ws)).toEqual([]);
    await use(1);
    expect(await queued(ws)).toEqual([{ level: 80, used: 800, limit: 1_000, extra: 0 }]);
    expect(await queued(ws)).toEqual([]);
    await use(300);
    expect(await queued(ws)).toMatchObject([{ level: 100, used: 1_100 }]);
    expect(await queued(ws)).toEqual([]);
    await use(850, "2027-01");
    expect(await queued(ws, NEXT)).toMatchObject([{ level: 80, used: 850 }]);
  });

  it("go by the plan: an upgrade starts again at its own 80%", async () => {
    const { userId, ws } = await person();
    await addAccountUsage(db, ws, "responses", "2026-12", 1_000);
    expect(await queued(ws)).toMatchObject([{ level: 100, limit: 1_000 }]);
    await subscribe(userId, "starter");
    expect(await queued(ws)).toEqual([]);
    await addAccountUsage(db, ws, "responses", "2026-12", 7_000);
    expect(await queued(ws)).toEqual([{ level: 80, used: 8_000, limit: 10_000, extra: 0 }]);
  });

  it("say once that the forms stopped, however many months they stay so", async () => {
    const { userId, ws } = await person();
    // The locked ones are in the second workspace; the email goes to the account's first.
    await lock(await liveForm(await secondWorkspace(userId)), FREE.extraResponses);
    expect(await queued(ws)).toEqual([
      { level: "stopped", used: 6_000, limit: 1_000, extra: 5_000 },
    ]);
    expect(await queued(ws)).toEqual([]);
    expect(await queued(ws, NEXT)).toEqual([]);
  });

  it("on Pro say how far over the month is, and once a month that the forms closed", async () => {
    const { userId, ws } = await person();
    await subscribe(userId, "pro");
    await addAccountUsage(db, ws, "responses", "2026-12", 27_000);
    expect(await queued(ws)).toEqual([{ level: 100, used: 27_000, limit: 25_000, extra: 2_000 }]);
    await addAccountUsage(db, ws, "responses", "2026-12", 48_000);
    expect(await queued(ws)).toEqual([
      { level: "stopped", used: 75_000, limit: 25_000, extra: 50_000 },
    ]);
    expect(await queued(ws)).toEqual([]);
    expect(await queued(ws, NEXT)).toEqual([]);
    await addAccountUsage(db, ws, "responses", "2027-01", 75_000);
    expect(await queued(ws, NEXT)).toMatchObject([{ level: "stopped" }]);
  });
});
