import { importSealKey } from "@papertwig/core";
import { type BoardPage, NO_BLOCKS } from "@papertwig/core/board-page";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readBoardOfSlug } from "./board-build.ts";
import { boardPage, keepBoardImage, saveBoardPage } from "./board-page.ts";
import { openBoard } from "./feedback.ts";
import type { Db } from "./outbox.ts";
import { createProject, type Project } from "./project.ts";
import { findBoardImage } from "./public-board.ts";
import { user } from "./schema/auth.ts";
import { subscription } from "./schema/billing.ts";
import { board } from "./schema/feedback.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { ensureWorkspace } from "./workspace.ts";

// The blocks around a feedback board (Phase 10): saved, what visitors get of them by plan, the
// pictures they use, and A/B isolation.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(5))));
let drop: () => Promise<void>;
let client: Client;
let db: Db;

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

async function setUp(paid = false): Promise<{ ws: WorkspaceId; project: Project }> {
  const userId = uuidv7();
  await db
    .insert(user)
    .values({ id: userId, name: "Test", email: `${userId}@example.test`, emailVerified: true });
  const ws = (await ensureWorkspace(db, userId)).id;
  const r = await createProject(ws, db, "free", { name: "Acme", slug: `p-${uuidv7().slice(-12)}` });
  if (!r.ok) throw new Error(r.error);
  await openBoard(ws, db, key, r.project.id);
  if (paid) {
    await db.insert(subscription).values({
      userId,
      provider: "dodo",
      providerCustomerId: `cus_${uuidv7()}`,
      providerSubscriptionId: `sub_${uuidv7()}`,
      planKey: "starter",
      status: "active",
    });
  }
  return { ws, project: r.project };
}
const png = () => ({ id: uuidv7(), type: "image/png" as const });
const withBanner = (image: string | null): BoardPage => ({
  ...NO_BLOCKS,
  links: [{ name: "Home", url: "https://acme.com" }],
  banners: [{ place: "side", image, title: "Sponsor", words: "", url: "", button: "" }],
});
const shown = async (project: Project) => (await readBoardOfSlug(db, project.slug))?.snapshot.page;

describe("a board's blocks", () => {
  it("are none at first, and reach visitors once saved", async () => {
    const { ws, project } = await setUp(true);
    expect(await boardPage(ws, db, project.id)).toEqual(NO_BLOCKS);
    expect(await shown(project)).toBeUndefined();
    const picture = png();
    expect(await keepBoardImage(ws, db, project.id, picture)).toEqual({ ok: true, unused: [] });
    const page = withBanner(picture.id);
    const saved = await saveBoardPage(ws, db, key, project.id, page, "starter");
    expect(saved).toMatchObject({ ok: true, page, unused: [] });
    expect(saved.ok && saved.jobIds.length).toBe(1);
    expect(await boardPage(ws, db, project.id)).toEqual(page);
    expect(await shown(project)).toEqual(page);
  });

  it("on Free, cannot gain a banner, and hide the ones a lapsed plan left", async () => {
    const { ws, project } = await setUp();
    const page = withBanner(null);
    expect(await saveBoardPage(ws, db, key, project.id, page, "free")).toEqual({
      ok: false,
      error: "plan",
    });
    expect(await boardPage(ws, db, project.id)).toEqual(NO_BLOCKS);
    await saveBoardPage(ws, db, key, project.id, page, "starter");
    expect(await boardPage(ws, db, project.id)).toEqual(page);
    expect(await shown(project)).toEqual({ ...page, banners: [] });
  });

  it("let go of the pictures they no longer use", async () => {
    const { ws, project } = await setUp(true);
    const [used, spare] = [png(), png()];
    await keepBoardImage(ws, db, project.id, used);
    await keepBoardImage(ws, db, project.id, spare);
    const saved = await saveBoardPage(ws, db, key, project.id, withBanner(used.id), "starter");
    expect(saved).toMatchObject({ ok: true, unused: [spare.id] });
    expect(await findBoardImage(db, project.slug, used.id)).toEqual({
      workspaceId: ws,
      projectId: project.id,
      contentType: "image/png",
    });
    expect(await findBoardImage(db, project.slug, spare.id)).toBeNull();
  });

  it("keep only so many pictures: the oldest one not used goes when there is no room", async () => {
    const { ws, project } = await setUp(true);
    const all = Array.from({ length: 13 }, png);
    const [used, oldest] = all;
    if (!used || !oldest) throw new Error("no pictures");
    await keepBoardImage(ws, db, project.id, used);
    await saveBoardPage(ws, db, key, project.id, withBanner(used.id), "starter");
    for (const p of all.slice(1, 12)) {
      expect(await keepBoardImage(ws, db, project.id, p)).toEqual({ ok: true, unused: [] });
    }
    const last = all[12] ?? png();
    expect(await keepBoardImage(ws, db, project.id, last)).toEqual({
      ok: true,
      unused: [oldest.id],
    });
    expect(await findBoardImage(db, project.slug, oldest.id)).toBeNull();
    for (const p of [used, last]) {
      expect(await findBoardImage(db, project.slug, p.id)).not.toBeNull();
    }
  });

  it("cannot be read or changed from another workspace", async () => {
    const a = await setUp(true);
    const b = await setUp(true);
    const picture = png();
    await keepBoardImage(b.ws, db, b.project.id, picture);
    await saveBoardPage(b.ws, db, key, b.project.id, withBanner(picture.id), "starter");
    expect(await boardPage(a.ws, db, b.project.id)).toBeNull();
    expect(await saveBoardPage(a.ws, db, key, b.project.id, NO_BLOCKS, "starter")).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await keepBoardImage(a.ws, db, b.project.id, png())).toEqual({ ok: false });
    // Nor may A's page show B's picture, or A's address serve it.
    const taken = await saveBoardPage(
      a.ws,
      db,
      key,
      a.project.id,
      withBanner(picture.id),
      "starter",
    );
    expect(taken.ok && taken.page.banners[0]?.image).toBeNull();
    expect(await findBoardImage(db, a.project.slug, picture.id)).toBeNull();
    expect(await boardPage(b.ws, db, b.project.id)).toEqual(withBanner(picture.id));
  });

  it("must be an object in the database", async () => {
    const { project } = await setUp();
    await expect(
      db
        .update(board)
        .set({ page: [] as never })
        .where(eq(board.projectId, project.id)),
    ).rejects.toThrow();
  });
});
