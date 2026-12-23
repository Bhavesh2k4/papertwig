import { type FormDefinition, importSealKey } from "@papertwig/core";
import { PLANS } from "@papertwig/core/plans";
import { asc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addAccountUsage } from "./account.ts";
import { createForm, publishForm } from "./form.ts";
import type { Db } from "./outbox.ts";
import { createProject } from "./project.ts";
import { storeSubmission } from "./public-submission.ts";
import { accountsToRelease, releaseResponses } from "./release.ts";
import { claimResponseDigest } from "./response-digest.ts";
import { member, organization, user } from "./schema/auth.ts";
import { subscription } from "./schema/billing.ts";
import { submission } from "./schema/submission.ts";
import { webhookDelivery } from "./schema/webhook.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { accountMonth, accountReturned, addUsage, getUsage } from "./usage.ts";
import { createWebhookEndpoint } from "./webhook.ts";
import { setWebhookForms } from "./webhook-forms.ts";
import { ensureWorkspace } from "./workspace.ts";
import { deleteWorkspace } from "./workspace-data.ts";

// Phase 9 slice 5: the responses a plan's month locked come back after an upgrade, or on Pro
// in a new month, oldest first, within the account's limit, once each, and only the account's own.
// How a waitlist's join the list: held-email.db.test.ts.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(7))));
const FREE = PLANS.free.limits.responses; // 1,000
const PRO = PLANS.pro.limits.responses; // 100,000
const [NOV, DEC, JAN] = ["2026-11", "2026-12", "2027-01"] as const;
/** When the checks first run in a month, and a day late in it. */
const start = (month: string) => new Date(`${month}-01T00:07:00Z`);
const late = (month: string) => new Date(`${month}-27T12:00:00Z`);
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

/** On the largest plan, the only one where a new month unlocks earlier ones'. */
async function proAccount() {
  const p = await person();
  await subscribe(p.userId, "pro");
  return p;
}

/** Counts `n` responses in a month without storing them: Pro's 100,000 are too many to. */
async function count(ws: WorkspaceId, month: string, n: number) {
  await addUsage(ws, db, "responses", month, n);
  await addAccountUsage(db, ws, "responses", month, n);
}

async function liveForm(ws: WorkspaceId) {
  const slug = `rel-${uuidv7().slice(-12)}`;
  const p = await createProject(ws, db, "pro", { name: "Site", slug });
  if (!p.ok) throw new Error(p.error);
  const f = await createForm(ws, db, { projectId: p.project.id, name: "Survey", draft: def });
  if (!f.ok) throw new Error(f.error);
  const r = await publishForm(ws, db, key, "pro", { id: f.id, revision: 0 });
  if (!r.ok) throw new Error(r.error);
  return { ws, id: f.id, versionId: r.versionId };
}
type Live = Awaited<ReturnType<typeof liveForm>>;

/**
 * Responses as a month left them: `shown`, then `hidden` past the limit, a minute apart
 * from `day` on, counted as they came (what storeSubmission does one at a time).
 */
async function cameIn(f: Live, month: string, shown: number, hidden = 0, day = 1) {
  const from = `${month}-${String(day).padStart(2, "0")}T01:00:00Z`;
  await db.execute(sql`
    insert into submission (id, workspace_id, form_id, version_id, created_at, answers, hidden,
      status, counted, alerted_at)
    select gen_random_uuid(), ${f.ws}, ${f.id}, ${f.versionId},
      ${from}::timestamptz + n * interval '1 minute', '{}', '{}',
      case when n <= ${shown} then 'accepted' else 'over_quota' end, true, now()
    from generate_series(1, ${shown + hidden}::int) as n`);
  await addUsage(f.ws, db, "responses", month, shown + hidden);
  await addAccountUsage(db, f.ws, "responses", month, shown + hidden);
}

/** One response through the submit code, at `now`, on Free unless told otherwise. */
async function respond(f: Live, now: Date, responsesLimit = FREE, on: Db = db) {
  const out = await storeSubmission(on, f.ws, {
    formId: f.id,
    versionId: f.versionId,
    idempotencyKey: uuidv7(),
    answers: { name: "Ann" },
    hidden: {},
    spam: false,
    uploads: [],
    responsesLimit,
    submissionFileBytes: 1000,
    now,
  });
  if (!out.ok || out.duplicate) throw new Error("not stored");
  return out.status;
}

