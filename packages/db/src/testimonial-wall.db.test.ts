import { importSealKey, unseal, WallDeletePayload, WallSnapshotPayload } from "@papertwig/core";
import type { TestimonialStatus } from "@papertwig/core/testimonial";
import { WALLS_PER_PROJECT, type WallInput, wallShows } from "@papertwig/core/testimonial-wall";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { takeBoardForSnapshot } from "./board-build.ts";
import { openBoard } from "./feedback.ts";
import type { Db } from "./outbox.ts";
import { createProject, deleteProject, type Project, renameProject } from "./project.ts";
import { user } from "./schema/auth.ts";
import { board as boardTable } from "./schema/feedback.ts";
import { outbox } from "./schema/outbox.ts";
import { testimonial, testimonialWall } from "./schema/testimonial.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import {
  addTestimonialTag,
  deleteTestimonials,
  setTestimonialStatus,
  setTestimonialTags,
} from "./testimonial-decide.ts";
import {
  approvedTags,
  createWall,
  deleteWall,
  getWall,
  listWalls,
  updateWall,
  wallChoices,
} from "./testimonial-wall.ts";
import {
  queueAccountWalls,
  queueWallRebuild,
  readWallOfSlugs,
  takeWallForSnapshot,
} from "./wall-build.ts";
import { ensureWorkspace } from "./workspace.ts";
import { deleteWorkspace } from "./workspace-data.ts";

// Phase 8 slice 7: testimonial walls. The owner's settings (the cap, the unique address, a
// move or delete removing the old copy), what a wall shows (approved only, by filter or by
// hand, newest first, nothing when locked), every rebuild trigger, public photos for
// approved testimonials only, and A/B isolation.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(7))));
let drop: () => Promise<void>;
let url: string;
let client: Client;
let db: Db;
let n = 0;

beforeAll(async () => {
  ({ url, drop } = await createTestDatabase());
  client = new Client({ connectionString: url });
  await client.connect();
  db = drizzle(client);
});

afterAll(async () => {
  await client.end();
  await drop();
});

async function person(): Promise<{ ws: WorkspaceId; userId: string }> {
  const userId = uuidv7();
  await db
    .insert(user)
    .values({ id: userId, name: "Test", email: `${userId}@example.test`, emailVerified: true });
  return { ws: (await ensureWorkspace(db, userId)).id, userId };
}

async function project(ws: WorkspaceId): Promise<Project> {
  const r = await createProject(ws, db, "pro", {
    name: "Acme",
    slug: `wall-${++n}-${uuidv7().slice(-6)}`,
  });
  if (!r.ok) throw new Error(r.error);
  return r.project;
}

type Row = {
  rating?: number | null;
  status?: TestimonialStatus;
  tags?: string[];
  avatar?: boolean;
  at?: Date;
};

/** A testimonial put in directly; a null rating makes it a social post. Its id. */
async function row(ws: WorkspaceId, p: Project, r: Row = {}): Promise<string> {
  const id = uuidv7();
  const post = r.rating === null;
  await db.insert(testimonial).values({
    id,
    workspaceId: ws,
    projectId: p.id,
    rating: post ? null : (r.rating ?? 5),
    text: "Lovely",
    authorName: "Ada",
    status: r.status ?? "approved",
    source: post ? "social" : "form",
    consentBy: post ? "someone" : null,
    platform: post ? "x" : null,
    postUrl: post ? `https://x.com/ada/status/${id}` : null,
    postedOn: post ? "2026-12-01" : null,
    tags: r.tags ?? [],
    avatarType: r.avatar ? "image/png" : null,
    avatarSize: r.avatar ? 10 : null,
    consentAt: new Date(),
    createdAt: r.at ?? new Date(),
  });
  return id;
}

const input = (over: Partial<WallInput> = {}): WallInput => ({
  name: "Home page",
  slug: `home-${++n}`,
  layout: "masonry",
  pick: "all",
  tags: [],
  minRating: null,
  picked: [],
  theme: "plain",
  sites: [],
  ...over,
});

async function wall(ws: WorkspaceId, p: Project, over: Partial<WallInput> = {}) {
  const made = await createWall(ws, db, key, p.id, input(over));
  if (!made.ok) throw new Error(made.error);
  return made;
}

