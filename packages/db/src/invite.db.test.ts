import { importSealKey } from "@papertwig/core";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { cancelInvite, createInvite, inviteSeats, listInvites, resendInvite } from "./invite.ts";
import { acceptInvite, findInvite } from "./invite-accept.ts";
import type { Db } from "./outbox.ts";
import { member, rateLimit, user } from "./schema/auth.ts";
import { subscription } from "./schema/billing.ts";
import { outbox } from "./schema/outbox.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { createWorkspace, ensureWorkspace } from "./workspace.ts";

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(7))));
const NOW = new Date("2026-12-17T10:00:00Z");
const HOUR = 3_600_000;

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
  await Promise.all(clients.map((c) => c.end()));
  await drop();
});

async function newUser(): Promise<{ id: string; email: string; name: string }> {
  const id = uuidv7();
  const email = `${id}@example.test`;
  await db.insert(user).values({ id, name: "", email, emailVerified: true });
  return { id, email, name: "" };
}

async function subscribe(userId: string, planKey: "starter" | "pro") {
  await db.insert(subscription).values({
    userId,
    provider: "dodo",
    providerCustomerId: `cus_${uuidv7()}`,
    providerSubscriptionId: `sub_${uuidv7()}`,
    planKey,
    status: "active",
  });
}

async function owner(plan?: "starter" | "pro") {
  const inviter = await newUser();
  if (plan) await subscribe(inviter.id, plan);
  const ws = await ensureWorkspace(db, inviter.id);
  return { inviter, ws: ws.id };
}

let tokens = 0;
const send = (inviter: { id: string; email: string; name: string }, now = NOW) => {
  const tokenHash = `hash-${++tokens}-${uuidv7()}`;
  return {
    tokenHash,
    url: `https://app.test/invite/t${tokens}`,
    inviter,
    workspaceName: "Acme",
    now,
  };
};

const invite = (
  ws: WorkspaceId,
  inviter: { id: string; email: string; name: string },
  email: string,
  conn = db,
) => createInvite(ws, conn, key, email, send(inviter));

const address = () => `${uuidv7()}@example.test`;

