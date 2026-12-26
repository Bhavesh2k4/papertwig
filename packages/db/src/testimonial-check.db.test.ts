import { importSealKey, unseal } from "@papertwig/core";
import { newWall } from "@papertwig/core/testimonial-wall";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "./outbox.ts";
import { createProject, type Project } from "./project.ts";
import { user } from "./schema/auth.ts";
import { outbox } from "./schema/outbox.ts";
import { testimonial } from "./schema/testimonial.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { testimonialOverview } from "./testimonial.ts";
import { postsToCheck, savePostChecks } from "./testimonial-check.ts";
import { setTestimonialStatus } from "./testimonial-decide.ts";
import { addSocialPost } from "./testimonial-post.ts";
import { createWall, listWalls, wallChoices } from "./testimonial-wall.ts";
import { readWallOfSlugs } from "./wall-build.ts";
import { ensureWorkspace } from "./workspace.ts";

// Phase 10: Verified posts. Which are due a look, and what a look changes: a post that went
// is on no wall and its owners are told once, one that came back is on the walls again.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(7))));
const DAY = 24 * 3600_000;

let drop: () => Promise<void>;
let client: Client;
let db: Db;
let n = 0;

beforeAll(async () => {
  const made = await createTestDatabase();
  drop = made.drop;
  client = new Client({ connectionString: made.url });
  await client.connect();
  db = drizzle(client);
});
afterAll(async () => {
  await client.end();
  await drop();
});
// postsToCheck looks at every workspace.
beforeEach(() => db.delete(testimonial));

type Place = { ws: WorkspaceId; userId: string; p: Project };
async function place(): Promise<Place> {
  const userId = uuidv7();
  await db
    .insert(user)
    .values({ id: userId, name: "Test", email: `${userId}@example.test`, emailVerified: true });
  const ws = (await ensureWorkspace(db, userId)).id;
  const r = await createProject(ws, db, "pro", {
    name: "Acme",
    slug: `check-${++n}-${uuidv7().slice(-6)}`,
  });
  if (!r.ok) throw new Error(r.error);
  return { ws, userId, p: r.project };
}

/** A Bluesky post, read (or typed, without a version), of `status`; its id. */
async function post(
  { ws, userId, p }: Place,
  status: "pending" | "approved" | "rejected" = "approved",
  version: string | null = "bafy1",
): Promise<string> {
  const id = uuidv7();
  const added = await addSocialPost(
    ws,
    db,
    p.id,
    {
      id,
      platform: "bluesky",
      url: `https://bsky.app/profile/did:plc:ada/post/${id}`,
      text: "Papertwig saved me a week.",
      name: "Ada Lovelace",
      handle: "@ada.example",
      postedOn: "2026-12-20",
      version,
      cardHeight: null,
      avatar: null,
    },
    { key: uuidv7(), userId },
  );
  expect(added).toEqual({ ok: true, stored: true });
  if (status !== "pending") await setTestimonialStatus(ws, db, key, p.id, [id], status);
  return id;
}

const jobs = (ws: WorkspaceId, topic: string) =>
  db
    .select()
    .from(outbox)
    .where(and(eq(outbox.workspaceId, ws), eq(outbox.topic, topic)));
const tomorrow = () => new Date(Date.now() + DAY + 1000);

describe("postsToCheck", () => {
  it("lists read posts, waiting or approved, a day after the last look, oldest first", async () => {
    const a = await place();
    const waiting = await post(a, "pending");
    const approved = await post(a);
    await post(a, "rejected");
    await post(a, "approved", null);
    expect(await postsToCheck(db, "bluesky", new Date(), 10)).toEqual([]);
    const due = await postsToCheck(db, "bluesky", tomorrow(), 10);
    expect(due.map((d) => d.id)).toEqual([waiting, approved]);
    expect(due[0]).toEqual({
      id: waiting,
      url: `https://bsky.app/profile/did:plc:ada/post/${waiting}`,
      version: "bafy1",
    });
    expect(await postsToCheck(db, "bluesky", tomorrow(), 1)).toHaveLength(1);
    // Each platform's own.
    expect(await postsToCheck(db, "x", tomorrow(), 10)).toEqual([]);
    // Looked at: not again until another day has passed.
    await savePostChecks(db, key, [{ id: waiting, gone: null }], tomorrow());
    expect((await postsToCheck(db, "bluesky", tomorrow(), 10)).map((d) => d.id)).toEqual([
      approved,
    ]);
  });
});

