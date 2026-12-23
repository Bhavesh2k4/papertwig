import { importSealKey, unseal } from "@papertwig/core";
import type { DailyStats } from "@papertwig/core/form-events";
import { noticeJobId } from "@papertwig/core/usage-notice";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createForm } from "./form.ts";
import type { Db } from "./outbox.ts";
import { createProject } from "./project.ts";
import { user } from "./schema/auth.ts";
import { subscription } from "./schema/billing.ts";
import { outbox } from "./schema/outbox.ts";
import { saveDailyStats } from "./stats-rollup.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { monthViews } from "./usage-views.ts";
import { queueViewsNotices } from "./views-notice.ts";
import { ensureWorkspace } from "./workspace.ts";

// Slice 4b: a month's views are the sum of its stats_daily rows, and the 80% and 100%
// notices are queued once per workspace, month and level.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(7))));

let drop: () => Promise<void>;
let client: Client;
let db: Db;

/** A workspace with one project and two forms (the rollup keeps rows of real forms only). */
async function workspace(): Promise<{ ws: WorkspaceId; userId: string; forms: string[] }> {
  const userId = uuidv7();
  await db
    .insert(user)
    .values({ id: userId, name: "Test", email: `${userId}@example.test`, emailVerified: true });
  const ws = (await ensureWorkspace(db, userId)).id;
  const project = await createProject(ws, db, "pro", {
    name: "Site",
    slug: `uv-${uuidv7().slice(-12)}`,
  });
  if (!project.ok) throw new Error(project.error);
  const forms: string[] = [];
  for (const name of ["One", "Two"]) {
    const made = await createForm(ws, db, {
      projectId: project.project.id,
      name,
      draft: { layout: "steps", questions: [] },
    });
    if (!made.ok) throw new Error(made.error);
    forms.push(made.id);
  }
  return { ws, userId, forms };
}

const day = (ws: string, formId: string, d: string, views: number): DailyStats => ({
  workspaceId: ws,
  formId,
  day: d,
  views,
  starts: 0,
  completions: 0,
  questions: {},
});

const noticesOf = (ws: string) => db.select().from(outbox).where(eq(outbox.workspaceId, ws));

beforeAll(async () => {
  let url: string;
  ({ url, drop } = await createTestDatabase());
  client = new Client({ connectionString: url });
  await client.connect();
  db = drizzle(client);
});

afterAll(async () => {
  await client.end();
  await drop();
});

describe("month views", () => {
  it("sums the workspace's rows in the month only, and no other workspace's", async () => {
    const a = await workspace();
    const b = await workspace();
    const [f1 = "", f2 = ""] = a.forms;
    await saveDailyStats(db, [
      day(a.ws, f1, "2026-11-30", 1_000),
      day(a.ws, f1, "2026-12-01", 100),
      day(a.ws, f2, "2026-12-31", 20),
      day(a.ws, f1, "2027-01-01", 5_000),
      day(b.ws, b.forms[0] ?? "", "2026-12-15", 7),
    ]);
    expect(await monthViews(a.ws, db, "2026-12")).toBe(120);
    expect(await monthViews(b.ws, db, "2026-12")).toBe(7);
    expect(await monthViews(a.ws, db, "2027-02")).toBe(0);
  });
});

describe("views notices", () => {
  it("queues 80% then 100% once each, by the workspace's own plan", async () => {
    const free = await workspace();
    const starter = await workspace();
    await db.insert(subscription).values({
      userId: starter.userId,
      provider: "dodo",
      providerCustomerId: `cus_${uuidv7()}`,
      providerSubscriptionId: `sub_${uuidv7()}`,
      planKey: "starter",
      status: "active",
    });
    const form = free.forms[0] ?? "";
    // Free's 50,000: 45,000 is 90%. Starter's 250,000: 45,000 is under 80%.
    await saveDailyStats(db, [
      day(free.ws, form, "2030-03-01", 45_000),
      day(starter.ws, starter.forms[0] ?? "", "2030-03-01", 45_000),
    ]);

    const first = await queueViewsNotices(db, key, "2030-03");
    expect(first).toEqual([await noticeJobId(free.ws, "2030-03", 80)]);
    expect(await queueViewsNotices(db, key, "2030-03")).toEqual([]);
    expect(await noticesOf(starter.ws)).toEqual([]);

    // The rollup replaces the day's row: now past 100%.
    await saveDailyStats(db, [day(free.ws, form, "2030-03-01", 50_001)]);
    expect(await queueViewsNotices(db, key, "2030-03")).toEqual([
      await noticeJobId(free.ws, "2030-03", 100),
    ]);
    expect(await queueViewsNotices(db, key, "2030-03")).toEqual([]);
    const rows = await noticesOf(free.ws);
    expect(rows.map((r) => r.topic)).toEqual(["usage.views_notice", "usage.views_notice"]);

    // A new month starts again.
    await saveDailyStats(db, [day(free.ws, form, "2030-04-02", 40_000)]);
    expect(await queueViewsNotices(db, key, "2030-04")).toEqual([
      await noticeJobId(free.ws, "2030-04", 80),
    ]);
  });

  it("at 3 times the plan's, one alert a month for us beside the owner's notice", async () => {
    const [far, near] = [await workspace(), await workspace()];
    const views = (w: typeof far, d: string, n: number) => day(w.ws, w.forms[0] ?? "", d, n);
    await saveDailyStats(db, [
      views(far, "2031-05-01", 149_999),
      views(near, "2031-05-01", 60_000),
    ]);
    await queueViewsNotices(db, key, "2031-05");
    const alertsOf = async (ws: string) =>
      (await noticesOf(ws)).filter((r) => r.topic === "usage.views_alert");
    expect(await alertsOf(far.ws)).toEqual([]);

    await saveDailyStats(db, [views(far, "2031-05-01", 150_000)]);
    const id = await noticeJobId(far.ws, "2031-05", "alert");
    expect(await queueViewsNotices(db, key, "2031-05")).toEqual([id]);
    const [alert] = await alertsOf(far.ws);
    expect(alert).toMatchObject({ id, workspaceId: far.ws });
    expect(await unseal(key, id, alert?.payload)).toEqual({
      period: "2031-05",
      used: 150_000,
      limit: 50_000,
    });
    // More views the same month: no second one. Another account's month is its own.
    await saveDailyStats(db, [views(far, "2031-05-02", 900_000)]);
    expect(await queueViewsNotices(db, key, "2031-05")).toEqual([]);
    expect(await alertsOf(near.ws)).toEqual([]);

    await saveDailyStats(db, [views(far, "2031-06-01", 400_000)]);
    expect(await queueViewsNotices(db, key, "2031-06")).toEqual([
      await noticeJobId(far.ws, "2031-06", 100),
      await noticeJobId(far.ws, "2031-06", "alert"),
    ]);
  });
});
