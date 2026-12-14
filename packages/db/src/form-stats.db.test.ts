import type { FormDefinition } from "@papertwig/core";
import { FormDefinition as FormSchema, importSealKey } from "@papertwig/core";
import type { DailyStats } from "@papertwig/core/form-events";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createForm, deleteForm, publishForm } from "./form.ts";
import { deleteFormStats, readFormStats, readLiveQuestions } from "./form-stats.ts";
import type { Db } from "./outbox.ts";
import { createProject, deleteProject } from "./project.ts";
import { user } from "./schema/auth.ts";
import { statsDaily } from "./schema/stats.ts";
import { saveDailyStats } from "./stats-rollup.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { ensureWorkspace } from "./workspace.ts";
import { deleteWorkspace } from "./workspace-data.ts";

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(9))));
const empty: FormDefinition = { layout: "steps", questions: [] };

let drop: () => Promise<void>;
let client: Client;
let db: Db;
let wsA: WorkspaceId;
let wsB: WorkspaceId;
let projectA: string;
let projectB: string;

async function workspace(): Promise<WorkspaceId> {
  const id = uuidv7();
  await db
    .insert(user)
    .values({ id, name: "Test", email: `${id}@example.test`, emailVerified: true });
  return (await ensureWorkspace(db, id)).id;
}

async function newProject(ws: WorkspaceId): Promise<string> {
  const r = await createProject(ws, db, "pro", { name: "Site", slug: `st-${uuidv7().slice(-12)}` });
  if (!r.ok) throw new Error(r.error);
  return r.project.id;
}

async function make(ws: WorkspaceId, projectId: string): Promise<string> {
  const r = await createForm(ws, db, { projectId, name: "Contact", draft: empty });
  if (!r.ok) throw new Error(r.error);
  return r.id;
}

const stats = (ws: string, formId: string, day: string, over: Partial<DailyStats> = {}) => ({
  workspaceId: ws,
  formId,
  day,
  views: 10,
  starts: 6,
  completions: 3,
  questions: { q1: { seen: 6, passed: 4 } },
  ...over,
});

const rowsOf = async (formId: string) =>
  db.select().from(statsDaily).where(eq(statsDaily.resourceId, formId));

beforeAll(async () => {
  let url: string;
  ({ url, drop } = await createTestDatabase());
  client = new Client({ connectionString: url });
  await client.connect();
  db = drizzle(client);
  wsA = await workspace();
  wsB = await workspace();
  projectA = await newProject(wsA);
  projectB = await newProject(wsB);
});

afterAll(async () => {
  await client.end();
  await drop();
});

describe("stats rollup", () => {
  it("writes a row per form and day, and a second run replaces it (never adds)", async () => {
    const f = await make(wsA, projectA);
    expect(
      await saveDailyStats(db, [stats(wsA, f, "2026-12-13"), stats(wsA, f, "2026-12-14")]),
    ).toBe(2);
    const again = [
      stats(wsA, f, "2026-12-13", { views: 12, questions: { q1: { seen: 7, passed: 5 } } }),
    ];
    expect(await saveDailyStats(db, again)).toBe(1);
    expect(await saveDailyStats(db, again)).toBe(1);
    const days = await readFormStats(wsA, db, f, "2026-12-01");
    expect(days).toEqual([
      {
        day: "2026-12-13",
        views: 12,
        starts: 6,
        completions: 3,
        questions: { q1: { seen: 7, passed: 5 } },
      },
      {
        day: "2026-12-14",
        views: 10,
        starts: 6,
        completions: 3,
        questions: { q1: { seen: 6, passed: 4 } },
      },
    ]);
    expect(await readFormStats(wsA, db, f, "2026-12-14")).toHaveLength(1);
  });

  it("drops rows for a form that does not exist or is in another workspace", async () => {
    const f = await make(wsA, projectA);
    const missing = uuidv7();
    const written = await saveDailyStats(db, [
      stats(wsB, f, "2026-12-13"), // A's form under B's id
      stats(wsA, missing, "2026-12-13"),
      stats("no-such-workspace", f, "2026-12-13"),
    ]);
    expect(written).toBe(0);
    expect(await rowsOf(f)).toEqual([]);
    expect(await rowsOf(missing)).toEqual([]);
  });

  it("keeps counts within the column's range and refuses nothing for big numbers", async () => {
    const f = await make(wsA, projectA);
    await saveDailyStats(db, [stats(wsA, f, "2026-12-13", { views: 1e12, starts: -5 })]);
    const [row] = await rowsOf(f);
    expect(row?.views).toBe(2_147_483_647);
    expect(row?.starts).toBe(0);
  });

  it("writes many forms in one run", async () => {
    const forms = [await make(wsB, projectB), await make(wsB, projectB), await make(wsB, projectB)];
    const many = forms.flatMap((f) => [stats(wsB, f, "2026-12-13"), stats(wsB, f, "2026-12-14")]);
    expect(await saveDailyStats(db, many)).toBe(6);
    expect(await saveDailyStats(db, [])).toBe(0);
  });

  it("refuses a bad resource type, negative counts and non-object questions at the database", async () => {
    const f = await make(wsA, projectA);
    const insert = (over: Record<string, unknown>) =>
      db.insert(statsDaily).values({
        workspaceId: wsA,
        resourceType: "form",
        resourceId: f,
        day: "2026-12-01",
        ...over,
      });
    await expect(insert({ resourceType: "testimonial" })).rejects.toThrow();
    await expect(insert({ views: -1 })).rejects.toThrow();
    await expect(insert({ questions: [] })).rejects.toThrow();
    await insert({});
    await expect(insert({})).rejects.toThrow(); // one row per form and day
  });
});

