import { FilesDeletePayload, importSealKey, unseal } from "@papertwig/core";
import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "./outbox.ts";
import { createProject, deleteProject, type Project } from "./project.ts";
import { collectionOfSlug, findServedAvatar, saveTestimonial } from "./public-testimonial.ts";
import { member, organization, user } from "./schema/auth.ts";
import { outbox } from "./schema/outbox.ts";
import { testimonial } from "./schema/testimonial.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import {
  addTestimonials,
  findAvatarForLink,
  type NewTestimonial,
  setTestimonialsOpen,
  testimonialOverview,
} from "./testimonial.ts";
import { ensureWorkspace } from "./workspace.ts";
import { deleteWorkspace } from "./workspace-data.ts";

// Dandelion Testimonials, slice 1: the collection form's store, the dashboard's reads and
// switch, the plan's cap across an account, A/B isolation and avatar cleanup on delete.
// Slice 2: the owner's add and CSV import, with their permission recorded.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(5))));

let drop: () => Promise<void>;
let url: string;
const clients: Client[] = [];
let db: Db;
let n = 0;

async function connect(): Promise<{ client: Client; db: Db }> {
  const client = new Client({ connectionString: url });
  await client.connect();
  clients.push(client);
  return { client, db: drizzle(client) };
}

beforeAll(async () => {
  ({ url, drop } = await createTestDatabase());
  db = (await connect()).db;
});