describe("savePostChecks", () => {
  it("takes a deleted post off the walls, tells the owners once, and puts it back", async () => {
    const a = await place();
    const [gone, stays] = [await post(a), await post(a)];
    const made = await createWall(a.ws, db, key, a.p.id, newWall("Customers", []));
    if (!made.ok) throw new Error(made.error);
    const shown = async () =>
      (await readWallOfSlugs(db, a.p.slug, "customers"))?.snapshot.cards.map((c) => c.id);
    expect(await shown()).toEqual([stays, gone]);

    const checks = [
      { id: gone, gone: "deleted" as const },
      { id: stays, gone: null },
    ];
    const first = await savePostChecks(db, key, checks, new Date());
    expect(first).toMatchObject({ gone: 1, back: 0 });
    expect(await shown()).toEqual([stays]);
    expect((await listWalls(a.ws, db, a.p.id))[0]?.cards).toBe(1);
    expect((await wallChoices(a.ws, db, a.p.id, made.id)).map((c) => c.id)).toEqual([stays]);
    // A rebuild of the wall and one email, both returned for the queue.
    const [email, ...more] = await jobs(a.ws, "testimonial.posts_gone");
    if (!email) throw new Error("no email");
    expect(more).toEqual([]);
    expect(first.jobIds).toHaveLength(2);
    expect(first.jobIds).toContain(email.id);
    expect(await unseal(key, email.id, email.payload)).toEqual({
      project: "Acme",
      slug: a.p.slug,
      count: 1,
    });

    // The owner sees why, first in the list, and it is still approved.
    const list = await testimonialOverview(a.ws, db, a.p.id, { show: "approved", q: "" });
    expect(list?.testimonials.map((t) => [t.id, t.post?.verified, t.post?.gone])).toEqual([
      [gone, true, "deleted"],
      [stays, true, null],
    ]);

    // The same again tells nobody anything; back as it was, it is on the wall again.
    expect(await savePostChecks(db, key, checks, new Date())).toEqual({
      gone: 0,
      back: 0,
      jobIds: [],
    });
    const back = await savePostChecks(db, key, [{ id: gone, gone: null }], new Date());
    expect(back).toMatchObject({ gone: 0, back: 1 });
    expect(back.jobIds).toHaveLength(1);
    expect(await shown()).toEqual([stays, gone]);
    expect(await jobs(a.ws, "testimonial.posts_gone")).toHaveLength(1);
  });

  it("notes a waiting post that went, without an email; approving it shows it on no wall", async () => {
    const a = await place();
    const id = await post(a, "pending");
    await createWall(a.ws, db, key, a.p.id, newWall("Customers", []));
    const saved = await savePostChecks(db, key, [{ id, gone: "changed" }], new Date());
    expect(saved).toEqual({ gone: 1, back: 0, jobIds: [] });
    await setTestimonialStatus(a.ws, db, key, a.p.id, [id], "approved");
    expect((await readWallOfSlugs(db, a.p.slug, "customers"))?.snapshot.cards).toEqual([]);
  });

  it("sends each workspace its own count, and leaves typed posts alone", async () => {
    const [a, b] = [await place(), await place()];
    const theirs = [await post(a), await post(a)];
    const other = await post(b);
    const typed = await post(b, "approved", null);
    const all = [...theirs, other, typed].map((id) => ({ id, gone: "deleted" as const }));
    expect(await savePostChecks(db, key, all, new Date())).toMatchObject({ gone: 3 });
    for (const [at, count] of [
      [a, 2],
      [b, 1],
    ] as const) {
      const [email] = await jobs(at.ws, "testimonial.posts_gone");
      if (!email) throw new Error("no email");
      expect(await unseal(key, email.id, email.payload)).toMatchObject({ slug: at.p.slug, count });
    }
    const [row] = await db.select().from(testimonial).where(eq(testimonial.id, typed));
    expect(row).toMatchObject({ postVersion: null, postCheckedAt: null, postGone: null });
  });
});

describe("the testimonial table's rules for a read post", () => {
  it("keeps a fingerprint on posts only, with its last look, and gone only with one", async () => {
    const a = await place();
    const id = await post(a);
    const typed = await post(a, "approved", null);
    const set = (which: string, values: Partial<typeof testimonial.$inferInsert>) =>
      db.update(testimonial).set(values).where(eq(testimonial.id, which));
    await expect(set(id, { postCheckedAt: null })).rejects.toThrow();
    await expect(set(id, { postVersion: "" })).rejects.toThrow();
    await expect(set(typed, { postGone: "deleted" })).rejects.toThrow();
    await expect(set(typed, { postVersion: "bafy1" })).rejects.toThrow();
  });
});
