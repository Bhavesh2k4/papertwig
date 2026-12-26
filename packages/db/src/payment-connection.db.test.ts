import { importSealKey } from "@papertwig/core";
import { PAYMENT_REFUSED_DAYS } from "@papertwig/core/purchase";
import { newWall } from "@papertwig/core/testimonial-wall";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "./outbox.ts";
import { connectPayments, disconnectPayments, paymentConnectionOf } from "./payment-connection.ts";
import { createProject, type Project } from "./project.ts";
import { collectionOfSlug, saveTestimonial } from "./public-testimonial.ts";
import {
  dropRefusedPurchases,
  openPaymentKey,
  paymentsFailed,
  purchasesToCheck,
  savePurchase,
} from "./purchase-check.ts";
import { user } from "./schema/auth.ts";
import { outbox } from "./schema/outbox.ts";
import { paymentConnection } from "./schema/payment.ts";
import { testimonial } from "./schema/testimonial.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { setTestimonialsOpen, testimonialOverview } from "./testimonial.ts";
import { setTestimonialStatus } from "./testimonial-decide.ts";
import { createWall } from "./testimonial-wall.ts";
import { readWallOfSlugs } from "./wall-build.ts";
import { ensureWorkspace } from "./workspace.ts";

// Phase 10, "Verified purchase": the owner's key, which testimonials are asked about, and what
// the provider's answers change. The provider itself is core's (stripe-purchase.test.ts).

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(7))));
const sealKey = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(8))));
const KEY = "rk_live_abcdefghij1234567890";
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
// purchasesToCheck looks at every workspace.
beforeEach(async () => {
  await db.delete(testimonial);
  await db.delete(paymentConnection);
});

type Place = { ws: WorkspaceId; p: Project };
async function place(): Promise<Place> {
  const userId = uuidv7();
  await db
    .insert(user)
    .values({ id: userId, name: "Test", email: `${userId}@example.test`, emailVerified: true });
  const ws = (await ensureWorkspace(db, userId)).id;
  const slug = `buy-${++n}-${uuidv7().slice(-6)}`;
  const r = await createProject(ws, db, "pro", { name: "Acme", slug });
  if (!r.ok) throw new Error(r.error);
  await setTestimonialsOpen(ws, db, r.project.id, true);
  return { ws, p: r.project };
}
const connect = ({ ws, p }: Place, pasted = KEY) =>
  connectPayments(ws, db, sealKey, p.id, { provider: "stripe", key: pasted });

/** One sent on the page by a customer whose email was proved; its id. */
async function sent({ ws, p }: Place, email = "ada@example.com", approve = false) {
  const id = uuidv7();
  const words = { rating: 5, text: "Great", name: "Ada", role: "", submitKey: uuidv7() };
  const saved = await saveTestimonial(db, p.slug, id, { ...words, email }, null);
  expect(saved).toEqual({ ok: true, stored: true });
  if (approve) await setTestimonialStatus(ws, db, key, p.id, [id], "approved");
  return id;
}
const rowOf = async (id: string) => {
  const [row] = await db.select().from(testimonial).where(eq(testimonial.id, id));
  if (!row) throw new Error("no such testimonial");
  return row;
};
const theOne = async (at = now) => {
  const [due, ...more] = await purchasesToCheck(db, at, 10);
  expect(more).toEqual([]);
  if (!due) throw new Error("nothing due");
  return due;
};
const jobs = (ws: WorkspaceId, topic: "testimonial.payments_refused" | "wall.snapshot") =>
  db
    .select({ id: outbox.id })
    .from(outbox)
    .where(and(eq(outbox.workspaceId, ws), eq(outbox.topic, topic)));