/** The wall's copy as the jobs Worker would build it. */
async function built(wallId: string) {
  return db.transaction((tx) => takeWallForSnapshot(tx, wallId));
}

const cardIds = async (wallId: string) => (await built(wallId))?.snapshot.cards.map((c) => c.id);

async function jobs(ws: WorkspaceId, topic: "wall.snapshot" | "wall.delete" | "board.snapshot") {
  const rows = await db
    .select()
    .from(outbox)
    .where(and(eq(outbox.workspaceId, ws), eq(outbox.topic, topic)));
  return Promise.all(
    rows.map(async (r) => ({ id: r.id, data: await unseal(key, r.id, r.payload) })),
  );
}

describe("createWall, updateWall and deleteWall", () => {
  it("creates a wall and queues its first copy, then lists and reads it", async () => {
    const { ws } = await person();
    const p = await project(ws);
    const made = await wall(ws, p, { name: "Pricing", slug: "pricing", sites: ["https://a.com"] });
    expect(made.jobIds).toHaveLength(1);
    const [job] = await jobs(ws, "wall.snapshot");
    expect(WallSnapshotPayload.parse(job?.data)).toEqual({ wallId: made.id });
    expect(await listWalls(ws, db, p.id)).toEqual([
      {
        id: made.id,
        name: "Pricing",
        slug: "pricing",
        layout: "masonry",
        theme: "plain",
        cards: 0,
      },
    ]);
    expect(await getWall(ws, db, p.id, made.id)).toMatchObject({ sites: ["https://a.com"] });
  });

  it("refuses a taken address in the project, and a 21st wall", async () => {
    const { ws } = await person();
    const p = await project(ws);
    const first = await wall(ws, p, { slug: "same" });
    expect(await createWall(ws, db, key, p.id, input({ slug: "same" }))).toEqual({
      ok: false,
      error: "slug_taken",
    });
    const other = await wall(ws, p, { slug: "other" });
    expect(await updateWall(ws, db, key, p.id, other.id, input({ slug: "same" }))).toEqual({
      ok: false,
      error: "slug_taken",
    });
    // Its own address again is fine.
    expect((await updateWall(ws, db, key, p.id, first.id, input({ slug: "same" }))).ok).toBe(true);
    for (let i = 2; i < WALLS_PER_PROJECT; i++) await wall(ws, p);
    expect(await createWall(ws, db, key, p.id, input())).toEqual({ ok: false, error: "full" });
  });

  it("takes the 20th place once when two creates race", async () => {
    const { ws } = await person();
    const p = await project(ws);
    for (let i = 1; i < WALLS_PER_PROJECT; i++) await wall(ws, p);
    const a = new Client({ connectionString: url });
    const b = new Client({ connectionString: url });
    await Promise.all([a.connect(), b.connect()]);
    try {
      const results = await Promise.all([
        createWall(ws, drizzle(a), key, p.id, input()),
        createWall(ws, drizzle(b), key, p.id, input()),
      ]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
      expect(await listWalls(ws, db, p.id)).toHaveLength(WALLS_PER_PROJECT);
    } finally {
      await Promise.all([a.end(), b.end()]);
    }
  });

  it("a new address removes the copy at the old one; a delete removes its copy", async () => {
    const { ws } = await person();
    const p = await project(ws);
    const made = await wall(ws, p, { slug: "old" });
    const moved = await updateWall(ws, db, key, p.id, made.id, input({ slug: "new" }));
    expect(moved.ok && moved.jobIds).toHaveLength(2);
    // Saving again at the same address deletes nothing.
    await updateWall(ws, db, key, p.id, made.id, input({ slug: "new", name: "Renamed" }));
    // Settings alone keep the address; the address alone keeps the settings.
    await updateWall(ws, db, key, p.id, made.id, { layout: "single", theme: "grid" });
    expect(await getWall(ws, db, p.id, made.id)).toMatchObject({
      slug: "new",
      name: "Renamed",
      layout: "single",
      theme: "grid",
    });
    const gone = await deleteWall(ws, db, key, p.id, made.id);
    expect(gone.ok).toBe(true);
    const deletes = (await jobs(ws, "wall.delete")).map((j) => WallDeletePayload.parse(j.data));
    expect(deletes).toEqual(
      expect.arrayContaining([
        { walls: [{ projectSlug: p.slug, wallSlug: "old" }], projectSlugs: [] },
        { walls: [{ projectSlug: p.slug, wallSlug: "new" }], projectSlugs: [] },
      ]),
    );
    expect(deletes).toHaveLength(2);
    expect(await deleteWall(ws, db, key, p.id, made.id)).toEqual({ ok: false, error: "not_found" });
    expect(await built(made.id)).toBeNull();
  });

  it("the database refuses more than 100 picked and a bad address", async () => {
    const { ws } = await person();
    const p = await project(ws);
    const many = Array.from({ length: 101 }, () => uuidv7());
    await expect(
      db
        .insert(testimonialWall)
        .values({ id: uuidv7(), workspaceId: ws, projectId: p.id, ...input({ picked: many }) }),
    ).rejects.toThrow();
    await expect(
      db
        .insert(testimonialWall)
        .values({ id: uuidv7(), workspaceId: ws, projectId: p.id, ...input({ slug: "Bad--" }) }),
    ).rejects.toThrow();
  });
});

describe("what a wall shows", () => {
  it("only approved testimonials, newest first, with nothing private", async () => {
    const { ws } = await person();
    const p = await project(ws);
    const older = await row(ws, p, { at: new Date("2026-12-01"), avatar: true });
    const newer = await row(ws, p, { at: new Date("2026-12-02") });
    await row(ws, p, { status: "pending" });
    await row(ws, p, { status: "rejected" });
    const w = await wall(ws, p);
    const copy = await built(w.id);
    expect(copy?.snapshot.cards.map((c) => c.id)).toEqual([newer, older]);
    expect(copy?.snapshot).toMatchObject({
      v: 2,
      wallId: w.id,
      workspaceId: ws,
      projectId: p.id,
      state: "open",
      projectName: "Acme",
      badge: true, // Free
    });
    const card = copy?.snapshot.cards[1];
    expect(card).toEqual({
      id: older,
      text: "Lovely",
      rating: 5,
      name: "Ada",
      role: null,
      handle: null,
      avatar: "image/png",
      post: null,
      video: null,
      purchased: false,
      emailProved: false,
    });
  });

  it("by any of its tags and a minimum rating, which leaves posts out", async () => {
    const { ws } = await person();
    const p = await project(ws);
    const tagged = await row(ws, p, { tags: ["pricing"], rating: 5 });
    const low = await row(ws, p, { tags: ["pricing"], rating: 2 });
    const other = await row(ws, p, { tags: ["launch"], rating: 4 });
    const post = await row(ws, p, { rating: null, tags: ["pricing"] });
    const byTag = await wall(ws, p, { pick: "filter", tags: ["pricing", "nope"] });
    expect(new Set(await cardIds(byTag.id))).toEqual(new Set([tagged, low, post]));
    const byRating = await wall(ws, p, { pick: "filter", minRating: 4 });
    expect(new Set(await cardIds(byRating.id))).toEqual(new Set([tagged, other]));
    const both = await wall(ws, p, { pick: "filter", tags: ["pricing"], minRating: 3 });
    expect(await cardIds(both.id)).toEqual([tagged]);
  });

  it("by hand, approved ones only; a single wall shows one", async () => {
    const { ws } = await person();
    const p = await project(ws);
    const a = await row(ws, p, { at: new Date("2026-12-01") });
    const b = await row(ws, p, { at: new Date("2026-12-02") });
    const waiting = await row(ws, p, { status: "pending" });
    await row(ws, p);
    const hand = await wall(ws, p, { pick: "hand", picked: [a, b, waiting, uuidv7()] });
    expect(await cardIds(hand.id)).toEqual([b, a]);
    const single = await wall(ws, p, { layout: "single", pick: "hand", picked: [a, b] });
    expect(await cardIds(single.id)).toEqual([b]);
  });

  it("its editor's preview and the list's count agree with the public copy", async () => {
    const { ws } = await person();
    const p = await project(ws);
    // Older than the 200 newest, which is all an editor has unless the wall shows them.
    const old = await row(ws, p, { tags: ["launch"], at: new Date("2026-11-01") });
    const oldPicked = await row(ws, p, { rating: 1, at: new Date("2026-11-02") });
    await row(ws, p, { tags: ["launch"], status: "pending" });
    for (let i = 0; i < 200; i++) {
      await row(ws, p, {
        rating: i % 7 === 0 ? null : (i % 5) + 1,
        tags: i % 3 === 0 ? ["pricing"] : [],
        at: new Date(Date.UTC(2026, 11, 1, 0, i)),
      });
    }
    const walls: Partial<WallInput>[] = [
      {},
      { layout: "single" },
      { pick: "filter", tags: ["launch"] },
      { pick: "filter", tags: ["pricing"], minRating: 4 },
      { pick: "filter", minRating: 5 },
      { pick: "hand", picked: [oldPicked, old] },
    ];
    for (const over of walls) {
      const w = await wall(ws, p, over);
      const saved = await getWall(ws, db, p.id, w.id);
      if (!saved) throw new Error("no wall");
      const copy = await cardIds(w.id);
      const preview = wallShows(saved, await wallChoices(ws, db, p.id, w.id));
      expect(
        preview.map((c) => c.id),
        JSON.stringify(over),
      ).toEqual(copy);
      const listed = (await listWalls(ws, db, p.id)).find((x) => x.id === w.id);
      if (over.layout !== "single") expect(listed?.cards).toBe(copy?.length);
    }
  });

  it("is locked, with no cards, when its project is past the plan's projects", async () => {
    const { ws } = await person();
    await project(ws); // Free keeps the oldest project
    const p = await project(ws);
    await row(ws, p);
    const w = await wall(ws, p);
    const copy = await built(w.id);
    expect(copy?.snapshot).toMatchObject({ state: "locked", cards: [], badge: true });
  });

  it("reads the same from a project and wall slug, for the pages Worker's fallback", async () => {
    const { ws } = await person();
    const p = await project(ws);
    const id = await row(ws, p);
    const w = await wall(ws, p, { slug: "home" });
    expect((await readWallOfSlugs(db, p.slug, "home"))?.snapshot.cards.map((c) => c.id)).toEqual([
      id,
    ]);
    expect(await readWallOfSlugs(db, p.slug, "nope")).toBeNull();
    expect(await readWallOfSlugs(db, "no-such-project", "home")).toBeNull();
    expect(w.id).toBeDefined();
  });
});

describe("rebuild triggers", () => {
  it("approving, rejecting, deleting an approved one and tagging an approved one", async () => {
    const { ws } = await person();
    const p = await project(ws);
    await wall(ws, p);
    await wall(ws, p);
    const waiting = await row(ws, p, { status: "pending" });
    const approved = await row(ws, p);
    // Two walls: each change queues both.
    expect(
      (await setTestimonialStatus(ws, db, key, p.id, [waiting], "approved")).jobIds,
    ).toHaveLength(2);
    expect(
      (await setTestimonialStatus(ws, db, key, p.id, [waiting], "rejected")).jobIds,
    ).toHaveLength(2);
    expect((await setTestimonialTags(ws, db, key, p.id, approved, ["a"])).jobIds).toHaveLength(2);
    expect((await addTestimonialTag(ws, db, key, p.id, [approved], "b")).jobIds).toHaveLength(2);
    expect((await deleteTestimonials(ws, db, key, p.id, [approved])).jobIds).toHaveLength(2);
  });

  it("nothing for a waiting or rejected one's tags or delete, or no change", async () => {
    const { ws } = await person();
    const p = await project(ws);
    await wall(ws, p);
    const waiting = await row(ws, p, { status: "pending" });
    const rejected = await row(ws, p, { status: "rejected" });
    expect((await setTestimonialTags(ws, db, key, p.id, waiting, ["a"])).jobIds).toEqual([]);
    expect((await addTestimonialTag(ws, db, key, p.id, [rejected], "b")).jobIds).toEqual([]);
    expect((await setTestimonialStatus(ws, db, key, p.id, [rejected], "rejected")).jobIds).toEqual(
      [],
    );
    expect((await deleteTestimonials(ws, db, key, p.id, [waiting, rejected])).jobIds).toEqual([]);
  });

  it("the pages Worker's rebuild waits for a queued one; the job clears the mark", async () => {
    const { ws } = await person();
    const p = await project(ws);
    const w = await wall(ws, p); // queued on create
    expect(await queueWallRebuild(db, key, w.id)).toEqual([]);
    await built(w.id);
    expect(await queueWallRebuild(db, key, w.id)).toHaveLength(1);
  });

  it("a project or workspace delete removes every wall of its projects; the account's rebuild", async () => {
    const { ws } = await person();
    const first = await project(ws);
    const second = await project(ws); // locked on Free
    await wall(ws, first);
    const locked = await wall(ws, second);
    await built(locked.id); // clear its mark
    const gone = await deleteProject(ws, db, key, first.id);
    expect(gone.ok).toBe(true);
    const deletes = (await jobs(ws, "wall.delete")).map((j) => WallDeletePayload.parse(j.data));
    expect(deletes).toContainEqual({ walls: [], projectSlugs: [first.slug] });
    // The newer project is unlocked now: its wall is rebuilt.
    const copy = await built(locked.id);
    expect(copy?.snapshot.state).toBe("open");
    const rebuilds = await jobs(ws, "wall.snapshot");
    expect(rebuilds.some((j) => WallSnapshotPayload.parse(j.data).wallId === locked.id)).toBe(true);

    const other = await person();
    const theirs = await project(other.ws);
    await wall(other.ws, theirs);
    const result = await deleteWorkspace(other.ws, db, key);
    expect(result.ok).toBe(true);
    const workspaceDeletes = (await jobs(other.ws, "wall.delete")).map((j) =>
      WallDeletePayload.parse(j.data),
    );
    expect(workspaceDeletes).toContainEqual({ walls: [], projectSlugs: [theirs.slug] });
  });

  it("a project rename rebuilds its walls and board at once, with the new name", async () => {
    const { ws } = await person();
    const p = await project(ws);
    const w = await wall(ws, p);
    await built(w.id); // clear the create's mark
    await openBoard(ws, db, key, p.id);
    const before = (await jobs(ws, "board.snapshot")).length;
    const renamed = await renameProject(ws, db, key, p.id, "Acme Two");
    if (!renamed.ok) throw new Error(renamed.error);
    const walls = (await jobs(ws, "wall.snapshot")).filter((j) => renamed.jobIds.includes(j.id));
    expect(walls.map((j) => WallSnapshotPayload.parse(j.data).wallId)).toEqual([w.id]);
    expect((await jobs(ws, "board.snapshot")).length).toBe(before + 1);
    expect(renamed.jobIds).toHaveLength(2);
    expect((await built(w.id))?.snapshot.projectName).toBe("Acme Two");
    const board = await db.transaction(async (tx) => {
      const [row] = await tx
        .select({ id: boardTable.id })
        .from(boardTable)
        .where(eq(boardTable.projectId, p.id));
      return row ? takeBoardForSnapshot(tx, row.id) : null;
    });
    expect(board?.snapshot.projectName).toBe("Acme Two");
  });

  it("a plan change's account rebuild reaches every wall of the owner's workspaces", async () => {
    const { ws, userId } = await person();
    const p = await project(ws);
    const w = await wall(ws, p);
    await built(w.id);
    const ids = await db.transaction((tx) => queueAccountWalls(tx, key, { userId }));
    expect(ids).toHaveLength(1);
  });
});

describe("workspace A cannot see or change B's walls", () => {
  it("lists, reads, saves and deletes nothing of another workspace's", async () => {
    const a = await person();
    const b = await person();
    const pa = await project(a.ws);
    await row(a.ws, pa, { tags: ["mine"] });
    const w = await wall(a.ws, pa, { slug: "mine" });
    expect(await listWalls(b.ws, db, pa.id)).toEqual([]);
    expect(await getWall(b.ws, db, pa.id, w.id)).toBeNull();
    expect(await createWall(b.ws, db, key, pa.id, input())).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await updateWall(b.ws, db, key, pa.id, w.id, input({ slug: "theirs" }))).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await deleteWall(b.ws, db, key, pa.id, w.id)).toEqual({ ok: false, error: "not_found" });
    expect(await wallChoices(b.ws, db, pa.id, w.id)).toEqual([]);
    expect(await approvedTags(b.ws, db, pa.id)).toEqual([]);
    // B's own project cannot hold A's wall either.
    const pb = await project(b.ws);
    expect(await updateWall(b.ws, db, key, pb.id, w.id, input())).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await getWall(a.ws, db, pa.id, w.id)).toMatchObject({ slug: "mine" });
    expect(await jobs(b.ws, "wall.snapshot")).toEqual([]);
  });
});
