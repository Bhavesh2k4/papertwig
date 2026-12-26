import { FilesDeletePayload, importSealKey, unseal } from "@papertwig/core";
import { collectPageOf } from "@papertwig/core/testimonial-collect";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "./outbox.ts";
import { createProject, deleteProject, type Project, renameProject } from "./project.ts";
import { collectionOfSlug, findCollectLogo } from "./public-testimonial.ts";
import { user } from "./schema/auth.ts";
import { subscription } from "./schema/billing.ts";
import { outbox } from "./schema/outbox.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { setTestimonialsOpen } from "./testimonial.ts";
import { collectSettings, saveCollectPage, setCollectLogo } from "./testimonial-collect.ts";
import { ensureWorkspace } from "./workspace.ts";

// The page that collects testimonials (Phase 10): its settings and logo, what the public
// page gets of them by plan, A/B isolation, and the logo's file going with its project.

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

async function setUp(): Promise<{ userId: string; ws: WorkspaceId; project: Project }> {
  const userId = uuidv7();
  await db
    .insert(user)
    .values({ id: userId, name: "Test", email: `${userId}@example.test`, emailVerified: true });
  const ws = (await ensureWorkspace(db, userId)).id;
  const r = await createProject(ws, db, "free", { name: "Acme", slug: `c-${uuidv7().slice(-12)}` });
  if (!r.ok) throw new Error(r.error);
  await setTestimonialsOpen(ws, db, r.project.id, true);
  return { userId, ws, project: r.project };
}
const LOGO = { id: uuidv7(), type: "image/png" as const };
const changed = {
  ...collectPageOf(null, "Acme"),
  title: "How was it?",
  asks: { role: false, photo: true, video: false },
  theme: "forest",
};

describe("the collection page's settings", () => {
  it("start as the defaults, and are what the public page gets once saved", async () => {
    const { ws, project } = await setUp();
    expect(await collectSettings(ws, db, project.id)).toEqual({
      open: true,
      page: collectPageOf(null, "Acme"),
      logoId: null,
    });
    expect(await saveCollectPage(ws, db, project.id, changed)).toBe(true);
    expect((await collectSettings(ws, db, project.id))?.page).toEqual(changed);
    expect((await collectionOfSlug(db, project.slug))?.page).toEqual(changed);
  });

  it("keep following the project's name until the intro is changed", async () => {
    const { ws, project } = await setUp();
    await saveCollectPage(ws, db, project.id, changed);
    await renameProject(ws, db, key, project.id, "Fern");
    expect((await collectionOfSlug(db, project.slug))?.page.intro).toBe(
      "Tell others what you think of Fern.",
    );
  });

  it("show the logo only on a plan that has it, and hand back the one it replaces", async () => {
    const { userId, ws, project } = await setUp();
    expect(await setCollectLogo(ws, db, project.id, LOGO)).toEqual({ ok: true, old: null });
    expect((await collectionOfSlug(db, project.slug))?.logoId).toBeNull();
    await db.insert(subscription).values({
      userId,
      provider: "dodo",
      providerCustomerId: `cus_${uuidv7()}`,
      providerSubscriptionId: `sub_${uuidv7()}`,
      planKey: "starter",
      status: "active",
    });
    expect((await collectionOfSlug(db, project.slug))?.logoId).toBe(LOGO.id);
    expect(await findCollectLogo(db, project.slug, LOGO.id)).toEqual({
      workspaceId: ws,
      projectId: project.id,
      contentType: "image/png",
    });
    expect(await setCollectLogo(ws, db, project.id, null)).toEqual({ ok: true, old: LOGO.id });
    expect(await findCollectLogo(db, project.slug, LOGO.id)).toBeNull();
  });

  it("cannot be read or changed from another workspace", async () => {
    const a = await setUp();
    const b = await setUp();
    await setCollectLogo(b.ws, db, b.project.id, LOGO);
    expect(await collectSettings(a.ws, db, b.project.id)).toBeNull();
    expect(await saveCollectPage(a.ws, db, b.project.id, changed)).toBe(false);
    expect(await setCollectLogo(a.ws, db, b.project.id, null)).toEqual({ ok: false });
    expect(await findCollectLogo(db, a.project.slug, LOGO.id)).toBeNull();
    expect(await collectSettings(b.ws, db, b.project.id)).toEqual({
      open: true,
      page: collectPageOf(null, "Acme"),
      logoId: LOGO.id,
    });
  });

  it("take the logo's file with a deleted project that has no photos", async () => {
    const { ws, project } = await setUp();
    await setCollectLogo(ws, db, project.id, LOGO);
    const gone = await deleteProject(ws, db, key, project.id);
    if (!gone.ok) throw new Error(gone.error);
    const jobs = await db.select().from(outbox).where(eq(outbox.workspaceId, ws));
    const job = jobs.find((j) => j.topic === "files.delete");
    if (!job) throw new Error("no files.delete job");
    const payload = FilesDeletePayload.parse(await unseal(key, job.id, job.payload));
    expect(payload.projectIds).toEqual([project.id]);
  });
});