afterAll(async () => {
  for (const c of clients) await c.end();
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
  const now = new Date();
  await db.insert(organization).values({ id, name: "Second", slug: id, createdAt: now });
  await db
    .insert(member)
    .values({ id: uuidv7(), organizationId: id, userId, role: "owner", createdAt: now });
  return id as WorkspaceId;
}

/** A project with its collection form on. "pro" only lets it be made past Free's one. */
async function project(ws: WorkspaceId, open = true): Promise<Project> {
  const r = await createProject(ws, db, "pro", {
    name: "Acme",
    slug: `love-${++n}-${uuidv7().slice(-6)}`,
  });
  if (!r.ok) throw new Error(r.error);
  if (open) await setTestimonialsOpen(ws, db, r.project.id, true);
  return r.project;
}

const input = (text = "Lovely tool") => ({
  rating: 5,
  text,
  name: "Ada Lovelace",
  role: "",
  submitKey: uuidv7(),
});
const PNG = { contentType: "image/png" as const, size: 120 };

/** A testimonial put in directly, for a project the form could not take one for (locked). */
async function stored(ws: WorkspaceId, projectId: string, avatar = false): Promise<void> {
  await db.insert(testimonial).values({
    id: uuidv7(),
    workspaceId: ws,
    projectId,
    rating: 4,
    text: "Good",
    authorName: "Ada",
    consentAt: new Date(),
    ...(avatar ? { avatarType: "image/png", avatarSize: 10 } : {}),
  });
}

const statusOf = async (id: string) =>
  (await db.select({ s: testimonial.status }).from(testimonial).where(eq(testimonial.id, id)))[0]
    ?.s;

/** How many of each status the project has. */
async function countsOf(projectId: string): Promise<Record<string, number>> {
  const rows = await db
    .select({ status: testimonial.status, n: sql<number>`count(*)::int` })
    .from(testimonial)
    .where(eq(testimonial.projectId, projectId))
    .groupBy(testimonial.status);
  return Object.fromEntries(rows.map((r) => [r.status, r.n]));
}

describe("collectionOfSlug", () => {
  it("is null until the owner switches it on, and for no project", async () => {
    const { ws } = await person();
    const p = await project(ws, false);
    expect(await collectionOfSlug(db, p.slug)).toBeNull();
    expect(await collectionOfSlug(db, "no-such-project")).toBeNull();
    await setTestimonialsOpen(ws, db, p.id, true);
    expect(await collectionOfSlug(db, p.slug)).toMatchObject({
      workspaceId: ws,
      projectId: p.id,
      projectName: "Acme",
      state: "open",
      badge: true,
    });
    await setTestimonialsOpen(ws, db, p.id, false);
    expect(await collectionOfSlug(db, p.slug)).toBeNull();
  });

  it("is locked for a project past the plan's projects", async () => {
    const { ws } = await person();
    await project(ws);
    const second = await project(ws);
    expect((await collectionOfSlug(db, second.slug))?.state).toBe("locked");
    expect(await saveTestimonial(db, second.slug, uuidv7(), input(), null)).toEqual({
      ok: false,
      error: "closed",
    });
  });
});

describe("saveTestimonial", () => {
  it("stores a pending testimonial with its consent, once per page key", async () => {
    const { ws } = await person();
    const p = await project(ws);
    const id = uuidv7();
    const once = { ...input(), role: "Founder" };
    expect(await saveTestimonial(db, p.slug, id, once, PNG)).toEqual({ ok: true, stored: true });
    expect(await saveTestimonial(db, p.slug, uuidv7(), once, null)).toEqual({
      ok: true,
      stored: false,
    });
    const rows = await db.select().from(testimonial).where(eq(testimonial.projectId, p.id));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id,
      workspaceId: ws,
      status: "pending",
      rating: 5,
      authorRole: "Founder",
      avatarType: "image/png",
      avatarSize: 120,
    });
    expect(rows[0]?.consentAt).toBeInstanceOf(Date);
  });

  it("takes nothing while the form is off", async () => {
    const { ws } = await person();
    const p = await project(ws, false);
    expect(await saveTestimonial(db, p.slug, uuidv7(), input(), null)).toEqual({
      ok: false,
      error: "closed",
    });
  });

  it("counts every testimonial of the account against Free's 15, waiting or not", async () => {
    const { userId, ws } = await person();
    const p = await project(ws);
    for (let i = 0; i < 13; i++) await saveTestimonial(db, p.slug, uuidv7(), input(), null);
    // One more is in another workspace of the same owner (its project is locked on Free, so
    // it is put in directly), and one is rejected: both count.
    const other = await secondWorkspace(userId);
    await stored(other, (await project(other)).id);
    await db.update(testimonial).set({ status: "rejected" }).where(eq(testimonial.projectId, p.id));
    const [fifteenth, sixteenth] = [uuidv7(), uuidv7()];
    for (const id of [fifteenth, sixteenth]) {
      expect(await saveTestimonial(db, p.slug, id, input(), null)).toEqual({
        ok: true,
        stored: true,
      });
    }
    expect(await statusOf(fifteenth)).toBe("pending");
    expect(await statusOf(sixteenth)).toBe("over_quota");
    // Another person is not affected.
    const stranger = await person();
    const s = await project(stranger.ws);
    const theirs = uuidv7();
    await saveTestimonial(db, s.slug, theirs, input(), null);
    expect(await statusOf(theirs)).toBe("pending");
  });

  it("lets only one of two at once take the last place; the other is kept hidden", async () => {
    const { ws } = await person();
    const p = await project(ws);
    for (let i = 0; i < 14; i++) await saveTestimonial(db, p.slug, uuidv7(), input(), null);
    const [a, b] = [(await connect()).db, (await connect()).db];
    const results = await Promise.all([
      saveTestimonial(a, p.slug, uuidv7(), input(), null),
      saveTestimonial(b, p.slug, uuidv7(), input(), null),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(2);
    expect(await countsOf(p.id)).toEqual({ pending: 15, over_quota: 1 });
  });

  it("answers closed for a project deleted while it waits, and stores nothing", async () => {
    const { ws } = await person();
    const p = await project(ws);
    const { client: holder } = await connect();
    // A delete holding the project, as deleteProject's queueAvatarsDelete does.
    await holder.query("begin");
    await holder.query("select id from project where id = $1 for update", [p.id]);
    const saving = saveTestimonial((await connect()).db, p.slug, uuidv7(), input(), PNG);
    await new Promise((r) => setTimeout(r, 200));
    await holder.query("delete from project where id = $1", [p.id]);
    await holder.query("commit");
    expect(await saving).toEqual({ ok: false, error: "closed" });
    expect(await db.select().from(testimonial).where(eq(testimonial.workspaceId, ws))).toEqual([]);
  });
});

const added = (text = "Saved us hours", avatar: NewTestimonial["avatar"] = null) => ({
  id: uuidv7(),
  rating: 4,
  text,
  name: "Grace Hopper",
  role: "",
  avatar,
});
const manual = (userId: string, key = uuidv7()) => ({ source: "manual" as const, key, userId });
const imported = (userId: string, key = uuidv7()) => ({ source: "import" as const, key, userId });
const many = (n: number) => Array.from({ length: n }, (_, i) => added(`Row ${i}`));

async function rowsOf(projectId: string) {
  return db.select().from(testimonial).where(eq(testimonial.projectId, projectId));
}

describe("addTestimonials", () => {
  it("stores one added by hand as pending, with who gave permission and when", async () => {
    const { userId, ws } = await person();
    const p = await project(ws, false); // the collection form need not be on
    const one = { ...added("Great", PNG), role: "CTO" };
    expect(await addTestimonials(ws, db, p.id, [one], manual(userId))).toEqual({
      ok: true,
      stored: 1,
    });
    const [row] = await rowsOf(p.id);
    expect(row).toMatchObject({
      id: one.id,
      status: "pending",
      source: "manual",
      consentBy: userId,
      authorName: "Grace Hopper",
      authorRole: "CTO",
      avatarType: "image/png",
      avatarSize: 120,
    });
    expect(row?.consentAt).toBeInstanceOf(Date);
    expect((await testimonialOverview(ws, db, p.id))?.testimonials[0]?.source).toBe("manual");
  });

  it("stores the same add or import once", async () => {
    const { userId, ws } = await person();
    const p = await project(ws);
    const by = manual(userId);
    expect((await addTestimonials(ws, db, p.id, [added()], by)).ok).toBe(true);
    expect(await addTestimonials(ws, db, p.id, [added()], by)).toEqual({ ok: true, stored: 0 });
    const file = imported(userId);
    expect(await addTestimonials(ws, db, p.id, many(3), file)).toEqual({ ok: true, stored: 3 });
    expect(await addTestimonials(ws, db, p.id, many(3), file)).toEqual({ ok: true, stored: 0 });
    // A repeat is answered as stored even once the plan is full.
    await addTestimonials(ws, db, p.id, many(11), imported(userId));
    expect(await addTestimonials(ws, db, p.id, many(3), file)).toEqual({ ok: true, stored: 0 });
    const rows = await rowsOf(p.id);
    expect(rows).toHaveLength(15);
    expect(rows.filter((r) => r.source === "import")).toHaveLength(14);
  });

  it("imports all or none within the plan's testimonials, saying how many fit", async () => {
    const { userId, ws } = await person();
    const p = await project(ws);
    for (let i = 0; i < 6; i++) await saveTestimonial(db, p.slug, uuidv7(), input(), null);
    expect(await addTestimonials(ws, db, p.id, many(10), imported(userId))).toEqual({
      ok: false,
      error: "full",
      limit: 15,
      room: 9,
    });
    expect(await rowsOf(p.id)).toHaveLength(6);
    expect(await addTestimonials(ws, db, p.id, many(9), imported(userId))).toEqual({
      ok: true,
      stored: 9,
    });
    expect(await addTestimonials(ws, db, p.id, [added()], manual(userId))).toEqual({
      ok: false,
      error: "full",
      limit: 15,
      room: 0,
    });
  });

  it("lets only one of an import and a visitor's testimonial take the last place", async () => {
    const { userId, ws } = await person();
    const p = await project(ws);
    await addTestimonials(ws, db, p.id, many(14), imported(userId));
    const [a, b] = [(await connect()).db, (await connect()).db];
    const [byOwner, byVisitor] = await Promise.all([
      addTestimonials(ws, a, p.id, [added()], manual(userId)),
      saveTestimonial(b, p.slug, uuidv7(), input(), null),
    ]);
    // The owner's is refused, as they can act on it; the visitor's is kept hidden.
    expect(byVisitor.ok).toBe(true);
    expect(await countsOf(p.id)).toEqual(
      byOwner.ok ? { pending: 15, over_quota: 1 } : { pending: 15 },
    );
  });

  it("takes nothing for a locked project", async () => {
    const { userId, ws } = await person();
    await project(ws);
    const second = await project(ws);
    expect(await addTestimonials(ws, db, second.id, [added()], manual(userId))).toEqual({
      ok: false,
      error: "locked",
    });
    expect(await rowsOf(second.id)).toEqual([]);
  });

  it("answers not found for a project deleted while it waits, and stores nothing", async () => {
    const { userId, ws } = await person();
    const p = await project(ws);
    const { client: holder } = await connect();
    await holder.query("begin");
    await holder.query("select id from project where id = $1 for update", [p.id]);
    const adding = addTestimonials(ws, (await connect()).db, p.id, many(2), imported(userId));
    await new Promise((r) => setTimeout(r, 200));
    await holder.query("delete from project where id = $1", [p.id]);
    await holder.query("commit");
    expect(await adding).toEqual({ ok: false, error: "not_found" });
    expect(await db.select().from(testimonial).where(eq(testimonial.workspaceId, ws))).toEqual([]);
  });
});

describe("the database's own checks", () => {
  it("refuses a row without consent, a half avatar, a bad rating or status", async () => {
    const { ws } = await person();
    const p = await project(ws);
    await stored(ws, p.id, true);
    const bad = [
      sql`insert into testimonial (id, workspace_id, project_id, rating, text, author_name) values (${uuidv7()}, ${ws}, ${p.id}, 4, 'x', 'y')`,
      sql`insert into testimonial (id, workspace_id, project_id, rating, text, author_name, consent_at, avatar_type) values (${uuidv7()}, ${ws}, ${p.id}, 4, 'x', 'y', now(), 'image/png')`,
      sql`insert into testimonial (id, workspace_id, project_id, rating, text, author_name, consent_at, avatar_type, avatar_size) values (${uuidv7()}, ${ws}, ${p.id}, 4, 'x', 'y', now(), 'image/svg+xml', 10)`,
      sql`insert into testimonial (id, workspace_id, project_id, rating, text, author_name, consent_at) values (${uuidv7()}, ${ws}, ${p.id}, 6, 'x', 'y', now())`,
      sql`insert into testimonial (id, workspace_id, project_id, rating, text, author_name, consent_at, status) values (${uuidv7()}, ${ws}, ${p.id}, 4, 'x', 'y', now(), 'public')`,
      // Slice 2: one added by hand or imported names who gave permission; the form's never do.
      sql`insert into testimonial (id, workspace_id, project_id, rating, text, author_name, consent_at, source) values (${uuidv7()}, ${ws}, ${p.id}, 4, 'x', 'y', now(), 'manual')`,
      sql`insert into testimonial (id, workspace_id, project_id, rating, text, author_name, consent_at, source) values (${uuidv7()}, ${ws}, ${p.id}, 4, 'x', 'y', now(), 'import')`,
      sql`insert into testimonial (id, workspace_id, project_id, rating, text, author_name, consent_at, consent_by) values (${uuidv7()}, ${ws}, ${p.id}, 4, 'x', 'y', now(), 'u1')`,
      sql`insert into testimonial (id, workspace_id, project_id, rating, text, author_name, consent_at, source, consent_by) values (${uuidv7()}, ${ws}, ${p.id}, 4, 'x', 'y', now(), 'scraped', 'u1')`,
    ];
    for (const q of bad) await expect(db.execute(q)).rejects.toThrow();
  });
});

describe("workspace A cannot reach B's testimonials", () => {
  it("reads, switches, links and serves only its own", async () => {
    const a = await person();
    const b = await person();
    const pa = await project(a.ws);
    const pb = await project(b.ws);
    const id = uuidv7();
    await saveTestimonial(db, pa.slug, id, input(), PNG);

    expect((await testimonialOverview(a.ws, db, pa.id))?.testimonials.map((t) => t.id)).toEqual([
      id,
    ]);
    expect(await testimonialOverview(b.ws, db, pa.id)).toBeNull();
    expect(await setTestimonialsOpen(b.ws, db, pa.id, false)).toEqual({
      ok: false,
      error: "not_found",
    });
    expect((await collectionOfSlug(db, pa.slug))?.state).toBe("open");
    expect(await findAvatarForLink(b.ws, db, id)).toBeNull();
    expect(await findAvatarForLink(a.ws, db, id)).toEqual({ id, projectSlug: pa.slug });
    // The pages Worker serves it only on its own project's host.
    expect(await findServedAvatar(db, pb.slug, id)).toBeNull();
    expect(await findServedAvatar(db, pa.slug, id)).toMatchObject({
      id,
      workspaceId: a.ws,
      size: 120,
    });
    // B cannot add to or import into A's project.
    const before = (await testimonialOverview(a.ws, db, pa.id))?.total;
    expect(await addTestimonials(b.ws, db, pa.id, [added()], manual(b.userId))).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await addTestimonials(b.ws, db, pa.id, many(2), imported(b.userId))).toEqual({
      ok: false,
      error: "not_found",
    });
    expect((await testimonialOverview(a.ws, db, pa.id))?.total).toBe(before);
    // B's own testimonials never show in A's list.
    await saveTestimonial(db, pb.slug, uuidv7(), input("B's"), null);
    expect((await testimonialOverview(a.ws, db, pa.id))?.total).toBe(1);
  });

  it("has no avatar link or file for a testimonial without one", async () => {
    const { ws } = await person();
    const p = await project(ws);
    const id = uuidv7();
    await saveTestimonial(db, p.slug, id, input(), null);
    expect(await findAvatarForLink(ws, db, id)).toBeNull();
    expect(await findServedAvatar(db, p.slug, id)).toBeNull();
    expect((await testimonialOverview(ws, db, p.id))?.testimonials[0]?.hasAvatar).toBe(false);
  });
});