/** Runs the account's steps until nothing more fits; how many responses showed. */
async function releaseAll(userId: string, now: Date): Promise<number> {
  let shown = 0;
  for (let step = 0; step < 200; step++) {
    const done = await releaseResponses(db, userId, now);
    if (!done) return shown;
    expect(done.shown).toBeLessThanOrEqual(100);
    shown += done.shown;
  }
  throw new Error("never ends");
}

const due = async (userId: string, now: Date) =>
  (await accountsToRelease(db, now)).includes(userId);

/** How many of the form's responses show and hide, and that no hidden one is older. */
async function state(...forms: Live[]) {
  const result = await db.execute<{ shown: number; hidden: number; in_order: boolean | null }>(sql`
    select (count(*) filter (where status = 'accepted'))::int as shown,
      (count(*) filter (where status = 'over_quota'))::int as hidden,
      max(created_at) filter (where status = 'accepted')
        < min(created_at) filter (where status = 'over_quota') as in_order
    from submission where form_id in (${sql.join(
      forms.map((f) => sql`${f.id}`),
      sql`, `,
    )})`);
  const row = result.rows[0];
  return { shown: row?.shown, hidden: row?.hidden, inOrder: row?.in_order };
}

describe("after an upgrade", () => {
  it("shows what this month hid, at no cost to its count, and once", async () => {
    const { userId, ws } = await person();
    const f = await liveForm(ws);
    await cameIn(f, DEC, FREE, 300);
    expect(await due(userId, late(DEC))).toBe(false);
    expect(await releaseResponses(db, userId, late(DEC))).toBeNull();

    await subscribe(userId, "starter");
    expect(await due(userId, late(DEC))).toBe(true);
    expect(await releaseResponses(db, userId, late(DEC))).toEqual({
      shown: 100,
      signups: 0,
      deliveries: 0,
    });
    expect(await state(f)).toEqual({ shown: 1_100, hidden: 200, inOrder: true });
    expect(await releaseAll(userId, late(DEC))).toBe(200);
    expect(await state(f)).toEqual({ shown: 1_300, hidden: 0, inOrder: null });
    expect(await accountMonth(ws, db, "responses", DEC)).toBe(1_300);
    expect(await accountReturned(ws, db, DEC)).toBe(0);

    expect(await due(userId, late(DEC))).toBe(false);
    expect(await releaseResponses(db, userId, late(DEC))).toBeNull();
  });

  it("shows earlier months' too, each within its own month's new limit", async () => {
    const { userId, ws } = await person();
    const f = await liveForm(ws);
    // 10,200 in November: past Starter's 10,000 too. Then 1,050 in December.
    await count(ws, NOV, 9_900);
    await cameIn(f, NOV, 0, 300);
    await cameIn(f, DEC, FREE, 50);
    await subscribe(userId, "starter");
    // November to 10,000 and December's 50. November's other 200 wait for the next upgrade.
    expect(await releaseAll(userId, late(DEC))).toBe(100 + 50);
    expect(await state(f)).toMatchObject({ hidden: 200 });
    expect(await due(userId, start(JAN))).toBe(false);
    expect(await accountMonth(ws, db, "responses", DEC)).toBe(1_050);
    expect(await accountReturned(ws, db, DEC)).toBe(0);
  });
});