describe("the owner's key", () => {
  it("is kept sealed, shown by its last four letters, and opens for its own row only", async () => {
    const a = await place();
    expect(await connect(a)).toBe(true);
    expect(await paymentConnectionOf(a.ws, db, a.p.id)).toEqual({
      provider: "stripe",
      keyEnd: "7890",
      refusedAt: null,
    });
    const [row] = await db.select().from(paymentConnection);
    if (!row) throw new Error("not kept");
    expect(JSON.stringify(row)).not.toContain(KEY);
    expect(await openPaymentKey(sealKey, { connectionId: row.id, secret: row.secret })).toBe(KEY);
    await expect(
      openPaymentKey(sealKey, { connectionId: uuidv7(), secret: row.secret }),
    ).rejects.toThrow();
  });

  it("gives way to another provider's, which is asked about the same emails", async () => {
    const a = await place();
    await connect(a);
    const id = await sent(a);
    await savePurchase(db, key, await theOne(), "ch_1", now);
    const dodo = { provider: "dodo", key: "dodo_live_abcdefghij.4321" } as const;
    expect(await connectPayments(a.ws, db, sealKey, a.p.id, dodo)).toBe(true);
    expect(await paymentConnectionOf(a.ws, db, a.p.id)).toMatchObject({
      provider: "dodo",
      keyEnd: "4321",
    });
    // The mark stays until Dodo has answered.
    expect((await rowOf(id)).purchase).toBe("paid");
    expect(await theOne()).toMatchObject({ provider: "dodo", purchaseId: "ch_1" });
  });

  it("can't be read, replaced or removed by another workspace", async () => {
    const [a, b] = [await place(), await place()];
    await connect(a);
    const id = await sent(a);
    await savePurchase(db, key, await theOne(), "ch_1", now);
    expect(await paymentConnectionOf(b.ws, db, a.p.id)).toBeNull();
    expect(await connect({ ws: b.ws, p: a.p }, "rk_live_other00000000000000")).toBe(false);
    expect(await disconnectPayments(b.ws, db, key, a.p.id)).toEqual([]);
    expect(await paymentConnectionOf(a.ws, db, a.p.id)).toMatchObject({ keyEnd: "7890" });
    expect((await rowOf(id)).purchase).toBe("paid");
  });

  it("has the page ask for the email, on a plan that has it", async () => {
    const a = await place();
    expect(await collectionOfSlug(db, a.p.slug)).toMatchObject({ asksEmail: false });
    await connect(a);
    // The test workspace is on Free.
    expect(await collectionOfSlug(db, a.p.slug)).toMatchObject({ plan: "free", asksEmail: false });
  });
});

describe("asking about payments", () => {
  it("asks about new emails first, then daily while there is a payment", async () => {
    const a = await place();
    await connect(a);
    await sent(a, "");
    const [paid, none] = [await sent(a), await sent(a, "bob@example.com")];
    const due = await purchasesToCheck(db, now, 10);
    expect(due.map((d) => [d.id, d.email, d.purchaseId])).toEqual([
      [paid, "ada@example.com", null],
      [none, "bob@example.com", null],
    ]);
    for (const d of due) await savePurchase(db, key, d, d.id === paid ? "ch_1" : null, now);
    expect(await rowOf(none)).toMatchObject({ purchase: "none", purchaseId: null });
    expect(await purchasesToCheck(db, later(0.9), 10)).toEqual([]);
    expect(await theOne(later(1.1))).toMatchObject({ id: paid, purchaseId: "ch_1" });
  });

  it("asks nothing without a key, nor about a rejected one", async () => {
    const [a, b] = [await place(), await place()];
    await sent(a);
    await connect(b);
    await setTestimonialStatus(b.ws, db, key, b.p.id, [await sent(b)], "rejected");
    expect(await purchasesToCheck(db, now, 10)).toEqual([]);
  });

  it("puts the mark on a wall, takes it off after a refund, and tells the owner which", async () => {
    const a = await place();
    await connect(a);
    const id = await sent(a, "ada@example.com", true);
    const wall = await createWall(a.ws, db, key, a.p.id, newWall("Home", []));
    expect(wall.ok).toBe(true);
    const card = async () => (await readWallOfSlugs(db, a.p.slug, "home"))?.snapshot.cards[0];
    const onWall = async () => (await card())?.purchased;
    const seen = async () =>
      (await testimonialOverview(a.ws, db, a.p.id, { show: "approved", q: "" }))?.testimonials[0]
        ?.buyer;
    expect(await card()).toMatchObject({ purchased: false, emailProved: true });
    expect(await seen()).toEqual({ email: "ada@example.com", purchase: null });

    const first = await savePurchase(db, key, await theOne(), "ch_1", now);
    expect(first).toMatchObject({ purchase: "paid", jobIds: [expect.any(String)] });
    expect(await onWall()).toBe(true);
    // The same answer again builds nothing.
    const due = await theOne(later(2));
    expect(await savePurchase(db, key, due, "ch_1", later(2))).toEqual({
      purchase: "paid",
      jobIds: [],
    });
    const gone = await savePurchase(db, key, due, null, later(3));
    expect(gone).toMatchObject({ purchase: "refunded", jobIds: [expect.any(String)] });
    expect(await rowOf(id)).toMatchObject({ purchase: "refunded", purchaseId: "ch_1" });
    expect(await onWall()).toBe(false);
    expect(await seen()).toEqual({ email: "ada@example.com", purchase: "refunded" });
    // The email is never in the public copy.
    const copy = await readWallOfSlugs(db, a.p.slug, "home");
    expect(JSON.stringify(copy)).not.toContain("ada@example.com");
  });

  it("asks everyone again with a new key, and saves nothing from the old one", async () => {
    const a = await place();
    await connect(a);
    const id = await sent(a);
    const old = await theOne();
    await savePurchase(db, key, old, "ch_1", now);
    await connect(a, "rk_live_abcdefghij1234560000");
    expect(await savePurchase(db, key, old, null, now)).toEqual({ purchase: null, jobIds: [] });
    // The mark stays until the new account says otherwise.
    expect((await rowOf(id)).purchase).toBe("paid");
    expect(await theOne()).toMatchObject({ id, purchaseId: "ch_1" });
  });

  it("loses the marks when the owner disconnects, and keeps the emails", async () => {
    const a = await place();
    await connect(a);
    const id = await sent(a, "ada@example.com", true);
    await createWall(a.ws, db, key, a.p.id, newWall("Home", []));
    await savePurchase(db, key, await theOne(), "ch_1", now);
    expect(await disconnectPayments(a.ws, db, key, a.p.id)).toHaveLength(1);
    expect(await rowOf(id)).toMatchObject({
      authorEmail: "ada@example.com",
      purchase: null,
      purchaseId: null,
    });
    expect(await paymentConnectionOf(a.ws, db, a.p.id)).toBeNull();
    await connect(a);
    expect(await theOne()).toMatchObject({ id });
  });
});

