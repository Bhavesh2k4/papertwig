import { importSealKey } from "@papertwig/core";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "./outbox.ts";
import { createProject, type Project } from "./project.ts";
import { saveTestimonial } from "./public-testimonial.ts";
import { user } from "./schema/auth.ts";
import { testimonial } from "./schema/testimonial.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { addTestimonials, setTestimonialsOpen, testimonialOverview } from "./testimonial.ts";
import { setTestimonialStatus } from "./testimonial-decide.ts";
import { createWall } from "./testimonial-wall.ts";
import { takeWallForSnapshot } from "./wall-build.ts";
import { ensureWorkspace } from "./workspace.ts";

// Phase 8 slice 8: a testimonial's optional YouTube or Loom video. Kept as its provider and
// id only (the table's checks), from the collection form or the owner's add, shown to the
// owner in the queue, and on a wall only once approved.

const YT = "dQw4w9WgXcQ";
const LOOM = "e5b8c04bca094dd8a5507925ab887002";
const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(8))));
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

async function setup(): Promise<{ ws: WorkspaceId; userId: string; p: Project }> {
  const userId = uuidv7();
  await db
    .insert(user)
    .values({ id: userId, name: "Test", email: `${userId}@example.test`, emailVerified: true });
  const ws = (await ensureWorkspace(db, userId)).id;
  const r = await createProject(ws, db, "pro", {
    name: "Acme",
    slug: `video-${++n}-${uuidv7().slice(-6)}`,
  });
  if (!r.ok) throw new Error(r.error);
  return { ws, userId, p: r.project };
}

const content = { rating: 5, text: "Lovely", name: "Ada", role: "" };

describe("a testimonial's video", () => {
  it("is stored from the collection form and shown to the owner in the queue", async () => {
    const { ws, p } = await setup();
    await setTestimonialsOpen(ws, db, p.id, true);
    const id = uuidv7();
    const video = { provider: "youtube" as const, id: YT };
    expect(
      await saveTestimonial(db, p.slug, id, { ...content, submitKey: uuidv7(), video }, null),
    ).toEqual({ ok: true, stored: true });
    const [stored] = await db.select().from(testimonial).where(eq(testimonial.id, id));
    expect([stored?.videoProvider, stored?.videoId]).toEqual(["youtube", YT]);
    const overview = await testimonialOverview(ws, db, p.id);
    expect(overview?.testimonials.map((t) => t.video)).toEqual([video]);
  });

  it("is stored from the owner's add, and none is none", async () => {
    const { ws, userId, p } = await setup();
    const loom = { provider: "loom" as const, id: LOOM };
    const rows = [
      { ...content, id: uuidv7(), avatar: null, video: loom },
      { ...content, id: uuidv7(), avatar: null },
    ];
    await addTestimonials(ws, db, p.id, rows, { source: "manual", key: uuidv7(), userId });
    const overview = await testimonialOverview(ws, db, p.id);
    expect(overview?.testimonials.map((t) => t.video).sort()).toEqual([loom, null].sort());
  });

  it("is on a wall's card only once approved", async () => {
    const { ws, p } = await setup();
    await setTestimonialsOpen(ws, db, p.id, true);
    const id = uuidv7();
    const video = { provider: "youtube" as const, id: YT };
    await saveTestimonial(db, p.slug, id, { ...content, submitKey: uuidv7(), video }, null);
    const made = await createWall(ws, db, key, p.id, {
      name: "Home",
      slug: "home",
      layout: "masonry",
      pick: "all",
      tags: [],
      minRating: null,
      picked: [],
      theme: "plain",
      sites: [],
    });
    if (!made.ok) throw new Error(made.error);
    const cards = async () =>
      (await db.transaction((tx) => takeWallForSnapshot(tx, made.id)))?.snapshot.cards;
    expect(await cards()).toEqual([]);
    await setTestimonialStatus(ws, db, key, p.id, [id], "approved");
    expect((await cards())?.map((c) => c.video)).toEqual([video]);
  });

  it("keeps only a provider it knows with an id of that provider's form (the table's checks)", async () => {
    const { ws, p } = await setup();
    const base = {
      workspaceId: ws,
      projectId: p.id,
      rating: 5,
      text: "Lovely",
      authorName: "Ada",
      consentAt: new Date(),
    };
    const wrong: { videoProvider?: "youtube" | "loom"; videoId?: string }[] = [
      { videoProvider: "youtube" },
      { videoId: YT },
      { videoProvider: "youtube", videoId: LOOM },
      { videoProvider: "youtube", videoId: `${YT}"><script>` },
      { videoProvider: "loom", videoId: YT },
      { videoProvider: "loom", videoId: LOOM.toUpperCase() },
      { videoProvider: "vimeo" as "loom", videoId: LOOM },
    ];
    for (const w of wrong) {
      await expect(
        db.insert(testimonial).values({ ...base, id: uuidv7(), ...w }),
        JSON.stringify(w),
      ).rejects.toThrow();
    }
    for (const right of [
      { videoProvider: "youtube" as const, videoId: YT },
      { videoProvider: "loom" as const, videoId: LOOM },
    ]) {
      await expect(
        db.insert(testimonial).values({ ...base, id: uuidv7(), ...right }),
      ).resolves.toBeDefined();
    }
  });
});
