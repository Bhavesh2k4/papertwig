import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "./outbox.ts";
import { createProject } from "./project.ts";
import { user } from "./schema/auth.ts";
import { testimonial } from "./schema/testimonial.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { testimonialOverview } from "./testimonial.ts";
import { addSocialPost, type NewPost } from "./testimonial-post.ts";
import { wallChoices } from "./testimonial-wall.ts";
import { ensureWorkspace } from "./workspace.ts";

// Phase 8 slice 6: a social post as a testimonial. Pending with the owner's tick and no
// rating, once per add and per link in a project, within the plan, never into a locked
// project or another workspace's.

let drop: () => Promise<void>;
let url: string;
const clients: Client[] = [];
let db: Db;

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

async function person(): Promise<{ ws: WorkspaceId; userId: string }> {
  const userId = uuidv7();
  await db
    .insert(user)
    .values({ id: userId, name: "Test", email: `${userId}@example.test`, emailVerified: true });
  return { ws: (await ensureWorkspace(db, userId)).id, userId };
}

async function project(ws: WorkspaceId): Promise<string> {
  const r = await createProject(ws, db, "pro", {
    name: "Acme",
    slug: `post-${uuidv7().slice(-12)}`,
  });
  if (!r.ok) throw new Error(r.error);
  return r.project.id;
}

const post = (over: Partial<NewPost> = {}): NewPost => ({
  id: uuidv7(),
  platform: "x",
  url: `https://x.com/ada/status/${uuidv7()}`,
  text: "Papertwig saved me a week.",
  name: "Ada Lovelace",
  handle: "@ada",
  postedOn: "2026-12-20",
  version: null,
  cardHeight: null,
  avatar: null,
  ...over,
});

const rowsOf = (projectId: string) =>
  db.select().from(testimonial).where(eq(testimonial.projectId, projectId));

/** Testimonials put in directly, to use up the plan's. */
async function fill(ws: WorkspaceId, projectId: string, n: number) {
  for (let i = 0; i < n; i++) {
    await db.insert(testimonial).values({
      id: uuidv7(),
      workspaceId: ws,
      projectId,
      rating: 4,
      text: "Good",
      authorName: "Grace",
      consentAt: new Date(),
    });
  }
}

