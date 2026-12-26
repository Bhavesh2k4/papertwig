import { type FormDefinition, importSealKey } from "@papertwig/core";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createForm, publishForm } from "./form.ts";
import type { Db } from "./outbox.ts";
import { createProject } from "./project.ts";
import { type NewSubmission, storeSubmission } from "./public-submission.ts";
import { user } from "./schema/auth.ts";
import { submission } from "./schema/submission.ts";
import { testimonial } from "./schema/testimonial.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { responseTestimonial, testimonialFromResponse } from "./testimonial-from-response.ts";
import { ensureWorkspace } from "./workspace.ts";

// Phase 8 slice 5b: a response made into a testimonial. Once per response, only with the
// permission box ticked, never from spam, within the plan's testimonials and projects, and
// only in the workspace's own forms.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(7))));

let drop: () => Promise<void>;
let url: string;
const clients: Client[] = [];
let db: Db;

const def: FormDefinition = {
  layout: "single",
  questions: [
    { id: "words", type: "long_text", label: "What did you like?", required: false },
    { id: "who", type: "short_text", label: "Your name", required: false },
    { id: "stars", type: "rating", label: "Stars", required: false, scale: 5 },
    { id: "ok", type: "testimonial_consent", label: "You may publish it.", required: false },
  ],
};
const picks = { text: ["words"], name: "who", role: "", rating: "stars" };
const ticked = { words: "Lovely tool.", who: "Ada", stars: 5, ok: true };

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
  for (const c of clients) await c.end();
  await drop();
});

async function workspace(): Promise<WorkspaceId> {
  const id = uuidv7();
  await db
    .insert(user)
    .values({ id, name: "Test", email: `${id}@example.test`, emailVerified: true });
  return (await ensureWorkspace(db, id)).id;
}

/** A published form in a new project of the workspace. */
async function liveForm(ws: WorkspaceId) {
  const slug = `tfr-${uuidv7().slice(-12)}`;
  const p = await createProject(ws, db, "pro", { name: "Site", slug });
  if (!p.ok) throw new Error(p.error);
  const f = await createForm(ws, db, { projectId: p.project.id, name: "Say", draft: def });
  if (!f.ok) throw new Error(f.error);
  const r = await publishForm(ws, db, key, "pro", { id: f.id, revision: 0 });
  if (!r.ok) throw new Error(r.error);
  return { ws, id: f.id, versionId: r.versionId, projectId: p.project.id, slug };
}

type Live = Awaited<ReturnType<typeof liveForm>>;

async function respond(
  f: Live,
  answers: Record<string, unknown>,
  over: Partial<NewSubmission> = {},
) {
  const out = await storeSubmission(db, f.ws, {
    formId: f.id,
    versionId: f.versionId,
    idempotencyKey: uuidv7(),
    answers,
    hidden: {},
    variables: {},
    spam: false,
    uploads: [],
    responsesLimit: 1000,
    submissionFileBytes: 1000,
    now: new Date(),
    ...over,
  });
  if (!out.ok || out.duplicate) throw new Error("not stored");
  return out.id;
}

const make = (f: Live, responseId: string, p = picks, on = db) =>
  testimonialFromResponse(f.ws, on, f.id, responseId, p);

const rowsOf = (projectId: string) =>
  db.select().from(testimonial).where(eq(testimonial.projectId, projectId));

/** Testimonials put in directly, to use up the plan's. */
async function fill(f: Live, count: number) {
  for (let i = 0; i < count; i++) {
    await db.insert(testimonial).values({
      id: uuidv7(),
      workspaceId: f.ws,
      projectId: f.projectId,
      rating: 4,
      text: "Good",
      authorName: "Grace",
      consentAt: new Date(),
    });
  }
}

