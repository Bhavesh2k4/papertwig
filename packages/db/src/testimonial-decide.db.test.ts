import { FilesDeletePayload, importSealKey, unseal } from "@papertwig/core";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "./outbox.ts";
import { createProject, type Project } from "./project.ts";
import { saveTestimonial } from "./public-testimonial.ts";
import { user } from "./schema/auth.ts";
import { outbox } from "./schema/outbox.ts";
import { testimonial } from "./schema/testimonial.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { setTestimonialsOpen, testimonialOverview } from "./testimonial.ts";
import { deleteTestimonials, setTestimonialStatus } from "./testimonial-decide.ts";
import { ensureWorkspace } from "./workspace.ts";

// Dandelion Testimonials, slice 3: the approval queue's approve, reject and delete; the
// tabs' counts; a delete's photos going by one files.delete job; A/B isolation.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(5))));

let drop: () => Promise<void>;
let url: string;
const clients: Client[] = [];
let db: Db;
let n = 0;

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

async function person(): Promise<WorkspaceId> {
  const userId = uuidv7();
  await db
    .insert(user)
    .values({ id: userId, name: "Test", email: `${userId}@example.test`, emailVerified: true });
  return (await ensureWorkspace(db, userId)).id;
}

async function project(ws: WorkspaceId): Promise<Project> {
  const r = await createProject(ws, db, "pro", {
    name: "Acme",
    slug: `queue-${++n}-${uuidv7().slice(-6)}`,
  });
  if (!r.ok) throw new Error(r.error);
  await setTestimonialsOpen(ws, db, r.project.id, true);
  return r.project;
}

/** A visitor's testimonial, with a photo or not; its id. */
async function sent(p: Project, photo = false): Promise<string> {
  const id = uuidv7();
  const saved = await saveTestimonial(
    db,
    p.slug,
    id,
    { rating: 5, text: "Lovely", name: "Ada", role: "", submitKey: uuidv7() },
    photo ? { contentType: "image/png", size: 10 } : null,
  );
  if (!saved.ok) throw new Error(saved.error);
  return id;
}

const statusOf = async (id: string) =>
  (await db.select({ s: testimonial.status }).from(testimonial).where(eq(testimonial.id, id)))[0]
    ?.s;

async function filesJobs(ws: string) {
  const rows = await db
    .select()
    .from(outbox)
    .where(and(eq(outbox.workspaceId, ws), eq(outbox.topic, "files.delete")));
  return Promise.all(
    rows.map(async (r) => FilesDeletePayload.parse(await unseal(key, r.id, r.payload))),
  );
}

describe("setTestimonialStatus", () => {
  it("approves and rejects either way, counting only those that changed", async () => {
    const ws = await person();
    const p = await project(ws);
    const [a, b, c] = [await sent(p), await sent(p), await sent(p)];
    expect((await setTestimonialStatus(ws, db, key, p.id, [a, b], "approved")).changed).toBe(2);
    expect((await setTestimonialStatus(ws, db, key, p.id, [a, b], "approved")).changed).toBe(0);
    expect((await setTestimonialStatus(ws, db, key, p.id, [b, c], "rejected")).changed).toBe(2);
    expect((await setTestimonialStatus(ws, db, key, p.id, [c], "approved")).changed).toBe(1);
    expect([await statusOf(a), await statusOf(b), await statusOf(c)]).toEqual([
      "approved",
      "rejected",
      "approved",
    ]);
    // An approved one has its consent (every row does: a database check).
    const approved = await db.select().from(testimonial).where(eq(testimonial.status, "approved"));
    expect(approved.every((r) => r.consentAt instanceof Date)).toBe(true);
  });

  it("leaves another project's testimonial and unknown ids alone", async () => {
    const ws = await person();
    const p = await project(ws);
    // Free's second project is locked, so its testimonial is put in directly.
    const other = await project(ws);
    const theirs = uuidv7();
    await db.insert(testimonial).values({
      id: theirs,
      workspaceId: ws,
      projectId: other.id,
      rating: 4,
      text: "Good",
      authorName: "Grace",
      consentAt: new Date(),
    });
    expect(
      (await setTestimonialStatus(ws, db, key, p.id, [theirs, uuidv7()], "approved")).changed,
    ).toBe(0);
    expect(await statusOf(theirs)).toBe("pending");
  });
});