describe("addSocialPost", () => {
  it("stores a waiting post with the owner's tick and no rating, once per add", async () => {
    const { ws, userId } = await person();
    const p = await project(ws);
    const key = uuidv7();
    const one = post({ avatar: { contentType: "image/png", size: 10 } });
    expect(await addSocialPost(ws, db, p, one, { key, userId })).toEqual({
      ok: true,
      stored: true,
    });
    const rows = await rowsOf(p);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      id: one.id,
      status: "pending",
      source: "social",
      rating: null,
      platform: "x",
      postUrl: one.url,
      postedOn: "2026-12-20",
      authorHandle: "@ada",
      authorName: "Ada Lovelace",
      avatarType: "image/png",
      consentBy: userId,
      submitKey: key,
    });
    // The same add again, whatever its link: stored before.
    expect(await addSocialPost(ws, db, p, post({ url: one.url }), { key, userId })).toEqual({
      ok: true,
      stored: false,
    });
    expect(await rowsOf(p)).toHaveLength(1);
    // No handle is none.
    await addSocialPost(ws, db, p, post({ handle: "" }), { key: uuidv7(), userId });
    expect((await rowsOf(p)).map((r) => r.authorHandle).sort()).toEqual(["@ada", null]);
  });

  it("shows in the queue with its post, and the rating filter leaves it out", async () => {
    const { ws, userId } = await person();
    const p = await project(ws);
    const one = post({ platform: "reddit", url: "https://www.reddit.com/r/saas/comments/a" });
    await addSocialPost(ws, db, p, one, { key: uuidv7(), userId });
    const all = await testimonialOverview(ws, db, p);
    expect(all?.testimonials).toMatchObject([
      {
        rating: null,
        post: { platform: "reddit", url: one.url, postedOn: "2026-12-20", handle: "@ada" },
      },
    ]);
    const rated = await testimonialOverview(ws, db, p, { show: "pending", q: "", rating: 1 });
    expect(rated?.testimonials).toEqual([]);
  });

  it("keeps the height the owner set for LinkedIn's card, for the walls", async () => {
    const { ws, userId } = await person();
    const p = await project(ws);
    const linkedIn = post({
      platform: "linkedin",
      url: "https://www.linkedin.com/posts/ada-activity-7051261152680366080-rOOf",
      cardHeight: 420,
    });
    await addSocialPost(ws, db, p, linkedIn, { key: uuidv7(), userId });
    await db.update(testimonial).set({ status: "approved" }).where(eq(testimonial.id, linkedIn.id));
    expect((await wallChoices(ws, db, p, uuidv7())).map((c) => c.post?.cardHeight)).toEqual([420]);
  });

  it("takes one post per link in a project, even two at once", async () => {
    const { ws, userId } = await person();
    const p = await project(ws);
    const link = "https://bsky.app/profile/ada.bsky.social/post/3k";
    expect(
      (await addSocialPost(ws, db, p, post({ url: link }), { key: uuidv7(), userId })).ok,
    ).toBe(true);
    expect(await addSocialPost(ws, db, p, post({ url: link }), { key: uuidv7(), userId })).toEqual({
      ok: false,
      error: "duplicate",
    });
    // Another workspace's project may have it too.
    const other = await person();
    const theirs = await project(other.ws);
    const again = await addSocialPost(other.ws, db, theirs, post({ url: link }), {
      key: uuidv7(),
      userId: other.userId,
    });
    expect(again.ok).toBe(true);
    // Two at once with a new link: one is stored, the other is the duplicate.
    const fresh = `${link}-2`;
    const [a, b] = [await connect(), await connect()];
    const both = await Promise.all([
      addSocialPost(ws, a, p, post({ url: fresh }), { key: uuidv7(), userId }),
      addSocialPost(ws, b, p, post({ url: fresh }), { key: uuidv7(), userId }),
    ]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    expect(both.filter((r) => !r.ok)).toEqual([{ ok: false, error: "duplicate" }]);
    expect(await rowsOf(p)).toHaveLength(2);
  });

  it("refuses beyond Free's 15 testimonials", async () => {
    const { ws, userId } = await person();
    const p = await project(ws);
    await fill(ws, p, 14);
    expect((await addSocialPost(ws, db, p, post(), { key: uuidv7(), userId })).ok).toBe(true);
    expect(await addSocialPost(ws, db, p, post(), { key: uuidv7(), userId })).toEqual({
      ok: false,
      error: "full",
      limit: 15,
    });
  });

  it("refuses a project locked on the plan", async () => {
    const { ws, userId } = await person();
    await project(ws);
    const second = await project(ws);
    expect(await addSocialPost(ws, db, second, post(), { key: uuidv7(), userId })).toEqual({
      ok: false,
      error: "locked",
    });
    expect(await rowsOf(second)).toEqual([]);
  });

  it("finds no project of another workspace (A/B isolation)", async () => {
    const a = await person();
    const b = await person();
    const pa = await project(a.ws);
    expect(await addSocialPost(b.ws, db, pa, post(), { key: uuidv7(), userId: b.userId })).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await rowsOf(pa)).toEqual([]);
  });
});

describe("the testimonial table's post rules", () => {
  it("keeps a rating off posts only, and post details on posts only", async () => {
    const { ws, userId } = await person();
    const p = await project(ws);
    const base = {
      workspaceId: ws,
      projectId: p,
      text: "Hi",
      authorName: "Ada",
      consentAt: new Date(),
      consentBy: userId,
    };
    const postParts = {
      platform: "x" as const,
      postUrl: "https://x.com/a/status/1",
      postedOn: "2026-12-20",
    };
    for (const wrong of [
      { source: "manual" as const, rating: null },
      { source: "social" as const, rating: 5, ...postParts },
      { source: "social" as const, rating: null },
      { source: "social" as const, rating: null, ...postParts, postedOn: null },
      { source: "manual" as const, rating: 5, ...postParts },
      { source: "manual" as const, rating: 5, authorHandle: "@ada" },
      { source: "social" as const, rating: null, ...postParts, authorHandle: "" },
      { source: "social" as const, rating: null, ...postParts, postCardHeight: 300 },
      { source: "manual" as const, rating: 5, postCardHeight: 300 },
    ]) {
      await expect(
        db.insert(testimonial).values({ ...base, id: uuidv7(), ...wrong }),
        JSON.stringify(wrong),
      ).rejects.toThrow();
    }
    await expect(
      db.insert(testimonial).values({ ...base, id: uuidv7(), source: "social", ...postParts }),
    ).resolves.toBeDefined();
  });
});