async function filesJobs(ws: string) {
  const rows = await db
    .select()
    .from(outbox)
    .where(and(eq(outbox.workspaceId, ws), eq(outbox.topic, "files.delete")));
  return Promise.all(
    rows.map(async (r) => FilesDeletePayload.parse(await unseal(key, r.id, r.payload))),
  );
}

describe("deleting removes the avatars", () => {
  it("a project with avatars queues its prefix; one without queues nothing", async () => {
    const { ws } = await person();
    const withAvatar = await project(ws);
    const without = await project(ws);
    await saveTestimonial(db, withAvatar.slug, uuidv7(), input(), PNG);
    await stored(ws, without.id);

    expect((await deleteProject(ws, db, key, without.id)).ok).toBe(true);
    expect(await filesJobs(ws)).toEqual([]);
    expect((await deleteProject(ws, db, key, withAvatar.id)).ok).toBe(true);
    expect(await filesJobs(ws)).toEqual([
      { formIds: [], projectIds: [withAvatar.id], avatars: [] },
    ]);
    expect(await db.select().from(testimonial).where(eq(testimonial.workspaceId, ws))).toEqual([]);
  });

  it("a workspace queues every project with avatars", async () => {
    const { ws } = await person();
    const p1 = await project(ws);
    const p2 = await project(ws);
    await saveTestimonial(db, p1.slug, uuidv7(), input(), PNG);
    await stored(ws, p2.id, true);
    expect((await deleteWorkspace(ws, db, key)).ok).toBe(true);
    const jobs = await filesJobs(ws);
    expect(jobs).toHaveLength(1);
    expect(jobs[0]?.projectIds.sort()).toEqual([p1.id, p2.id].sort());
  });
});
