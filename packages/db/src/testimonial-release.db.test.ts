import { importSealKey } from "@papertwig/core";
import { PLANS } from "@papertwig/core/plans";
import { HIDDEN_TESTIMONIALS_MAX } from "@papertwig/core/release";
import { TESTIMONIAL_STATUSES } from "@papertwig/core/testimonial";
import { and, asc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "./outbox.ts";
import { createProject, type Project } from "./project.ts";
import { saveTestimonial } from "./public-testimonial.ts";
import { member, organization, user } from "./schema/auth.ts";
import { subscription } from "./schema/billing.ts";
import { testimonial } from "./schema/testimonial.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import {
  addTestimonials,
  findAvatarForLink,
  setTestimonialsOpen,
  testimonialOverview,
} from "./testimonial.ts";
import {
  addTestimonialTag,
  chosenTestimonials,
  deleteTestimonials,
  setTestimonialStatus,
  setTestimonialTags,
} from "./testimonial-decide.ts";
import { accountsToReleaseTestimonials, releaseTestimonials } from "./testimonial-release.ts";
import { ensureWorkspace } from "./workspace.ts";

// Phase 9 slice 5: past the plan's testimonials the form stays open; what visitors send is
// kept out of the owner's sight, up to a cap, and shows once there is room, oldest first.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(5))));
const FREE = PLANS.free.limits.testimonials; // 15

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

async function upgrade(userId: string) {
  await db.insert(subscription).values({
    userId,
    provider: "dodo",
    providerCustomerId: `cus_${uuidv7()}`,
    providerSubscriptionId: `sub_${uuidv7()}`,
    planKey: "starter",
    status: "active",
  });
}

async function project(ws: WorkspaceId): Promise<Project> {
  const r = await createProject(ws, db, "pro", {
    name: "Acme",
    slug: `tr-${++n}-${uuidv7().slice(-6)}`,
  });
  if (!r.ok) throw new Error(r.error);
  await setTestimonialsOpen(ws, db, r.project.id, true);
  return r.project;
}

/** A visitor's testimonial through the form's code; what they were told. */
const send = (p: Project, text: string, on: Db = db, photo = false) =>
  saveTestimonial(
    on,
    p.slug,
    uuidv7(),
    { rating: 5, text, name: "Ada", role: "", submitKey: uuidv7() },
    photo ? { contentType: "image/png", size: 10 } : null,
  );

/** `count` rows put in directly, a minute apart from `minutesAgo` on. */
async function stored(
  ws: WorkspaceId,
  p: Project,
  count: number,
  status: "approved" | "over_quota",
  minutesAgo = 5_000,
) {
  await db.execute(sql`
    insert into testimonial (id, workspace_id, project_id, rating, text, author_name, status,
      consent_at, created_at)
    select gen_random_uuid(), ${ws}, ${p.id}, 5, ${status} || ' ' || n, 'Ada', ${status}, now(),
      now() - (${minutesAgo}::int - n) * interval '1 minute'
    from generate_series(1, ${count}::int) as n`);
}

async function texts(p: Project, status: "pending" | "over_quota"): Promise<string[]> {
  const rows = await db
    .select({ text: testimonial.text })
    .from(testimonial)
    .where(and(eq(testimonial.projectId, p.id), eq(testimonial.status, status)))
    .orderBy(asc(testimonial.createdAt), asc(testimonial.id));
  return rows.map((r) => r.text);
}

const release = (ws: WorkspaceId, on: Db = db) =>
  on.transaction((tx) => releaseTestimonials(tx, ws));
const due = async (ws: WorkspaceId) => (await accountsToReleaseTestimonials(db)).includes(ws);