describe("the queue's tabs", () => {
  it("counts each status and lists one of them, newest first", async () => {
    const ws = await person();
    const p = await project(ws);
    const [a, b, c] = [await sent(p), await sent(p), await sent(p)];
    await setTestimonialStatus(ws, db, key, p.id, [a, c], "approved");
    await setTestimonialStatus(ws, db, key, p.id, [b], "rejected");
    const approved = await testimonialOverview(ws, db, p.id, { show: "approved", q: "" });
    expect(approved?.counts).toEqual({ pending: 0, approved: 2, rejected: 1 });
    expect(approved?.total).toBe(3);
    expect(approved?.testimonials.map((t) => t.id)).toEqual([c, a]);
    expect((await testimonialOverview(ws, db, p.id))?.testimonials).toEqual([]);
  });
});

describe("deleteTestimonials", () => {
  it("deletes whatever their status, freeing places under the plan's cap", async () => {
    const ws = await person();
    const p = await project(ws);
    const ids: string[] = [];
    for (let i = 0; i < 15; i++) ids.push(await sent(p)); // Free's 15
    await setTestimonialStatus(ws, db, key, p.id, ids.slice(0, 2), "approved");
    // One more waits hidden, so it takes the first of the freed places.
    const hidden = await sent(p);
    expect(await statusOf(hidden)).toBe("over_quota");
    expect(await deleteTestimonials(ws, db, key, p.id, ids.slice(0, 3))).toEqual({
      deleted: 3,
      jobIds: [],
    });
    expect(await statusOf(hidden)).toBe("pending");
    expect((await testimonialOverview(ws, db, p.id))?.total).toBe(13);
    expect(await statusOf(await sent(p))).toBe("pending");
  });

  it("queues one files.delete job naming only those with a photo, none without", async () => {
    const ws = await person();
    const p = await project(ws);
    const [withPhoto, without, another] = [await sent(p, true), await sent(p), await sent(p, true)];
    const r = await deleteTestimonials(ws, db, key, p.id, [withPhoto, without, another]);
    expect(r.deleted).toBe(3);
    expect(r.jobIds).toHaveLength(1);
    const jobs = await filesJobs(ws);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.avatars.map((x) => x.testimonialId).sort()).toEqual(
      [withPhoto, another].sort(),
    );
    expect(jobs[0]?.avatars.every((x) => x.projectId === p.id)).toBe(true);
    // Nothing left to delete: no job, none deleted.
    expect(await deleteTestimonials(ws, db, key, p.id, [withPhoto])).toEqual({
      deleted: 0,
      jobIds: [],
    });
    expect(await filesJobs(ws)).toHaveLength(1);
  });

  it("ends deleted when a delete and an approve race", async () => {
    const ws = await person();
    const p = await project(ws);
    const id = await sent(p);
    const [a, b] = [await connect(), await connect()];
    const [deleted, approved] = await Promise.all([
      deleteTestimonials(ws, a, key, p.id, [id]),
      setTestimonialStatus(ws, b, key, p.id, [id], "approved"),
    ]);
    expect(deleted.deleted).toBe(1);
    expect(approved.changed).toBeLessThanOrEqual(1);
    expect(await statusOf(id)).toBeUndefined();
  });
});

describe("workspace A cannot decide B's testimonials", () => {
  it("approves, rejects and deletes nothing of another workspace's", async () => {
    const a = await person();
    const b = await person();
    const pa = await project(a);
    const id = await sent(pa, true);
    expect((await setTestimonialStatus(b, db, key, pa.id, [id], "approved")).changed).toBe(0);
    expect((await setTestimonialStatus(b, db, key, pa.id, [id], "rejected")).changed).toBe(0);
    expect(await deleteTestimonials(b, db, key, pa.id, [id])).toEqual({ deleted: 0, jobIds: [] });
    expect(await statusOf(id)).toBe("pending");
    expect(await filesJobs(b)).toEqual([]);
    expect(await testimonialOverview(b, db, pa.id, { show: "approved", q: "" })).toBeNull();
  });
});
