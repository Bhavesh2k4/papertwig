import { currentPeriod, type FormDefinition, importSealKey } from "@papertwig/core";
import type { DailyStats } from "@papertwig/core/form-events";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addDomain } from "./custom-domain.ts";
import { createForm, publishForm } from "./form.ts";
import type { Db } from "./outbox.ts";
import { accountProjectCount, createProject, listProjects } from "./project.ts";
import { storeSubmission } from "./public-submission.ts";
import { insertUpload } from "./public-upload.ts";
import { takeEmail } from "./public-waitlist.ts";
import { member, organization, user } from "./schema/auth.ts";
import { subscription } from "./schema/billing.ts";
import { outbox } from "./schema/outbox.ts";
import { saveDailyStats } from "./stats-rollup.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { accountMonth, getUsage } from "./usage.ts";
import { monthViews } from "./usage-views.ts";
import { queueViewsNotices } from "./views-notice.ts";
import {
  accountWebhookCount,
  createWebhookEndpoint,
  listWebhookEndpoints,
  setWebhookActive,
} from "./webhook.ts";
import { ensureWorkspace } from "./workspace.ts";
import { deleteWorkspace } from "./workspace-data.ts";

// Phase 6b slice 1: the plan's limits count all of an owner's workspaces together. Two
// workspaces of one owner share one allowance; another owner's do not. Until slice 2 adds
// "New workspace", a second workspace is made here the way that will: an organization and
// an owner membership.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(7))));
const PERIOD = currentPeriod(new Date());
const def: FormDefinition = {
  layout: "single",
  questions: [{ id: "name", type: "short_text", label: "Name", required: false }],
};

let drop: () => Promise<void>;
let url: string;
let client: Client;
let db: Db;

beforeAll(async () => {
  ({ url, drop } = await createTestDatabase());
  client = new Client({ connectionString: url });
  await client.connect();
  db = drizzle(client);
});

afterAll(async () => {
  await client.end();
  await drop();
});

/** A person with their first workspace. */
async function person(): Promise<{ userId: string; ws: WorkspaceId }> {
  const userId = uuidv7();
  await db
    .insert(user)
    .values({ id: userId, name: "Test", email: `${userId}@example.test`, emailVerified: true });
  return { userId, ws: (await ensureWorkspace(db, userId)).id };
}