describe("createInvite", () => {
  it("Free has no seats; Starter has 3, and a pending invite takes one", async () => {
    const free = await owner();
    expect(await invite(free.ws, free.inviter, address())).toEqual({
      ok: false,
      error: "seats",
      limit: 0,
      used: 0,
    });

    const { inviter, ws } = await owner("starter");
    for (let i = 0; i < 3; i++) expect((await invite(ws, inviter, address())).ok).toBe(true);
    expect(await invite(ws, inviter, address())).toMatchObject({ ok: false, limit: 3, used: 3 });
    expect(await inviteSeats(ws, db, NOW)).toEqual({ used: 3, limit: 3, plan: "starter" });
    expect(await listInvites(ws, db)).toHaveLength(3);
  });

  it("extra seats add room; fewer keep everyone but refuse new invites (Phase 6b slice 4)", async () => {
    const { inviter, ws } = await owner("starter");
    const extraSeats = (n: number) =>
      db.update(subscription).set({ extraSeats: n }).where(eq(subscription.userId, inviter.id));
    await extraSeats(2);
    for (let i = 0; i < 5; i++) expect((await invite(ws, inviter, address())).ok).toBe(true);
    expect(await invite(ws, inviter, address())).toMatchObject({ ok: false, limit: 5, used: 5 });

    // The add-on removed at the renewal: the five stay, and nobody new fits.
    await extraSeats(0);
    expect(await listInvites(ws, db)).toHaveLength(5);
    expect(await inviteSeats(ws, db, NOW)).toEqual({ used: 5, limit: 3, plan: "starter" });
    expect(await invite(ws, inviter, address())).toMatchObject({ ok: false, limit: 3, used: 5 });

    // Extra seats count only on a plan that sells them.
    await db.delete(subscription).where(eq(subscription.userId, inviter.id));
    expect((await inviteSeats(ws, db, NOW)).limit).toBe(0);
  });

  it("writes a sealed workspace.invite email for the row's workspace", async () => {
    const { inviter, ws } = await owner("starter");
    const sent = await invite(ws, inviter, address());
    if (!sent.ok) throw new Error(sent.error);
    const [row] = await db.select().from(outbox).where(eq(outbox.id, sent.jobId));
    expect(row).toMatchObject({ topic: "workspace.invite", workspaceId: ws });
    expect(JSON.stringify(row?.payload)).not.toContain("example.test");
  });

  it("refuses yourself, a member and a second invite to one address", async () => {
    const { inviter, ws } = await owner("starter");
    expect(await invite(ws, inviter, inviter.email)).toEqual({ ok: false, error: "self" });
    const sam = await newUser();
    await db
      .insert(member)
      .values({ id: uuidv7(), organizationId: ws, userId: sam.id, role: "member", createdAt: NOW });
    expect(await invite(ws, inviter, sam.email)).toEqual({ ok: false, error: "member" });
    const ana = address();
    expect((await invite(ws, inviter, ana)).ok).toBe(true);
    expect(await invite(ws, inviter, ana)).toEqual({ ok: false, error: "pending" });
  });

  it("a person in two of the owner's workspaces takes one seat", async () => {
    const { inviter, ws } = await owner("starter");
    const second = await createWorkspace(db, inviter.id, "Second");
    if (!second.ok) throw new Error("no workspace");
    const sam = address();
    expect((await invite(ws, inviter, sam)).ok).toBe(true);
    expect((await invite(ws, inviter, address())).ok).toBe(true);
    expect((await invite(ws, inviter, address())).ok).toBe(true);
    // Full at 3, but Sam holds a seat already.
    expect((await invite(second.id as WorkspaceId, inviter, sam)).ok).toBe(true);
    expect(await invite(second.id as WorkspaceId, inviter, address())).toMatchObject({
      ok: false,
      error: "seats",
    });
  });

  it("another owner's people don't count", async () => {
    const a = await owner("starter");
    const b = await owner("starter");
    for (let i = 0; i < 3; i++) await invite(b.ws, b.inviter, address());
    expect((await invite(a.ws, a.inviter, address())).ok).toBe(true);
  });

  it("two invites at once for the last seat: one is sent", async () => {
    const { inviter, ws } = await owner("starter");
    await invite(ws, inviter, address());
    await invite(ws, inviter, address());
    const conns = await Promise.all([connect(), connect()]);
    const results = await Promise.all(conns.map((c) => invite(ws, inviter, address(), c)));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect((await inviteSeats(ws, db, NOW)).used).toBe(3);
  });

  it("stops at 20 emails a day per inviter", async () => {
    const { inviter, ws } = await owner("pro");
    await db.insert(rateLimit).values({
      id: uuidv7(),
      key: `invite-email:${inviter.id}`,
      count: 20,
      lastRequest: NOW.getTime() - HOUR,
    });
    expect(await invite(ws, inviter, address())).toEqual({ ok: false, error: "daily" });
    // The next day the window starts again.
    const later = createInvite(
      ws,
      db,
      key,
      address(),
      send(inviter, new Date(NOW.getTime() + 24 * HOUR)),
    );
    expect((await later).ok).toBe(true);
  });
});

describe("resend and cancel", () => {
  it("resends at most hourly, with a new link and 7 more days", async () => {
    const { inviter, ws } = await owner("starter");
    const first = send(inviter);
    await createInvite(ws, db, key, address(), first);
    const [row] = await listInvites(ws, db);
    if (!row) throw new Error("no invite");
    expect(
      await resendInvite(ws, db, key, row.id, send(inviter, new Date(NOW.getTime() + HOUR / 2))),
    ).toEqual({
      ok: false,
      error: "resend_soon",
    });
    const again = send(inviter, new Date(NOW.getTime() + 2 * HOUR));
    expect((await resendInvite(ws, db, key, row.id, again)).ok).toBe(true);
    expect(await findInvite(db, first.tokenHash, again.now)).toBeNull();
    expect((await findInvite(db, again.tokenHash, again.now))?.live).toBe(true);
    const [after] = await listInvites(ws, db);
    expect(after?.expiresAt.getTime()).toBe(again.now.getTime() + 7 * 24 * HOUR);
  });

  it("cancel frees the seat and stops the link; an expired invite holds no seat", async () => {
    const { inviter, ws } = await owner("starter");
    const s = send(inviter);
    await createInvite(ws, db, key, address(), s);
    const [row] = await listInvites(ws, db);
    expect(await cancelInvite(ws, db, row?.id ?? "")).toBe(true);
    expect((await inviteSeats(ws, db, NOW)).used).toBe(0);
    expect((await findInvite(db, s.tokenHash, NOW))?.live).toBe(false);

    await invite(ws, inviter, address());
    expect((await inviteSeats(ws, db, new Date(NOW.getTime() + 8 * 24 * HOUR))).used).toBe(0);
  });

  it("workspace A cannot resend, cancel or list B's invites", async () => {
    const a = await owner("starter");
    const b = await owner("starter");
    await invite(b.ws, b.inviter, address());
    const [theirs] = await listInvites(b.ws, db);
    const id = theirs?.id ?? "";
    expect(await listInvites(a.ws, db)).toEqual([]);
    expect(await cancelInvite(a.ws, db, id)).toBe(false);
    const later = send(a.inviter, new Date(NOW.getTime() + 2 * HOUR));
    expect(await resendInvite(a.ws, db, key, id, later)).toEqual({ ok: false, error: "not_found" });
    expect(await listInvites(b.ws, db)).toHaveLength(1);
  });
});