describe("in a new month", () => {
  it("they stay locked on Free and Starter, and the month is whole for new ones", async () => {
    const { userId, ws } = await person();
    const f = await liveForm(ws);
    await cameIn(f, NOV, FREE, 300);
    expect(await due(userId, start(DEC))).toBe(false);
    expect(await releaseResponses(db, userId, start(DEC))).toBeNull();
    await cameIn(f, DEC, FREE - 1);
    expect(await respond(f, late(DEC))).toBe("accepted");
    expect(await respond(f, late(DEC))).toBe("over_quota");
    expect(await state(f)).toMatchObject({ shown: 2 * FREE, hidden: 301 });

    await subscribe(userId, "starter");
    await count(ws, NOV, 20_000);
    expect(await releaseAll(userId, start(JAN))).toBe(1); // December's own; November is full
    expect(await state(f)).toMatchObject({ hidden: 300 });
  });

  it("they come back on Pro, which has no plan above it, and use the account's month", async () => {
    const { userId, ws } = await proAccount();
    const f = await liveForm(ws);
    await cameIn(f, NOV, 0, 300);
    await count(ws, NOV, PRO);
    expect(await due(userId, late(NOV))).toBe(false);
    expect(await due(userId, start(DEC))).toBe(true);
    expect(await releaseAll(userId, start(DEC))).toBe(300);
    expect(await state(f)).toMatchObject({ shown: 300, hidden: 0 });
    // The account's month pays; the workspace's own count is of what came in.
    expect(await accountMonth(ws, db, "responses", DEC)).toBe(300);
    expect(await getUsage(ws, db, "responses", DEC)).toBe(0);
    expect(await accountReturned(ws, db, DEC)).toBe(300);
  });

  it("on Pro, only what the month still has room for", async () => {
    const { userId, ws } = await proAccount();
    const f = await liveForm(ws);
    await cameIn(f, NOV, 0, 300);
    await count(ws, NOV, PRO);
    await count(ws, DEC, PRO - 10);
    expect(await releaseAll(userId, late(DEC))).toBe(10);
    expect(await accountMonth(ws, db, "responses", DEC)).toBe(PRO);
    expect(await respond(f, late(DEC), PRO)).toBe("over_quota");
  });

  it("deleting shown responses frees no room: the limit counts what came in", async () => {
    const { userId, ws } = await person();
    const f = await liveForm(ws);
    await cameIn(f, DEC, FREE, 20);
    await db.execute(
      sql`delete from submission where form_id = ${f.id} and status = 'accepted' and created_at < ${`${DEC}-01T03:00:00Z`}`,
    );
    expect(await releaseResponses(db, userId, late(DEC))).toBeNull();
    expect(await state(f)).toMatchObject({ hidden: 20 });
  });
});

describe("the account", () => {
  it("shares the room across the owner's workspaces, oldest first over both", async () => {
    const { userId, ws } = await proAccount();
    const second = await secondWorkspace(userId);
    const [a, b] = [await liveForm(ws), await liveForm(second)];
    await count(ws, NOV, PRO);
    await cameIn(b, NOV, 0, 4, 10);
    await cameIn(a, NOV, 0, 4, 20);
    await count(second, DEC, PRO - 6);
    expect(await releaseAll(userId, late(DEC))).toBe(6);
    expect(await state(b)).toMatchObject({ hidden: 0 });
    expect(await state(a)).toEqual({ shown: 2, hidden: 2, inOrder: true });
    expect(await accountReturned(ws, db, DEC)).toBe(6);
    expect(await accountReturned(second, db, DEC)).toBe(6);
  });

  it("never reaches another owner's responses, even as a member of their workspace", async () => {
    const mine = await person();
    const theirs = await person();
    await db.insert(member).values({
      id: uuidv7(),
      organizationId: theirs.ws,
      userId: mine.userId,
      role: "member",
      createdAt: new Date(),
    });
    await subscribe(mine.userId, "pro");
    const [f, g] = [await liveForm(mine.ws), await liveForm(theirs.ws)];
    await cameIn(f, DEC, 0, 3);
    await cameIn(g, DEC, FREE, 3);
    // Their plan has no room: my Pro doesn't lend them any.
    expect(await due(theirs.userId, late(DEC))).toBe(false);
    expect(await releaseAll(mine.userId, late(DEC))).toBe(3);
    expect(await state(f)).toMatchObject({ hidden: 0 });
    expect(await state(g)).toEqual({ shown: FREE, hidden: 3, inOrder: true });
    expect(await accountMonth(theirs.ws, db, "responses", DEC)).toBe(FREE + 3);
  });

  it("a workspace deleted this month still counts, so less comes back until the next", async () => {
    const { userId, ws } = await proAccount();
    const second = await secondWorkspace(userId);
    const a = await liveForm(ws);
    await cameIn(a, NOV, 0, 100);
    await count(ws, NOV, PRO);
    // Its 49,950 look given back already, so 50 are left of the half that may be.
    await count(second, DEC, PRO / 2 - 50);
    expect((await deleteWorkspace(second, db, key)).ok).toBe(true);
    expect(await releaseAll(userId, late(DEC))).toBe(50);
    expect(await releaseAll(userId, start(JAN))).toBe(50);
  });
});