/** Another workspace the person owns (slice 2's "New workspace"). */
async function secondWorkspace(userId: string): Promise<WorkspaceId> {
  const id = uuidv7();
  const now = new Date();
  await db.insert(organization).values({ id, name: "Second", slug: id, createdAt: now });
  await db
    .insert(member)
    .values({ id: uuidv7(), organizationId: id, userId, role: "owner", createdAt: now });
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

async function project(ws: WorkspaceId) {
  const p = await createProject(ws, db, "pro", { name: "Site", slug: `ac-${uuidv7().slice(-12)}` });
  if (!p.ok) throw new Error(p.error);
  return p.project;
}

/** A published form in a new project of `ws`. */
async function liveForm(ws: WorkspaceId) {
  const p = await project(ws);
  const f = await createForm(ws, db, { projectId: p.id, name: "Survey", draft: def });
  if (!f.ok) throw new Error(f.error);
  const r = await publishForm(ws, db, key, "pro", { id: f.id, revision: 0 });
  if (!r.ok) throw new Error(r.error);
  return { ws, id: f.id, versionId: r.versionId };
}

const respond = (f: Awaited<ReturnType<typeof liveForm>>, responsesLimit: number) =>
  storeSubmission(db, f.ws, {
    formId: f.id,
    versionId: f.versionId,
    idempotencyKey: uuidv7(),
    answers: { name: "Ann" },
    hidden: {},
    spam: false,
    uploads: [],
    responsesLimit,
    submissionFileBytes: 1000,
    now: new Date(),
  });
const statusOf = async (r: ReturnType<typeof respond>) => {
  const out = await r;
  return out.ok && !out.duplicate ? out.status : out;
};

describe("projects", () => {
  it("are limited across the owner's workspaces, not another owner's", async () => {
    const a = await person();
    const b = await secondWorkspace(a.userId);
    const other = await person();
    // Free has one project.
    expect(
      (await createProject(a.ws, db, "free", { name: "A", slug: `a-${uuidv7().slice(-12)}` })).ok,
    ).toBe(true);
    expect(
      await createProject(b, db, "free", { name: "B", slug: `b-${uuidv7().slice(-12)}` }),
    ).toEqual({
      ok: false,
      error: "limit_reached",
      limit: 1,
    });
    expect(
      (await createProject(other.ws, db, "free", { name: "C", slug: `c-${uuidv7().slice(-12)}` }))
        .ok,
    ).toBe(true);
    expect(await accountProjectCount(b, db)).toBe(1);
    expect(await accountProjectCount(other.ws, db)).toBe(1);
  });

  it("let only one of two creates at once, in two workspaces, take the last place", async () => {
    const a = await person();
    const b = await secondWorkspace(a.userId);
    const second = new Client({ connectionString: url });
    await second.connect();
    try {
      const results = await Promise.all([
        createProject(a.ws, db, "free", { name: "A", slug: `a-${uuidv7().slice(-12)}` }),
        createProject(b, drizzle(second), "free", { name: "B", slug: `b-${uuidv7().slice(-12)}` }),
      ]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
    } finally {
      await second.end();
    }
  });

  it("count the account's older projects for locking, oldest first", async () => {
    const a = await person();
    const b = await secondWorkspace(a.userId);
    const first = await project(a.ws);
    const middle = await project(b);
    const last = await project(a.ws);
    expect((await listProjects(a.ws, db)).map((p) => [p.id, p.older])).toEqual([
      [first.id, 0],
      [last.id, 2],
    ]);
    expect((await listProjects(b, db)).map((p) => [p.id, p.older])).toEqual([[middle.id, 1]]);
    // Another owner's projects never count.
    const other = await person();
    expect((await listProjects(other.ws, db)).length).toBe(0);
    const theirs = await project(other.ws);
    expect((await listProjects(other.ws, db)).map((p) => [p.id, p.older])).toEqual([
      [theirs.id, 0],
    ]);
  });
});

describe("responses", () => {
  it("share the month across the owner's workspaces; another owner has their own", async () => {
    const a = await person();
    const b = await secondWorkspace(a.userId);
    const other = await person();
    const fa = await liveForm(a.ws);
    const fb = await liveForm(b);
    const fo = await liveForm(other.ws);
    expect(await statusOf(respond(fa, 2))).toBe("accepted");
    expect(await statusOf(respond(fb, 2))).toBe("accepted");
    expect(await statusOf(respond(fa, 2))).toBe("over_quota");
    expect(await statusOf(respond(fo, 2))).toBe("accepted");
    expect(await accountMonth(a.ws, db, "responses", PERIOD)).toBe(3);
    expect(await accountMonth(b, db, "responses", PERIOD)).toBe(3);
    expect(await accountMonth(other.ws, db, "responses", PERIOD)).toBe(1);
    // Each workspace keeps its own count too.
    expect(await getUsage(a.ws, db, "responses", PERIOD)).toBe(2);
    expect(await getUsage(b, db, "responses", PERIOD)).toBe(1);
  });

  it("stay counted for the month after a workspace is deleted", async () => {
    const a = await person();
    const b = await secondWorkspace(a.userId);
    await statusOf(respond(await liveForm(b), 10));
    await statusOf(respond(await liveForm(b), 10));
    const deleted = await deleteWorkspace(b, db, key);
    expect(deleted.ok).toBe(true);
    expect(await accountMonth(a.ws, db, "responses", PERIOD)).toBe(2);
  });
});

describe("emails", () => {
  it("take from one allowance across the owner's workspaces", async () => {
    const a = await person();
    const b = await secondWorkspace(a.userId);
    const other = await person();
    const take = (ws: string) => db.transaction((tx) => takeEmail(tx, ws, PERIOD, 2));
    expect(await take(a.ws)).toBe(true);
    expect(await take(b)).toBe(true);
    expect(await take(a.ws)).toBe(false);
    expect(await take(other.ws)).toBe(true);
    expect(await accountMonth(a.ws, db, "emails", PERIOD)).toBe(2);
    expect(await getUsage(b, db, "emails", PERIOD)).toBe(1);
  });
});

describe("storage", () => {
  it("is shared across the owner's workspaces", async () => {
    const a = await person();
    const b = await secondWorkspace(a.userId);
    const fa = await liveForm(a.ws);
    const fb = await liveForm(b);
    const put = (f: typeof fa) =>
      insertUpload(
        db,
        f.ws,
        {
          id: uuidv7(),
          formId: f.id,
          questionId: null,
          purpose: "picture",
          name: "a.png",
          size: 100,
          contentType: "image/png",
        },
        150,
      );
    expect(await put(fa)).toEqual({ ok: true });
    expect(await put(fb)).toEqual({ ok: false, error: "over_storage" });
    const other = await person();
    expect(await put(await liveForm(other.ws))).toEqual({ ok: true });
  });
});

describe("webhooks", () => {
  it("are limited across the account, and the oldest active ones send", async () => {
    const a = await person();
    const b = await secondWorkspace(a.userId);
    const hook = "https://hooks.example.com/a";
    expect((await createWebhookEndpoint(a.ws, db, key, "free", hook)).ok).toBe(true);
    expect(await createWebhookEndpoint(b, db, key, "free", hook)).toMatchObject({
      ok: false,
      limit: 1,
    });
    // On Pro both are made; B's is second in the account.
    expect((await createWebhookEndpoint(b, db, key, "pro", hook)).ok).toBe(true);
    expect((await listWebhookEndpoints(a.ws, db)).map((e) => e.olderActive)).toEqual([0]);
    expect((await listWebhookEndpoints(b, db)).map((e) => e.olderActive)).toEqual([1]);
  });

  it("are counted over the owner's workspaces, on or off, and no one else's", async () => {
    const a = await person();
    const b = await secondWorkspace(a.userId);
    const other = await person();
    for (const ws of [a.ws, b, other.ws]) {
      const made = await createWebhookEndpoint(ws, db, key, "pro", "https://hooks.example.com/a");
      if (!made.ok) throw new Error(made.error);
      if (ws === b) await setWebhookActive(b, db, made.endpoint.id, false);
    }
    expect(await accountWebhookCount(a.ws, db)).toBe(2);
    expect(await accountWebhookCount(b, db)).toBe(2);
    expect(await accountWebhookCount(other.ws, db)).toBe(1);
  });
});

describe("custom domains", () => {
  it("share the plan's slots across the owner's workspaces", async () => {
    const a = await person();
    const b = await secondWorkspace(a.userId);
    await subscribe(a.userId, "starter"); // one custom domain
    const host = () => `x${uuidv7().slice(-10)}.example.com`;
    const pa = await project(a.ws);
    const pb = await project(b);
    expect((await addDomain(a.ws, db, key, { projectId: pa.id, hostname: host() })).ok).toBe(true);
    expect(await addDomain(b, db, key, { projectId: pb.id, hostname: host() })).toMatchObject({
      ok: false,
      error: "limit",
      allowance: 1,
    });
  });
});

describe("views", () => {
  const day = (ws: string, formId: string, views: number): DailyStats => ({
    workspaceId: ws,
    formId,
    day: `${PERIOD}-01`,
    views,
    starts: 0,
    completions: 0,
    questions: {},
  });

  it("add up across the account, with one notice per account on its first workspace", async () => {
    const a = await person();
    const b = await secondWorkspace(a.userId);
    const other = await person();
    const fa = await liveForm(a.ws);
    const fb = await liveForm(b);
    const fo = await liveForm(other.ws);
    // Free's 50,000: 25,000 + 20,000 is 90% together, though neither is 80% alone.
    await saveDailyStats(db, [
      day(a.ws, fa.id, 25_000),
      day(b, fb.id, 20_000),
      day(other.ws, fo.id, 5_000),
    ]);
    expect(await monthViews(a.ws, db, PERIOD)).toBe(45_000);
    expect(await monthViews(b, db, PERIOD)).toBe(45_000);
    expect(await monthViews(other.ws, db, PERIOD)).toBe(5_000);
    await queueViewsNotices(db, key, PERIOD);
    const rows = async (ws: string) =>
      (await db.select().from(outbox).where(eq(outbox.workspaceId, ws))).filter(
        (r) => r.topic === "usage.views_notice",
      );
    expect(await rows(a.ws)).toHaveLength(1);
    expect(await rows(b)).toHaveLength(0);
    expect(await rows(other.ws)).toHaveLength(0);
  });
});
