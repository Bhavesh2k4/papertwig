import { importSealKey } from "@papertwig/core";
import type { WallDailyViews } from "@papertwig/core/form-events";
import type { WallInput } from "@papertwig/core/testimonial-wall";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "./outbox.ts";
import { createProject, deleteProject, type Project } from "./project.ts";
import { user } from "./schema/auth.ts";
import { statsDaily } from "./schema/stats.ts";
import { saveWallViews } from "./stats-rollup.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { createWall, deleteWall } from "./testimonial-wall.ts";
import { monthViews } from "./usage-views.ts";
import { viewsOfWall, wallViews } from "./wall-stats.ts";
import { ensureWorkspace } from "./workspace.ts";

// Phase 8 exit gate: wall views. The hourly rollup's rows of type `wall` (only for a wall
// that exists, in its own workspace; a second run replaces), the dashboard's 7- and 30-day
// counts, the month's views that the plan counts, and the rows going with the wall or its
// project. A/B: one workspace never reads another's.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(5))));
let drop: () => Promise<void>;
let client: Client;
let db: Db;
let n = 0;

beforeAll(async () => {
  let url: string;
  ({ url, drop } = await createTestDatabase());
  client = new Client({ connectionString: url });
  await client.connect();
  db = drizzle(client);
});

afterAll(async () => {
  await client.end();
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
    slug: `views-${++n}-${uuidv7().slice(-6)}`,
  });
  if (!r.ok) throw new Error(r.error);
  return r.project;
}

const input = (): WallInput => ({
  name: "Home page",
  slug: `home-${++n}`,
  layout: "masonry",
  pick: "all",
  tags: [],
  minRating: null,
  picked: [],
  theme: "plain",
  sites: [],
});

async function wall(ws: WorkspaceId, p: Project): Promise<string> {
  const made = await createWall(ws, db, key, p.id, input());
  if (!made.ok) throw new Error(made.error);
  return made.id;
}

const views = (workspaceId: string, wallId: string, day: string, v: number): WallDailyViews => ({
  workspaceId,
  wallId,
  day,
  views: v,
});

const rowsOf = (wallId: string) =>
  db
    .select({ day: statsDaily.day, views: statsDaily.views, type: statsDaily.resourceType })
    .from(statsDaily)
    .where(eq(statsDaily.resourceId, wallId))
    .orderBy(statsDaily.day);

describe("saveWallViews", () => {
  it("writes a `wall` row per wall and day, and a second run replaces it", async () => {
    const ws = await person();
    const w = await wall(ws, await project(ws));
    expect(
      await saveWallViews(db, [views(ws, w, "2026-12-22", 4), views(ws, w, "2026-12-23", 1)]),
    ).toBe(2);
    expect(await saveWallViews(db, [views(ws, w, "2026-12-23", 3)])).toBe(1);
    expect(await rowsOf(w)).toEqual([
      { day: "2026-12-22", views: 4, type: "wall" },
      { day: "2026-12-23", views: 3, type: "wall" },
    ]);
  });

  it("writes nothing for a wall that does not exist or is in another workspace", async () => {
    const a = await person();
    const b = await person();
    const w = await wall(a, await project(a));
    const ghost = uuidv7();
    expect(
      await saveWallViews(db, [views(b, w, "2026-12-23", 9), views(a, ghost, "2026-12-23", 9)]),
    ).toBe(0);
    expect(await rowsOf(w)).toEqual([]);
    expect(await rowsOf(ghost)).toEqual([]);
  });
});

describe("wallViews", () => {
  it("sums the last 7 and 30 days, today included, for this workspace's walls only", async () => {
    const a = await person();
    const b = await person();
    const p = await project(a);
    const w = await wall(a, p);
    const quiet = await wall(a, p);
    const other = await wall(b, await project(b));
    await saveWallViews(db, [
      views(a, w, "2026-12-23", 2), // today
      views(a, w, "2026-12-17", 3), // 7th day back: in the week
      views(a, w, "2026-12-16", 5), // 8th: the month only
      views(a, w, "2026-11-24", 7), // 30th: the month
      views(a, w, "2026-11-23", 100), // 31st: neither
      views(b, other, "2026-12-23", 50),
    ]);
    expect(await wallViews(a, db, [w, quiet, other], "2026-12-23")).toEqual({
      [w]: { week: 5, month: 17 },
    });
    expect(await wallViews(b, db, [w], "2026-12-23")).toEqual({});
    expect(await wallViews(a, db, [], "2026-12-23")).toEqual({});
    expect(await viewsOfWall(a, db, w, new Date("2026-12-23T20:00:00Z"))).toEqual({
      week: 5,
      month: 17,
    });
    expect(await viewsOfWall(a, db, quiet)).toEqual({ week: 0, month: 0 });
    expect(await viewsOfWall(b, db, w, new Date("2026-12-23T20:00:00Z"))).toEqual({
      week: 0,
      month: 0,
    });
  });

  it("are part of the month's views that the plan counts", async () => {
    const ws = await person();
    const w = await wall(ws, await project(ws));
    await saveWallViews(db, [views(ws, w, "2026-12-03", 40), views(ws, w, "2026-11-30", 9)]);
    expect(await monthViews(ws, db, "2026-12")).toBe(40);
  });
});

describe("deleting a wall deletes its views", () => {
  it("with the wall or its project, and no other wall's", async () => {
    const ws = await person();
    const p = await project(ws);
    const gone = await wall(ws, p);
    const kept = await wall(ws, p);
    const q = await project(ws);
    const inQ = await wall(ws, q);
    await saveWallViews(db, [
      views(ws, gone, "2026-12-23", 1),
      views(ws, kept, "2026-12-23", 1),
      views(ws, inQ, "2026-12-23", 1),
    ]);

    // Another workspace cannot delete them.
    const other = await person();
    expect((await deleteWall(other, db, key, p.id, gone)).ok).toBe(false);
    expect(await rowsOf(gone)).toHaveLength(1);

    expect((await deleteWall(ws, db, key, p.id, gone)).ok).toBe(true);
    expect(await rowsOf(gone)).toEqual([]);
    expect(await rowsOf(kept)).toHaveLength(1);

    expect((await deleteProject(ws, db, key, p.id)).ok).toBe(true);
    expect(await rowsOf(kept)).toEqual([]);
    expect(await rowsOf(inQ)).toHaveLength(1);
    const left = await db
      .select()
      .from(statsDaily)
      .where(and(eq(statsDaily.workspaceId, ws), eq(statsDaily.resourceType, "wall")));
    expect(left).toHaveLength(1);
  });
});