describe("at the same time", () => {
  it("two runs and new responses never pass the limit, and none shows twice", async () => {
    const { userId, ws } = await proAccount();
    const f = await liveForm(ws);
    await cameIn(f, NOV, 0, 300);
    await count(ws, NOV, PRO);
    await count(ws, DEC, PRO - 50);
    const conns = await Promise.all(Array.from({ length: 7 }, connect));
    const [one, two, ...senders] = conns as [Db, Db, ...Db[]];
    const [first, second, ...arrived] = await Promise.all([
      releaseResponses(one, userId, late(DEC)),
      releaseResponses(two, userId, late(DEC)),
      ...senders.map((c) => respond(f, late(DEC), PRO, c)),
    ]);
    const returned = (first?.shown ?? 0) + (second?.shown ?? 0);
    const accepted = arrived.filter((s) => s === "accepted").length;
    // The month's 50 places, whoever took them.
    expect(returned + accepted).toBe(50);
    expect(await accountReturned(ws, db, DEC)).toBe(returned);
    expect(await accountMonth(ws, db, "responses", DEC)).toBe(PRO - 50 + 5 + returned);
    expect(await state(f)).toMatchObject({ shown: 50, hidden: 300 - returned + 5 - accepted });
    expect(await releaseResponses(db, userId, late(DEC))).toBeNull();
  });
});

describe("a shown response", () => {
  it("goes into the owners' next daily summary", async () => {
    const { userId, ws } = await person();
    const f = await liveForm(ws);
    await cameIn(f, NOV, FREE, 7);
    expect(await db.transaction((tx) => claimResponseDigest(tx, ws))).toBeNull();
    await subscribe(userId, "starter");
    await releaseAll(userId, start(DEC));
    expect(await db.transaction((tx) => claimResponseDigest(tx, ws))).toMatchObject({ total: 7 });
    expect(await db.transaction((tx) => claimResponseDigest(tx, ws))).toBeNull();
  });

  it("goes to the plan's webhooks that take its form", async () => {
    const { userId, ws } = await person();
    const [f, g] = [await liveForm(ws), await liveForm(ws)];
    const made: string[] = [];
    for (const path of ["all", "only-g", "past-the-plan"]) {
      const r = await createWebhookEndpoint(
        ws,
        db,
        key,
        "pro",
        `https://hooks.example.com/${path}`,
      );
      if (!r.ok) throw new Error(r.error);
      made.push(r.endpoint.id);
    }
    const [all = "", onlyG = "", past = ""] = made;
    await setWebhookForms(ws, db, onlyG, { allForms: false, formIds: [g.id] });
    // Three webhooks on Starter, whose three all send; then on Free only the oldest.
    await subscribe(userId, "starter");
    await cameIn(f, DEC, 0, 2);
    await cameIn(g, DEC, 0, 1, 2);
    expect(await releaseResponses(db, userId, late(DEC))).toMatchObject({
      shown: 3,
      deliveries: 7,
    });
    const sent = async (endpointId: string) =>
      (
        await db
          .select({ formId: submission.formId })
          .from(webhookDelivery)
          .innerJoin(submission, eq(submission.id, webhookDelivery.submissionId))
          .where(eq(webhookDelivery.endpointId, endpointId))
          .orderBy(asc(submission.createdAt))
      ).map((r) => r.formId);
    expect(await sent(all)).toEqual([f.id, f.id, g.id]);
    expect(await sent(onlyG)).toEqual([g.id]);
    expect(await sent(past)).toEqual([f.id, f.id, g.id]);

    await db.delete(subscription).where(eq(subscription.userId, userId));
    await cameIn(f, NOV, 0, 1);
    expect(await releaseResponses(db, userId, late(DEC))).toMatchObject({
      shown: 1,
      deliveries: 1,
    });
    expect(await sent(all)).toHaveLength(4);
  });
});