describe("form stats tenant guard", () => {
  it("another workspace cannot read or delete a form's stats", async () => {
    const f = await make(wsA, projectA);
    await saveDailyStats(db, [stats(wsA, f, "2026-12-13")]);
    expect(await readFormStats(wsB, db, f, "2026-01-01")).toEqual([]);
    await db.transaction((tx) => deleteFormStats(wsB, tx, [f]));
    expect(await readFormStats(wsA, db, f, "2026-01-01")).toHaveLength(1);
    await db.transaction((tx) => deleteFormStats(wsA, tx, [f]));
    expect(await readFormStats(wsA, db, f, "2026-01-01")).toEqual([]);
  });
});

describe("deleting forms deletes their stats", () => {
  it("with the form, its project or its workspace, and nothing else", async () => {
    const ws = await workspace();
    const p1 = await newProject(ws);
    const p2 = await newProject(ws);
    const [a, b, c] = [await make(ws, p1), await make(ws, p1), await make(ws, p2)];
    const other = await make(wsA, projectA);
    await saveDailyStats(db, [
      stats(ws, a, "2026-12-13"),
      stats(ws, b, "2026-12-13"),
      stats(ws, c, "2026-12-13"),
      stats(wsA, other, "2026-12-13"),
    ]);

    expect((await deleteForm(ws, db, key, a)).ok).toBe(true);
    expect(await rowsOf(a)).toEqual([]);
    expect(await rowsOf(b)).toHaveLength(1);

    expect((await deleteProject(ws, db, key, p1)).ok).toBe(true);
    expect(await rowsOf(b)).toEqual([]);
    expect(await rowsOf(c)).toHaveLength(1);

    expect((await deleteWorkspace(ws, db, key)).ok).toBe(true);
    expect(await rowsOf(c)).toEqual([]);
    expect(await rowsOf(other)).toHaveLength(1);
    const left = await db.execute(
      sql`select count(*)::int as n from stats_daily where workspace_id = ${ws}`,
    );
    expect(left.rows[0]).toEqual({ n: 0 });
  });
});

describe("readLiveQuestions", () => {
  const withQuestions = FormSchema.parse({
    layout: "steps",
    questions: [
      { id: "name", type: "short_text", label: "Name", required: false },
      { id: "why", type: "short_text", label: "Why", required: false },
    ],
  });

  it("gives the live version's questions, null for a draft or another workspace's form", async () => {
    const created = await createForm(wsA, db, {
      projectId: projectA,
      name: "Live",
      draft: withQuestions,
    });
    if (!created.ok) throw new Error(created.error);
    expect(await readLiveQuestions(wsA, db, created.id)).toBeNull();
    const published = await publishForm(wsA, db, key, "free", { id: created.id, revision: 0 });
    expect(published.ok).toBe(true);
    const questions = await readLiveQuestions(wsA, db, created.id);
    expect(questions?.map((q) => [q.id, q.label])).toEqual([
      ["name", "Name"],
      ["why", "Why"],
    ]);
    expect(await readLiveQuestions(wsB, db, created.id)).toBeNull();
  });
});
