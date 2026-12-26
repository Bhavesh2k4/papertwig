import { importSealKey } from "@papertwig/core";
import { INVITES_A_DAY, INVITES_WAITING_MAX } from "@papertwig/core/testimonial-invite";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "./outbox.ts";
import { createProject, type Project } from "./project.ts";
import { invitedCustomer, stopInvites } from "./public-invite.ts";
import { saveTestimonial } from "./public-testimonial.ts";
import { user } from "./schema/auth.ts";
import { subscription } from "./schema/billing.ts";
import { outbox } from "./schema/outbox.ts";
import { testimonialInvite } from "./schema/testimonial-invite.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { setTestimonialsOpen } from "./testimonial.ts";
import { addInvites, inviteOverview, removeInvite } from "./testimonial-invite.ts";
import { inviteSent, queueInvites, takeInvite } from "./testimonial-invite-send.ts";
import { ensureWorkspace } from "./workspace.ts";

// Phase 10, invites to leave a testimonial: adding, what goes out and when, replies and
// unsubscribing. The email itself is jobs testimonial-invite.test.ts.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(7))));
const DAY = 24 * 3600_000;
const now = new Date();
const later = (days: number) => new Date(now.getTime() + days * DAY);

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
// queueInvites looks at every workspace.
beforeEach(async () => {
  await db.delete(testimonialInvite);
  await db.delete(outbox);
});

type Place = { ws: WorkspaceId; p: Project };
async function place({ paid = true, open = true } = {}): Promise<Place> {
  const userId = uuidv7();
  await db
    .insert(user)
    .values({ id: userId, name: "Test", email: `${userId}@example.test`, emailVerified: true });
  const ws = (await ensureWorkspace(db, userId)).id;
  if (paid) await subscribe(userId);
  const slug = `inv-${++n}-${uuidv7().slice(-6)}`;
  const r = await createProject(ws, db, "pro", { name: "Acme", slug });
  if (!r.ok) throw new Error(r.error);
  if (open) await setTestimonialsOpen(ws, db, r.project.id, true);
  return { ws, p: r.project };
}
const subscribe = (userId: string) =>
  db.insert(subscription).values({
    userId,
    provider: "dodo",
    providerCustomerId: `cus_${uuidv7()}`,
    providerSubscriptionId: `sub_${uuidv7()}`,
    planKey: "starter",
    status: "active",
  });
const emails = (count: number, from = "a") =>
  Array.from({ length: count }, (_, i) => `${from}${i}@example.com`);
const add = ({ ws, p }: Place, to: string[], message = "Would you?") =>
  addInvites(ws, db, p.id, { emails: to, message });
const overview = async ({ ws, p }: Place, show: "all" | "quiet" | "replied" = "all", page = 1) => {
  const found = await inviteOverview(ws, db, p.id, { show, page });
  if (!found) throw new Error("no project");
  return found;
};
const queue = (at = now, perDay = 1000, limit = 1000) =>
  queueInvites(db, key, { now: at, perDay, limit });
const rows = ({ p }: Place) =>
  db.select().from(testimonialInvite).where(eq(testimonialInvite.projectId, p.id));
/** The first of the place's invites, sent `days` ago. */
async function sentOne(at: Place, days = 0) {
  await add(at, ["ada@example.com"]);
  const [row] = await rows(at);
  if (!row) throw new Error("no invite");
  const when = later(-days);
  await db
    .update(testimonialInvite)
    .set({ queuedAt: when, sentAt: when })
    .where(eq(testimonialInvite.id, row.id));
  return row.id;
}

describe("addInvites", () => {
  it("adds each address once a project, and says who was there before", async () => {
    const a = await place();
    expect(await add(a, ["ada@example.com", "grace@example.com"])).toEqual({
      ok: true,
      added: 2,
      known: 0,
      unsubscribed: 0,
    });
    const ada = (await rows(a)).find((r) => r.email === "ada@example.com");
    expect(await stopInvites(db, a.p.slug, ada?.id ?? "")).toBe(true);
    expect(await add(a, ["ada@example.com", "grace@example.com", "lin@example.com"])).toEqual({
      ok: true,
      added: 1,
      known: 1,
      unsubscribed: 1,
    });
    // Another project may ask them too.
    expect(await add(await place(), ["ada@example.com"])).toMatchObject({ added: 1 });
  });

  it("lets only so many wait, at once too", async () => {
    const a = await place();
    expect(await add(a, emails(INVITES_WAITING_MAX - 1))).toMatchObject({ ok: true });
    expect(await add(a, emails(2, "b"))).toEqual({ ok: false, error: "waiting" });
    expect(await add(a, emails(1, "b"))).toMatchObject({ added: 1 });
    // Nothing new to add is no error.
    expect(await add(a, emails(3))).toMatchObject({ ok: true, added: 0, known: 3 });
  });

  it("refuses an address in capitals or an empty message", async () => {
    const a = await place();
    await expect(add(a, ["Ada@example.com"])).rejects.toMatchObject({
      cause: { constraint: "testimonial_invite_email" },
    });
    await expect(add(a, ["ada@example.com"], "")).rejects.toMatchObject({
      cause: { constraint: "testimonial_invite_message" },
    });
  });
});

describe("another workspace", () => {
  it("sees, adds and removes nothing", async () => {
    const a = await place();
    const b = await place();
    await add(a, ["ada@example.com"]);
    const [row] = await rows(a);
    const id = row?.id ?? "";
    expect(await inviteOverview(b.ws, db, a.p.id, { show: "all", page: 1 })).toBeNull();
    expect(await addInvites(b.ws, db, a.p.id, { emails: ["x@example.com"], message: "x" })).toEqual(
      { ok: false, error: "not_found" },
    );
    expect(await removeInvite(b.ws, db, a.p.id, id)).toBe(false);
    expect(await removeInvite(b.ws, db, b.p.id, id)).toBe(false);
    expect(await invitedCustomer(db, b.p.slug, id)).toBeNull();
    expect(await stopInvites(db, b.p.slug, id)).toBe(false);
    expect(await db.transaction((tx) => takeInvite(tx, b.ws, id))).toBeNull();
    expect(await rows(a)).toEqual([row]);
  });
});