describe("testimonialFromResponse", () => {
  it("makes a waiting testimonial from the picked answers, once", async () => {
    const f = await liveForm(await workspace());
    const id = await respond(f, { ...ticked, words: "  Lovely tool.  " });
    expect(await responseTestimonial(f.ws, db, f.id, id)).toEqual({
      projectSlug: f.slug,
      made: false,
    });
    const made = await make(f, id);
    expect(made).toMatchObject({ ok: true, projectSlug: f.slug });
    const [sent] = await db
      .select({ createdAt: submission.createdAt })
      .from(submission)
      .where(eq(submission.id, id));
    const rows = await rowsOf(f.projectId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      workspaceId: f.ws,
      status: "pending",
      source: "response",
      rating: 5,
      text: "Lovely tool.",
      authorName: "Ada",
      authorRole: null,
      consentBy: null,
      consentAt: sent?.createdAt,
      submitKey: id,
    });
    expect(await responseTestimonial(f.ws, db, f.id, id)).toEqual({
      projectSlug: f.slug,
      made: true,
    });
    expect(await make(f, id)).toEqual({ ok: false, error: "already" });
    expect(await rowsOf(f.projectId)).toHaveLength(1);
  });

  it("makes one without stars when none are picked; other sources still need them", async () => {
    const f = await liveForm(await workspace());
    const { stars: _, ...unrated } = ticked;
    const id = await respond(f, unrated);
    expect(await make(f, id, { ...picks, rating: "" })).toMatchObject({ ok: true });
    const [made] = await rowsOf(f.projectId);
    expect(made).toMatchObject({ source: "response", rating: null, text: "Lovely tool." });
    await expect(
      db.insert(testimonial).values({
        id: uuidv7(),
        workspaceId: f.ws,
        projectId: f.projectId,
        rating: null,
        text: "Good",
        authorName: "Grace",
        consentAt: new Date(),
      }),
    ).rejects.toMatchObject({ cause: { constraint: "testimonial_rating_social" } });
  });

  it("carries the email they proved is theirs, and none that nobody checked", async () => {
    const f = await liveForm(await workspace());
    const proved = await respond(f, ticked, { provedEmail: "ada@example.com" });
    const typed = await respond(f, ticked);
    for (const id of [proved, typed]) expect(await make(f, id)).toMatchObject({ ok: true });
    const emails = (await rowsOf(f.projectId)).map((t) => [t.submitKey, t.authorEmail]);
    expect(new Map(emails as [string, string | null][])).toEqual(
      new Map([
        [proved, "ada@example.com"],
        [typed, null],
      ]),
    );
    await expect(respond(f, ticked, { provedEmail: "Ada@example.com" })).rejects.toThrow();
  });

  it("makes one of two sent at once", async () => {
    const f = await liveForm(await workspace());
    const id = await respond(f, ticked);
    const [a, b] = [await connect(), await connect()];
    const results = await Promise.all([make(f, id, picks, a), make(f, id, picks, b)]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok)).toEqual([{ ok: false, error: "already" }]);
    expect(await rowsOf(f.projectId)).toHaveLength(1);
  });

  it("refuses without the permission box ticked", async () => {
    const f = await liveForm(await workspace());
    const { ok: _, ...unticked } = ticked;
    expect(await make(f, await respond(f, unticked))).toEqual({
      ok: false,
      error: "no_consent",
    });
    expect(await rowsOf(f.projectId)).toEqual([]);
  });

  it("refuses a response marked as spam, and finds no hidden one", async () => {
    const f = await liveForm(await workspace());
    expect(await make(f, await respond(f, ticked, { spam: true }))).toEqual({
      ok: false,
      error: "spam",
    });
    const hidden = await respond(f, ticked, { responsesLimit: 0 });
    expect(await make(f, hidden)).toEqual({ ok: false, error: "not_found" });
    expect(await rowsOf(f.projectId)).toEqual([]);
  });

  it("refuses picks that are not its fitting answers, or too long", async () => {
    const f = await liveForm(await workspace());
    const id = await respond(f, ticked);
    expect(await make(f, id, { ...picks, rating: "words" })).toMatchObject({
      ok: false,
      error: "invalid",
    });
    const long = await respond(f, { ...ticked, who: "x".repeat(101) });
    expect(await make(f, long)).toMatchObject({ ok: false, error: "invalid" });
    expect(await rowsOf(f.projectId)).toEqual([]);
  });

  it("refuses beyond Free's 15 testimonials", async () => {
    const f = await liveForm(await workspace());
    await fill(f, 14);
    expect((await make(f, await respond(f, ticked))).ok).toBe(true);
    expect(await make(f, await respond(f, ticked))).toEqual({
      ok: false,
      error: "full",
      limit: 15,
    });
    expect(await rowsOf(f.projectId)).toHaveLength(15);
  });

  it("refuses for a project locked on the plan", async () => {
    const ws = await workspace();
    await liveForm(ws);
    const second = await liveForm(ws);
    expect(await make(second, await respond(second, ticked))).toEqual({
      ok: false,
      error: "locked",
    });
    expect(await rowsOf(second.projectId)).toEqual([]);
  });

  it("works only within the workspace's own form (A/B isolation)", async () => {
    const a = await liveForm(await workspace());
    const b = await liveForm(await workspace());
    const id = await respond(a, ticked);
    // Workspace B, with A's form, or with its own form and A's response.
    expect(await testimonialFromResponse(b.ws, db, a.id, id, picks)).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await testimonialFromResponse(b.ws, db, b.id, id, picks)).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await responseTestimonial(b.ws, db, a.id, id)).toBeNull();
    // A's other form, not the one answered.
    const other = await liveForm(a.ws);
    expect(await testimonialFromResponse(a.ws, db, other.id, id, picks)).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await rowsOf(a.projectId)).toEqual([]);
    expect(await rowsOf(b.projectId)).toEqual([]);
  });
});

describe("the testimonial table's consent rule", () => {
  it("keeps who confirmed permission empty only for a visitor's or a response's", async () => {
    const f = await liveForm(await workspace());
    const row = {
      workspaceId: f.ws,
      projectId: f.projectId,
      rating: 5,
      text: "Hi",
      authorName: "Ada",
      consentAt: new Date(),
    };
    await expect(
      db.insert(testimonial).values({ ...row, id: uuidv7(), source: "manual" }),
    ).rejects.toThrow();
    await expect(
      db.insert(testimonial).values({ ...row, id: uuidv7(), source: "response" }),
    ).resolves.toBeDefined();
  });
});