describe("acceptInvite", () => {
  async function invited(plan: "starter" | "pro" = "starter") {
    const { inviter, ws } = await owner(plan);
    const sam = await newUser();
    const s = send(inviter);
    const made = await createInvite(ws, db, key, sam.email, s);
    if (!made.ok) throw new Error(made.error);
    return { inviter, ws, sam, tokenHash: s.tokenHash };
  }

  it("joins the invited person once, as a member", async () => {
    const { ws, sam, tokenHash } = await invited();
    expect(await findInvite(db, tokenHash, NOW)).toMatchObject({
      workspaceName: "My workspace",
      email: sam.email,
      live: true,
    });
    expect(await acceptInvite(db, tokenHash, sam, NOW)).toEqual({ ok: true, workspaceId: ws });
    const rows = await db
      .select({ role: member.role })
      .from(member)
      .where(and(eq(member.organizationId, ws), eq(member.userId, sam.id)));
    expect(rows).toEqual([{ role: "member" }]);
    expect(await acceptInvite(db, tokenHash, sam, NOW)).toEqual({ ok: false, error: "gone" });
    // The member keeps the seat the invite held.
    expect((await inviteSeats(ws, db, NOW)).used).toBe(1);
  });

  it("only for the invited address, only until it expires", async () => {
    const { tokenHash, sam } = await invited();
    const other = await newUser();
    expect(await acceptInvite(db, tokenHash, other, NOW)).toEqual({
      ok: false,
      error: "wrong_email",
    });
    const late = new Date(NOW.getTime() + 7 * 24 * HOUR + 1);
    expect(await acceptInvite(db, tokenHash, sam, late)).toEqual({ ok: false, error: "gone" });
    expect(await acceptInvite(db, "no-such-hash", sam, NOW)).toEqual({ ok: false, error: "gone" });
  });

  it("with the extra seat removed, a waiting invite past the seats can't join until it's back", async () => {
    const { inviter, ws } = await owner("starter");
    const extraSeats = (n: number) =>
      db.update(subscription).set({ extraSeats: n }).where(eq(subscription.userId, inviter.id));
    await extraSeats(1);
    const people = [];
    for (let i = 0; i < 4; i++) {
      const person = await newUser();
      const s = send(inviter);
      const made = await createInvite(ws, db, key, person.email, s);
      if (!made.ok) throw new Error(made.error);
      people.push({ person, tokenHash: s.tokenHash });
    }
    const [last] = people.slice(-1);
    if (!last) throw new Error("no invites");
    await extraSeats(0);
    expect(await acceptInvite(db, last.tokenHash, last.person, NOW)).toEqual({
      ok: false,
      error: "no_room",
    });
    await extraSeats(1);
    expect((await acceptInvite(db, last.tokenHash, last.person, NOW)).ok).toBe(true);
  });

  it("after a downgrade past the seats, joining waits for room", async () => {
    const { inviter, tokenHash, sam } = await invited();
    await db.delete(subscription).where(eq(subscription.userId, inviter.id));
    expect(await acceptInvite(db, tokenHash, sam, NOW)).toEqual({ ok: false, error: "no_room" });
  });
});