describe("queueInvites", () => {
  it("queues each once, oldest first, within a workspace's day", async () => {
    const a = await place();
    await add(a, emails(INVITES_A_DAY + 5));
    const jobs = await queue();
    expect(jobs).toHaveLength(INVITES_A_DAY);
    expect(await db.select({ id: outbox.id }).from(outbox)).toHaveLength(INVITES_A_DAY);
    expect(await queue()).toEqual([]);
    // One whose job was lost is due again a day later, with the rest.
    const next = await queue(later(1.01));
    expect(next).toHaveLength(INVITES_A_DAY);
  });

  it("keeps to the day for everyone together, those who sent the fewest first", async () => {
    const a = await place();
    const b = await place();
    await add(a, emails(15));
    expect(await queue(now, 1000, 5)).toHaveLength(5);
    await add(b, emails(3));
    expect(await queue(now, 10)).toHaveLength(5);
    const queued = async (at: Place) => (await rows(at)).filter((r) => r.queuedAt).length;
    expect([await queued(a), await queued(b)]).toEqual([7, 3]);
    expect(await queue(now, 10)).toEqual([]);
    expect(await queue(now, 0)).toEqual([]);
  });

  it("sends none on Free, or while the page is off", async () => {
    const free = await place({ paid: false });
    const off = await place({ open: false });
    await add(free, ["ada@example.com"]);
    await add(off, ["ada@example.com"]);
    expect(await queue()).toEqual([]);
    await setTestimonialsOpen(off.ws, db, off.p.id, true);
    expect(await queue()).toHaveLength(1);
  });

  it("reminds once, after five days, and never a month late", async () => {
    const early = await place();
    const due = await place();
    const old = await place();
    await sentOne(early, 4);
    const id = await sentOne(due, 5.1);
    await sentOne(old, 31);
    expect(await queue()).toHaveLength(1);
    expect(await db.transaction((tx) => takeInvite(tx, due.ws, id))).toEqual({
      email: "ada@example.com",
      message: "Would you?",
      reminder: true,
      project: { name: "Acme", slug: due.p.slug },
    });
    await db.transaction((tx) => inviteSent(tx, due.ws, id, "reminded"));
    expect(await db.transaction((tx) => takeInvite(tx, due.ws, id))).toBeNull();
    expect((await overview(due)).invites).toMatchObject([{ state: "reminded" }]);
    expect(await rows(due)).toMatchObject([{ queuedAt: now }]);
  });

  it("leaves alone who replied, unsubscribed or can't be reached", async () => {
    for (const stop of ["repliedAt", "unsubscribedAt", "failedAt"] as const) {
      const a = await place();
      const id = await sentOne(a, 6);
      await db
        .update(testimonialInvite)
        .set({ [stop]: now })
        .where(eq(testimonialInvite.id, id));
      expect(await queue(), stop).toEqual([]);
      expect(await db.transaction((tx) => takeInvite(tx, a.ws, id)), stop).toBeNull();
    }
  });
});

describe("a reply", () => {
  const words = { rating: 5, text: "Great", name: "Ada", role: "" };
  const send = ({ p }: Place, by: { inviteId?: string; email?: string }) =>
    saveTestimonial(db, p.slug, uuidv7(), { ...words, submitKey: uuidv7(), ...by }, null);

  it("counts by the invite's link, or by an email proved theirs", async () => {
    const byLink = await place();
    const byEmail = await place();
    const id = await sentOne(byLink);
    await sentOne(byEmail);
    await send(byLink, {});
    expect((await overview(byLink)).counts).toEqual({ all: 1, quiet: 1, replied: 0 });
    await send(byLink, { inviteId: id });
    await send(byEmail, { email: "ada@example.com" });
    for (const at of [byLink, byEmail])
      expect((await overview(at, "replied")).invites).toMatchObject([{ state: "replied" }]);
    // Not another project's.
    const other = await place();
    const theirs = await sentOne(other);
    await send(byLink, { inviteId: theirs });
    expect((await overview(other)).counts.replied).toBe(0);
  });
});

describe("the list", () => {
  it("has each invite's last news, and removes only one that never went out", async () => {
    const a = await place();
    const id = await sentOne(a);
    await add(a, ["grace@example.com"], "Another message");
    const seen = await overview(a);
    expect(seen).toMatchObject({ open: true, page: 1, message: "Another message" });
    expect(seen.counts).toEqual({ all: 2, quiet: 1, replied: 0 });
    expect(seen.invites).toMatchObject([
      { email: "grace@example.com", state: "waiting", removable: true },
      { email: "ada@example.com", state: "sent", removable: false },
    ]);
    expect((await overview(a, "quiet", 9)).invites).toHaveLength(1);
    expect(await removeInvite(a.ws, db, a.p.id, id)).toBe(false);
    expect(await removeInvite(a.ws, db, a.p.id, seen.invites[0]?.id ?? "")).toBe(true);
    expect((await overview(a)).counts.all).toBe(1);
    // Unsubscribing twice keeps the first time.
    expect(await stopInvites(db, a.p.slug, id)).toBe(true);
    const [before] = await rows(a);
    expect(await stopInvites(db, a.p.slug, id)).toBe(true);
    expect(await rows(a)).toEqual([before]);
    expect((await overview(a)).invites).toMatchObject([{ state: "unsubscribed" }]);
  });
});
