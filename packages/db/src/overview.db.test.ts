import { type FormDefinition, importSealKey } from "@papertwig/core";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { openBoard } from "./feedback.ts";
import { createForm, publishForm } from "./form.ts";
import type { Db } from "./outbox.ts";
import {
  latestActivity,
  pendingTestimonials,
  projectIdeaDays,
  projectResponseDays,
  projectTestimonialDays,
  projectVisitDays,
  projectVisited,
  workspaceResponseDays,
  workspaceWaiting,
} from "./overview.ts";
import { createProject } from "./project.ts";
import { submitIdea } from "./public-board.ts";
import { type NewSubmission, storeSubmission } from "./public-submission.ts";
import { user } from "./schema/auth.ts";
import { board, idea } from "./schema/feedback.ts";
import { testimonial } from "./schema/testimonial.ts";
import { saveDailyStats } from "./stats-rollup.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { ensureWorkspace } from "./workspace.ts";

// Phase 10: a project's Overview counts what its own forms, board and testimonials got, per
// UTC day, and nothing of another project or workspace, spam or hidden past the plan's.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(5))));
const def: FormDefinition = {
  layout: "single",
  questions: [{ id: "name", type: "short_text", label: "Name", required: false }],
};
const FROM = "2026-12-01";

let drop: () => Promise<void>;
let client: Client;
let db: Db;

beforeAll(async () => {
  const created = await createTestDatabase();
  drop = created.drop;
  client = new Client({ connectionString: created.url });
  await client.connect();
  db = drizzle(client);
});

afterAll(async () => {
  await client.end();
  await drop();
});

async function workspace(): Promise<WorkspaceId> {
  const id = uuidv7();
  await db
    .insert(user)
    .values({ id, name: "Test", email: `${id}@example.test`, emailVerified: true });
  return (await ensureWorkspace(db, id)).id;
}

async function newProject(ws: WorkspaceId) {
  const p = await createProject(ws, db, "pro", { name: "Site", slug: `ov-${uuidv7().slice(-12)}` });
  if (!p.ok) throw new Error(p.error);
  return p.project;
}

async function liveForm(ws: WorkspaceId, projectId: string, name: string) {
  const f = await createForm(ws, db, { projectId, name, draft: def });
  if (!f.ok) throw new Error(f.error);
  const r = await publishForm(ws, db, key, "free", { id: f.id, revision: 0 });
  if (!r.ok) throw new Error(r.error);
  return { ws, id: f.id, versionId: r.versionId };
}

async function store(
  f: Awaited<ReturnType<typeof liveForm>>,
  at: string,
  over: Partial<NewSubmission> = {},
) {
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
    now: new Date(at),
    ...over,
  });
  if (!out.ok || out.duplicate) throw new Error("not stored");
}

const said = (ws: WorkspaceId, projectId: string, at: string, over = {}) =>
  db.insert(testimonial).values({
    id: uuidv7(),
    workspaceId: ws,
    projectId,
    rating: 5,
    text: "Good",
    authorName: "Grace",
    consentAt: new Date(at),
    createdAt: new Date(at),
    ...over,
  });

async function suggest(p: { slug: string }, title: string, at: string) {
  const r = await submitIdea(db, key, p.slug, {
    title,
    details: "",
    categoryId: null,
    name: "",
    email: "ada@example.test",
  });
  if (!r.ok) throw new Error(r.error);
  await client.query("update idea set created_at = $1 where id = $2", [at, r.ideaId]);
}

