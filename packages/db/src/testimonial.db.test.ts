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
import { findAvatarForLink, setTestimonialsOpen, testimonialOverview } from "./testimonial.ts";
import { ensureWorkspace } from "./workspace.ts";
import { deleteWorkspace } from "./workspace-data.ts";

// Dandelion Testimonials, slice 1: the collection form's store, the dashboard's reads and
// switch, the plan's cap across an account, A/B isolation and avatar cleanup on delete.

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
    expect(await saveTestimonial(db, p.slug, uuidv7(), input(), null)).toEqual({
      ok: true,
      stored: true,
    });
    expect(await saveTestimonial(db, p.slug, uuidv7(), input(), null)).toEqual({
      ok: false,
      error: "full",
    });
    // Another person is not affected.
    const stranger = await person();
    const s = await project(stranger.ws);
    expect((await saveTestimonial(db, s.slug, uuidv7(), input(), null)).ok).toBe(true);
  });

  it("lets only one of two at once take the last place", async () => {
    const { ws } = await person();
    const p = await project(ws);
    for (let i = 0; i < 14; i++) await saveTestimonial(db, p.slug, uuidv7(), input(), null);
    const [a, b] = [(await connect()).db, (await connect()).db];
    const results = await Promise.all([
      saveTestimonial(a, p.slug, uuidv7(), input(), null),
      saveTestimonial(b, p.slug, uuidv7(), input(), null),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    const [count] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(testimonial)
      .where(eq(testimonial.workspaceId, ws));
    expect(count?.n).toBe(15);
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
    expect(await filesJobs(ws)).toEqual([{ formIds: [], projectIds: [withAvatar.id] }]);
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