describe("a provider that doesn't answer", () => {
  it("is left alone for an hour, and changes nothing", async () => {
    const a = await place();
    await connect(a);
    const id = await sent(a);
    const due = await theOne();
    expect(await paymentsFailed(db, key, due.connectionId, "unavailable", now)).toEqual([]);
    expect(await purchasesToCheck(db, now, 10)).toEqual([]);
    expect(await theOne(later(0.05))).toMatchObject({ id });
    expect(await paymentConnectionOf(a.ws, db, a.p.id)).toMatchObject({ refusedAt: null });
  });

  it("tells the owners once that the key is refused, and drops the marks after a week", async () => {
    const [a, b] = [await place(), await place()];
    await connect(a);
    const id = await sent(a, "ada@example.com", true);
    await createWall(a.ws, db, key, a.p.id, newWall("Home", []));
    await savePurchase(db, key, await theOne(), "ch_1", now);
    await connect(b);
    const other = await sent(b);
    const [due] = await purchasesToCheck(db, now, 10);
    if (!due) throw new Error("nothing due");
    await savePurchase(db, key, due, "ch_2", now);

    const { connectionId } = (await purchasesToCheck(db, later(2), 10)).find(
      (d) => d.id === id,
    ) ?? {
      connectionId: "",
    };
    expect(await paymentsFailed(db, key, connectionId, "refused", now)).toHaveLength(1);
    expect(await paymentsFailed(db, key, connectionId, "refused", later(1))).toEqual([]);
    expect(await jobs(a.ws, "testimonial.payments_refused")).toHaveLength(1);
    expect((await paymentConnectionOf(a.ws, db, a.p.id))?.refusedAt).toEqual(now);

    const early = later(PAYMENT_REFUSED_DAYS - 0.1);
    expect(await dropRefusedPurchases(db, key, early)).toEqual({ projects: 0, jobIds: [] });
    const dropped = await dropRefusedPurchases(db, key, later(PAYMENT_REFUSED_DAYS + 0.1));
    expect(dropped).toMatchObject({ projects: 1, jobIds: [expect.any(String)] });
    expect((await rowOf(id)).purchase).toBeNull();
    expect((await rowOf(other)).purchase).toBe("paid");

    // It works again: the mark is back, and the next refusal is told anew.
    const again = await purchasesToCheck(db, later(8), 10);
    const back = again.find((d) => d.id === id);
    if (!back) throw new Error("not asked again");
    await savePurchase(db, key, back, "ch_1", later(8));
    expect((await rowOf(id)).purchase).toBe("paid");
    expect(await paymentConnectionOf(a.ws, db, a.p.id)).toMatchObject({ refusedAt: null });
  });
});

describe("the tables' rules", () => {
  it("keep an email to the page's own testimonials and a form's, and a payment to a found one", async () => {
    const a = await place();
    const base = { workspaceId: a.ws, projectId: a.p.id, text: "Hi", authorName: "Ada" };
    const byForm = { ...base, rating: 5, consentAt: now, source: "form" as const };
    const email = { ...byForm, authorEmail: "ada@example.com" };
    const at = { purchaseCheckedAt: now };
    for (const wrong of [
      { ...byForm, authorEmail: "Ada@example.com" },
      { ...email, source: "manual" as const, consentBy: "u" },
      { ...byForm, ...at, purchase: "none" as const },
      { ...email, purchase: "none" as const },
      { ...email, ...at, purchase: "paid" as const },
      { ...email, ...at, purchase: "refunded" as const },
      { ...email, ...at, purchase: "none" as const, purchaseId: "ch_1" },
      { ...email, ...at, purchaseId: "ch_1" },
      { ...byForm, purchaseId: "ch_1" },
    ])
      await expect(
        db.insert(testimonial).values({ ...wrong, id: uuidv7() }),
        JSON.stringify(wrong),
      ).rejects.toThrow();
    await expect(
      db.insert(testimonial).values({ ...email, ...at, id: uuidv7(), purchase: "none" }),
    ).resolves.toBeDefined();
  });
});