describe("a project's Overview", () => {
  it("counts Inbox responses per form and UTC day, from the first day on", async () => {
    const ws = await workspace();
    const p = await newProject(ws);
    const other = await newProject(ws);
    const a = await liveForm(ws, p.id, "Survey");
    const b = await liveForm(ws, p.id, "Contact");
    const elsewhere = await liveForm(ws, other.id, "Elsewhere");
    await store(a, "2026-11-30T23:59:59Z"); // the day before
    await store(a, "2026-12-01T00:00:00Z");
    await store(a, "2026-12-01T23:59:59Z");
    await store(a, "2026-12-02T00:00:00Z");
    await store(b, "2026-12-02T12:00:00Z");
    await store(a, "2026-12-02T12:00:00Z", { spam: true });
    await store(a, "2026-12-02T12:00:00Z", { responsesLimit: 0 }); // hidden past the plan's
    await store(elsewhere, "2026-12-02T12:00:00Z");

    const rows = await projectResponseDays(ws, db, p.id, FROM);
    expect(rows).toHaveLength(3);
    expect(rows).toEqual(
      expect.arrayContaining([
        { formId: a.id, day: "2026-12-01", n: 2 },
        { formId: a.id, day: "2026-12-02", n: 1 },
        { formId: b.id, day: "2026-12-02", n: 1 },
      ]),
    );
  });

  it("reads the forms' visits, and whether there ever were any", async () => {
    const ws = await workspace();
    const p = await newProject(ws);
    const f = await liveForm(ws, p.id, "Survey");
    expect(await projectVisited(ws, db, p.id)).toBe(false);
    const day = { workspaceId: ws, formId: f.id, starts: 2, completions: 1, questions: {} };
    await saveDailyStats(db, [
      { ...day, day: "2026-10-01", views: 9 },
      { ...day, day: "2026-12-03", views: 4 },
    ]);
    expect(await projectVisitDays(ws, db, p.id, FROM)).toEqual([
      { formId: f.id, day: "2026-12-03", views: 4, starts: 2, completions: 1 },
    ]);
    expect(await projectVisited(ws, db, p.id)).toBe(true);
  });

  it("counts ideas and testimonials, not ones hidden past the plan's", async () => {
    const ws = await workspace();
    const p = await newProject(ws);
    await openBoard(ws, db, key, p.id);
    await suggest(p, "Dark mode", "2026-12-04T10:00:00Z");
    await suggest(p, "Old one", "2026-11-04T10:00:00Z");
    await said(ws, p.id, "2026-12-05T10:00:00Z");
    await said(ws, p.id, "2026-12-05T11:00:00Z", { status: "approved" });
    await said(ws, p.id, "2026-12-05T12:00:00Z", { status: "over_quota" });
    expect(await projectIdeaDays(ws, db, p.id, FROM)).toEqual([{ day: "2026-12-04", n: 1 }]);
    expect(await projectTestimonialDays(ws, db, p.id, FROM)).toEqual([{ day: "2026-12-05", n: 2 }]);
    expect(await pendingTestimonials(ws, db, p.id)).toBe(1);
  });

  it("lists the newest from every tool, without what the owner added", async () => {
    const ws = await workspace();
    const p = await newProject(ws);
    await openBoard(ws, db, key, p.id);
    const f = await liveForm(ws, p.id, "Survey");
    await store(f, "2026-12-01T10:00:00Z");
    await suggest(p, "Dark mode", "2026-12-02T10:00:00Z");
    await said(ws, p.id, "2026-12-03T10:00:00Z");
    await said(ws, p.id, "2026-12-04T10:00:00Z", { source: "import", consentBy: "me" });
    const [b] = await db.select({ id: board.id }).from(board).where(eq(board.projectId, p.id));
    if (!b) throw new Error("no board");
    await db.insert(idea).values({
      id: uuidv7(),
      workspaceId: ws,
      boardId: b.id,
      title: "The owner's own",
      createdAt: new Date("2026-12-05T10:00:00Z"),
    });

    const items = await latestActivity(ws, db, p.id, 5);
    expect(items.map((i) => [i.kind, i.who])).toEqual([
      ["testimonial", "Grace"],
      ["idea", "ada@example.test"],
      ["response", null],
    ]);
    expect(await latestActivity(ws, db, p.id, 1)).toHaveLength(1);
  });

  it("counts responses and what waits for every project of the workspace", async () => {
    const ws = await workspace();
    const a = await newProject(ws);
    const b = await newProject(ws);
    const quiet = await newProject(ws);
    await openBoard(ws, db, key, a.id);
    const one = await liveForm(ws, a.id, "Survey");
    const two = await liveForm(ws, a.id, "Contact");
    const other = await liveForm(ws, b.id, "Survey");
    await store(one, "2026-11-30T12:00:00Z"); // the day before
    await store(one, "2026-12-01T12:00:00Z");
    await store(two, "2026-12-01T13:00:00Z");
    await store(two, "2026-12-01T14:00:00Z", { spam: true });
    await store(other, "2026-12-02T12:00:00Z");
    await suggest(a, "Dark mode", "2026-12-02T10:00:00Z");
    await said(ws, a.id, "2026-12-03T10:00:00Z");
    await said(ws, b.id, "2026-12-03T10:00:00Z");
    await said(ws, b.id, "2026-12-03T10:00:00Z", { status: "approved" });
    await said(ws, b.id, "2026-12-03T10:00:00Z", { status: "over_quota" });

    const rows = await workspaceResponseDays(ws, db, FROM);
    expect(rows).toHaveLength(2);
    expect(rows).toEqual(
      expect.arrayContaining([
        { projectId: a.id, day: "2026-12-01", n: 2 },
        { projectId: b.id, day: "2026-12-02", n: 1 },
      ]),
    );
    const waiting = await workspaceWaiting(ws, db);
    expect([waiting.get(a.id), waiting.get(b.id), waiting.get(quiet.id)]).toEqual([
      2,
      1,
      undefined,
    ]);
  });

  it("shows another workspace nothing of this one's project", async () => {
    const wsA = await workspace();
    const wsB = await workspace();
    const p = await newProject(wsA);
    await openBoard(wsA, db, key, p.id);
    const f = await liveForm(wsA, p.id, "Survey");
    await store(f, "2026-12-01T10:00:00Z");
    await suggest(p, "Dark mode", "2026-12-02T10:00:00Z");
    await said(wsA, p.id, "2026-12-03T10:00:00Z");
    await saveDailyStats(db, [
      {
        workspaceId: wsA,
        formId: f.id,
        day: "2026-12-01",
        views: 5,
        starts: 1,
        completions: 1,
        questions: {},
      },
    ]);
    expect(await latestActivity(wsA, db, p.id, 5)).toHaveLength(3);

    expect(await projectResponseDays(wsB, db, p.id, FROM)).toEqual([]);
    expect(await projectVisitDays(wsB, db, p.id, FROM)).toEqual([]);
    expect(await projectVisited(wsB, db, p.id)).toBe(false);
    expect(await projectIdeaDays(wsB, db, p.id, FROM)).toEqual([]);
    expect(await projectTestimonialDays(wsB, db, p.id, FROM)).toEqual([]);
    expect(await pendingTestimonials(wsB, db, p.id)).toBe(0);
    expect(await latestActivity(wsB, db, p.id, 5)).toEqual([]);
    expect(await workspaceResponseDays(wsB, db, FROM)).toEqual([]);
    expect((await workspaceWaiting(wsB, db)).size).toBe(0);
  });
});