describe("past the plan's testimonials", () => {
  it("the form still takes them, out of the owner's sight and reach", async () => {
    const { ws } = await person();
    const p = await project(ws);
    await stored(ws, p, FREE, "approved");
    expect(await send(p, "Kept", db, true)).toEqual({ ok: true, stored: true });
    const [row] = await db
      .select()
      .from(testimonial)
      .where(and(eq(testimonial.projectId, p.id), eq(testimonial.status, "over_quota")));
    expect(row).toMatchObject({ text: "Kept", avatarType: "image/png", source: "form" });
    const id = row?.id ?? "";

    for (const show of TESTIMONIAL_STATUSES) {
      const seen = await testimonialOverview(ws, db, p.id, { show, q: "" });
      expect(seen).toMatchObject({ total: FREE, hidden: 1 });
      expect(seen?.counts).toEqual({ pending: 0, approved: FREE, rejected: 0 });
      expect(seen?.testimonials.some((t) => t.id === id)).toBe(false);
    }
    expect(await findAvatarForLink(ws, db, id)).toBeNull();
    expect((await setTestimonialStatus(ws, db, key, p.id, [id], "approved")).changed).toBe(0);
    expect((await setTestimonialTags(ws, db, key, p.id, id, ["vip"])).saved).toBe(false);
    expect((await addTestimonialTag(ws, db, key, p.id, [id], "vip")).found).toBe(0);
    expect(await chosenTestimonials(ws, db, p.id, [id])).toEqual({ found: 0, approved: 0 });
    expect((await deleteTestimonials(ws, db, key, p.id, [id])).deleted).toBe(0);
    expect(await texts(p, "over_quota")).toEqual(["Kept"]);
  });

  it("the owner's own adds are refused, never hidden", async () => {
    const { userId, ws } = await person();
    const p = await project(ws);
    await stored(ws, p, FREE, "approved");
    await stored(ws, p, 3, "over_quota");
    const one = { id: uuidv7(), rating: 4, text: "Mine", name: "Grace", role: "", avatar: null };
    expect(
      await addTestimonials(ws, db, p.id, [one], { source: "manual", key: uuidv7(), userId }),
    ).toEqual({ ok: false, error: "full", limit: FREE, room: 0 });
  });

  it(`refuses once ${HIDDEN_TESTIMONIALS_MAX} wait, for the whole account`, async () => {
    const { userId, ws } = await person();
    const p = await project(ws);
    const second = await secondWorkspace(userId);
    await stored(ws, p, FREE, "approved");
    await stored(second, await project(second), HIDDEN_TESTIMONIALS_MAX - 1, "over_quota");
    expect(await send(p, "The last one kept")).toEqual({ ok: true, stored: true });
    expect(await send(p, "One too many")).toEqual({ ok: false, error: "full" });
    // Another owner's form is open as ever.
    const other = await person();
    expect((await send(await project(other.ws), "Hello")).ok).toBe(true);
  });
});

describe("once there is room", () => {
  it("an upgrade shows them all as new ones to approve, once", async () => {
    const { userId, ws } = await person();
    const p = await project(ws);
    await stored(ws, p, FREE, "approved");
    for (const text of ["One", "Two", "Three"]) await send(p, text);
    expect(await due(ws)).toBe(false);
    expect(await release(ws)).toBe(0);

    await upgrade(userId);
    expect(await due(ws)).toBe(true);
    expect(await release(ws)).toBe(3);
    expect(await texts(p, "pending")).toEqual(["One", "Two", "Three"]);
    expect(await testimonialOverview(ws, db, p.id)).toMatchObject({ total: FREE + 3, hidden: 0 });
    expect(await release(ws)).toBe(0);
    expect(await due(ws)).toBe(false);
  });

  it("deleting some shows as many, the account's oldest first", async () => {
    const { userId, ws } = await person();
    const p = await project(ws);
    const second = await secondWorkspace(userId);
    const q = await project(second);
    await stored(ws, p, FREE - 1, "approved");
    const mine = uuidv7();
    await saveTestimonial(
      db,
      p.slug,
      mine,
      { rating: 5, text: "Fifteenth", name: "Ada", role: "", submitKey: uuidv7() },
      null,
    );
    await stored(ws, p, 2, "over_quota", 60);
    await stored(second, q, 1, "over_quota", 600);
    expect((await deleteTestimonials(ws, db, key, p.id, [mine])).deleted).toBe(1);
    // The other workspace's came first, so it takes the place.
    expect(await texts(q, "pending")).toEqual(["over_quota 1"]);
    expect(await texts(p, "over_quota")).toEqual(["over_quota 1", "over_quota 2"]);
  });

  it("never shows another owner's, or lends them room", async () => {
    const [a, b] = [await person(), await person()];
    const [pa, pb] = [await project(a.ws), await project(b.ws)];
    for (const [ws, p] of [
      [a.ws, pa],
      [b.ws, pb],
    ] as const) {
      await stored(ws, p, FREE, "approved");
      await stored(ws, p, 2, "over_quota");
    }
    await upgrade(a.userId);
    expect(await due(b.ws)).toBe(false);
    expect(await release(a.ws)).toBe(2);
    expect(await release(b.ws)).toBe(0);
    expect(await texts(pb, "over_quota")).toHaveLength(2);
  });

  it("two releases and new testimonials at once never pass the plan's", async () => {
    const { ws } = await person();
    const p = await project(ws);
    await stored(ws, p, FREE - 3, "approved");
    await stored(ws, p, 5, "over_quota");
    const [a, b, c, d] = [await connect(), await connect(), await connect(), await connect()];
    await Promise.all([release(ws, a), release(ws, b), send(p, "New", c), send(p, "New", d)]);
    expect(await texts(p, "pending")).toHaveLength(3);
    expect(await texts(p, "over_quota")).toHaveLength(4);
  });
});
