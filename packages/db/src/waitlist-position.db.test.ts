import { importSealKey } from "@papertwig/core";
import { isDisposableEmail } from "@papertwig/core/disposable-email";
import { templateForm } from "@papertwig/core/form-templates";
import { hashVerifyToken, newVerifyToken } from "@papertwig/core/waitlist";
import {
  orderOf,
  type RankedEntry,
  rankEntries,
  type WaitlistOrder,
} from "@papertwig/core/waitlist-position";
import { and, asc, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createForm, deleteForm, publishForm } from "./form.ts";
import { type Db, type OutboxHandlers, processOutboxMessage } from "./outbox.ts";
import { createProject } from "./project.ts";
import { storeSubmission } from "./public-submission.ts";
import { verifyEntry } from "./public-waitlist.ts";
import { user } from "./schema/auth.ts";
import { outbox } from "./schema/outbox.ts";
import { waitlist, waitlistEntry } from "./schema/waitlist.ts";
import { deleteSubmissions } from "./submission.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { setWaitlistOrder } from "./waitlist-order.ts";
import { queueDuePositions, recalculatePositions } from "./waitlist-position.ts";
import { ensureWorkspace } from "./workspace.ts";

// Phase 4 slice 4: join_seq from the waitlist's counter, the ranking (positions written
// out by hand, and core rankEntries over whole waitlists), the debounced job, deletions,
// ties, orders, workspaces kept apart, and 10,000 entries. Fixtures as in
// waitlist-referral.db.test.ts.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(7))));
const NOW = new Date();
let drop: () => Promise<void>;
let url: string;
const clients: Client[] = [];
let db: Db;
let wsA: WorkspaceId;
let wsB: WorkspaceId;

async function connect(): Promise<Db> {
  const client = new Client({ connectionString: url });
  await client.connect();
  clients.push(client);
  return drizzle(client);
}

async function workspace(): Promise<WorkspaceId> {
  const id = uuidv7();
  await db
    .insert(user)
    .values({ id, name: "Test", email: `${id}@example.test`, emailVerified: true });
  return (await ensureWorkspace(db, id)).id;
}

async function liveWaitlist(ws: WorkspaceId) {
  const slug = `wp-${uuidv7().slice(-12)}`;
  const p = await createProject(ws, db, "pro", { name: "Site", slug });
  if (!p.ok) throw new Error(p.error);
  const { kind, draft } = templateForm("waitlist");
  const f = await createForm(ws, db, { projectId: p.project.id, name: "Launch", kind, draft });
  if (!f.ok) throw new Error(f.error);
  const r = await publishForm(ws, db, key, "free", { id: f.id, revision: 0 });
  if (!r.ok) throw new Error(r.error);
  return { ws, id: f.id, projectSlug: slug, versionId: r.versionId };
}
type Live = Awaited<ReturnType<typeof liveWaitlist>>;

/** A join through `?ref=<ref>`; `token` confirms it. */
async function join(f: Live, email: string, ref: string | null = null, on: Db = db) {
  const token = newVerifyToken();
  const out = await storeSubmission(on, f.ws, {
    formId: f.id,
    versionId: f.versionId,
    idempotencyKey: uuidv7(),
    answers: { q1: email },
    hidden: {},
    variables: {},
    spam: false,
    uploads: [],
    responsesLimit: 100_000,
    submissionFileBytes: 1000,
    waitlist: {
      email,
      tokenHash: await hashVerifyToken(token),
      payload: { email, url: `https://x.test/verify?token=${token}`, formName: "Launch" },
      key,
      ref,
    },
    now: NOW,
  });
  if (!out.ok || out.duplicate) throw new Error("not stored");
  return { token, submissionId: out.id };
}

const confirm = async (f: Live, token: string) =>
  verifyEntry(db, f.projectSlug, await hashVerifyToken(token), NOW, isDisposableEmail);

/** Joins and confirms; returns the entry's ref code and response. */
async function member(f: Live, email: string, ref: string | null = null) {
  const j = await join(f, email, ref);
  if (!(await confirm(f, j.token))) throw new Error("not confirmed");
  return { ...j, ref: (await entry(f, email)).refCode };
}

async function entry(f: Live, email: string) {
  const [row] = await db
    .select()
    .from(waitlistEntry)
    .where(and(eq(waitlistEntry.formId, f.id), eq(waitlistEntry.emailNormalised, email)));
  if (!row) throw new Error(`no entry for ${email}`);
  return row;
}

const entries = (formId: string) =>
  db
    .select()
    .from(waitlistEntry)
    .where(eq(waitlistEntry.formId, formId))
    .orderBy(asc(waitlistEntry.joinSeq));

async function state(formId: string) {
  const [row] = await db.select().from(waitlist).where(eq(waitlist.formId, formId));
  return row;
}

const recalc = (ws: string, formId: string) =>
  db.transaction((tx) => recalculatePositions(tx, ws, formId));

/** Each email's position, in order; unconfirmed entries are null. */
async function positions(formId: string) {
  const rows = await entries(formId);
  return Object.fromEntries(rows.map((r) => [r.emailNormalised.split("@")[0], r.position]));
}

/** What core rankEntries says the stored positions should be. */
async function expected(formId: string): Promise<Map<string, number>> {
  const rows = await entries(formId);
  const order = orderOf((await state(formId))?.referralBoost ?? null);
  const ranked: RankedEntry[] = rows.map((r) => ({
    id: r.id,
    joinSeq: r.joinSeq,
    confirmed: r.verifiedAt !== null,
    referredBy: r.referredBy,
    counted: r.referralCountedAt !== null,
  }));
  return rankEntries(ranked, order);
}

async function stored(formId: string): Promise<Map<string, number>> {
  const rows = await entries(formId);
  return new Map(rows.flatMap((r) => (r.position === null ? [] : [[r.id, r.position] as const])));
}

beforeAll(async () => {
  ({ url, drop } = await createTestDatabase());
  db = await connect();
  wsA = await workspace();
  wsB = await workspace();
});

afterAll(async () => {
  for (const c of clients) await c.end();
  await drop();
});

describe("join_seq", () => {
  it("counts up per waitlist from 1; a repeat join takes none", async () => {
    const f = await liveWaitlist(wsA);
    const g = await liveWaitlist(wsA);
    await join(f, "a@example.test");
    await join(f, "b@example.test");
    await join(g, "c@example.test");
    await join(f, "a@example.test"); // a repeat: no new entry
    await join(f, "d@example.test");
    expect((await entries(f.id)).map((e) => e.joinSeq)).toEqual([1, 2, 3]);
    expect((await entries(g.id)).map((e) => e.joinSeq)).toEqual([1]);
    expect(await state(f.id)).toMatchObject({ workspaceId: wsA, nextSeq: 3, referralBoost: 5 });
  });

  it("gives five joins at once five different numbers", async () => {
    const f = await liveWaitlist(wsA);
    const conns = await Promise.all([1, 2, 3, 4, 5].map(() => connect()));
    await Promise.all(conns.map((c, i) => join(f, `p${i}@example.test`, null, c)));
    expect((await entries(f.id)).map((e) => e.joinSeq)).toEqual([1, 2, 3, 4, 5]);
    expect((await state(f.id))?.nextSeq).toBe(5);
  });

  it("is not used up by a join that is rolled back (one email three times at once)", async () => {
    const f = await liveWaitlist(wsA);
    const conns = await Promise.all([1, 2, 3].map(() => connect()));
    await Promise.all(conns.map((c) => join(f, "same@example.test", null, c)));
    await join(f, "next@example.test");
    expect((await entries(f.id)).map((e) => e.joinSeq)).toEqual([1, 2]);
  });
});

describe("positions", () => {
  it("rank confirmed entries in joining order; unconfirmed ones have none", async () => {
    const f = await liveWaitlist(wsA);
    await member(f, "a@example.test");
    await join(f, "b@example.test");
    await member(f, "c@example.test");
    expect(await recalc(wsA, f.id)).toBe(2);
    expect(await positions(f.id)).toEqual({ a: 1, b: null, c: 2 });
    expect(await recalc(wsA, f.id)).toBe(0); // nothing changed, nothing written
  });

  it("an unconfirmed invitee does not move their referrer; confirming does", async () => {
    const f = await liveWaitlist(wsA);
    for (const n of ["a", "b", "c", "d", "e", "f"]) await member(f, `${n}@example.test`);
    const r = await member(f, "r@example.test");
    const invitee = await join(f, "i@example.test", r.ref);
    await recalc(wsA, f.id);
    expect((await entry(f, "r@example.test")).position).toBe(7);
    await confirm(f, invitee.token);
    await recalc(wsA, f.id);
    expect(await positions(f.id)).toEqual({ r: 1, a: 2, b: 3, c: 4, d: 5, e: 6, f: 7, i: 8 });
    expect(await stored(f.id)).toEqual(await expected(f.id));
  });

  it("follow the waitlist's order, whichever way it is switched", async () => {
    const f = await liveWaitlist(wsA);
    for (const n of ["a", "b", "c"]) await member(f, `${n}@example.test`);
    const r = await member(f, "r@example.test");
    await member(f, "i@example.test", r.ref);
    const placeWith = async (order: WaitlistOrder) => {
      const before = (await state(f.id))?.positionsVersion ?? 0;
      expect(await setWaitlistOrder(wsA, db, f.id, order)).toBe(true);
      const after = (await state(f.id))?.positionsVersion ?? 0;
      await recalc(wsA, f.id);
      return [(await entry(f, "r@example.test")).position, after - before];
    };
    expect(await placeWith("joined")).toEqual([4, 1]); // marked as changed, for the job
    expect(await placeWith("friends")).toEqual([1, 1]);
    expect(await placeWith("friends")).toEqual([1, 0]); // the same again: nothing to do
  });

  it("keep an order chosen before anyone joined", async () => {
    const f = await liveWaitlist(wsA);
    expect(await setWaitlistOrder(wsA, db, f.id, "joined")).toBe(true);
    await member(f, "a@example.test");
    const r = await member(f, "r@example.test");
    await member(f, "i@example.test", r.ref);
    await recalc(wsA, f.id);
    expect(await positions(f.id)).toEqual({ a: 1, r: 2, i: 3 });
  });

  it("cannot be switched from another workspace", async () => {
    const f = await liveWaitlist(wsA);
    await member(f, "a@example.test");
    const before = await state(f.id);
    expect(await setWaitlistOrder(wsB, db, f.id, "joined")).toBe(false);
    expect(await state(f.id)).toEqual(before);
  });

  it("do not count refused referrals (own inbox)", async () => {
    const f = await liveWaitlist(wsA);
    for (const n of ["a", "b", "c", "d", "e"]) await member(f, `${n}@example.test`);
    const r = await member(f, "ri@example.test");
    await member(f, "ri+2@example.test", r.ref);
    await recalc(wsA, f.id);
    expect((await entry(f, "ri@example.test")).position).toBe(6);
  });

  it("match core rankEntries on a mixed waitlist", async () => {
    const f = await liveWaitlist(wsA);
    const refs: string[] = [];
    for (let i = 0; i < 30; i++) {
      const ref = i % 3 === 0 ? (refs[i % 7] ?? null) : null;
      const email = `m${i}@example.test`;
      if (i % 4 === 1) await join(f, email, ref);
      else refs.push((await member(f, email, ref)).ref);
    }
    await recalc(wsA, f.id);
    const want = await expected(f.id);
    expect(want.size).toBeGreaterThan(15);
    expect(await stored(f.id)).toEqual(want);
  });
});

describe("changes and the debounced job", () => {
  let lastWaiting = false;
  async function due(ws: string) {
    lastWaiting = (await queueDuePositions(db, key, 1000)).waiting;
    const rows = await db
      .select({ id: outbox.id })
      .from(outbox)
      .where(and(eq(outbox.workspaceId, ws), eq(outbox.topic, "waitlist.positions")));
    return rows.length;
  }
  const minuteAgo = (formId: string) =>
    db
      .update(waitlist)
      .set({ positionsQueuedAt: sql`now() - interval '61 seconds'` })
      .where(eq(waitlist.formId, formId));

  it("a join changes nothing; a confirm queues one job, again only a minute later", async () => {
    const ws = await workspace();
    const f = await liveWaitlist(ws);
    const a = await join(f, "a@example.test");
    expect((await state(f.id))?.positionsVersion).toBe(0);
    expect(await due(ws)).toBe(0);
    await confirm(f, a.token);
    expect(await due(ws)).toBe(1);
    expect(await due(ws)).toBe(1); // nothing new
    await member(f, "b@example.test");
    expect(await due(ws)).toBe(1); // changed, but queued less than a minute ago
    expect(lastWaiting).toBe(true); // so the caller looks again a minute later
    await minuteAgo(f.id);
    expect(await due(ws)).toBe(2);
    await minuteAgo(f.id);
    expect(await due(ws)).toBe(2); // a minute on, but nothing changed
  });

  it("the queued job writes the positions, under the row's workspace", async () => {
    const ws = await workspace();
    const f = await liveWaitlist(ws);
    await member(f, "a@example.test");
    await member(f, "b@example.test");
    await queueDuePositions(db, key, 1000);
    const [row] = await db
      .select()
      .from(outbox)
      .where(and(eq(outbox.workspaceId, ws), eq(outbox.topic, "waitlist.positions")));
    if (!row) throw new Error("no job");
    const seen: string[] = [];
    const none = async () => {};
    const handlers: OutboxHandlers = {
      "auth.magic_link": none,
      "form.snapshot": none,
      "snapshot.delete": none,
      "files.delete": none,
      "workspace.response_digest": none,
      "waitlist.verify_email": none,
      "form.email_code": none,
      "webhook.fanout": none,
      "domain.check": none,
      "domain.remove": none,
      "usage.views_notice": none,
      "usage.responses_notice": none,
      "usage.views_alert": none,
      "response.notify": none,
      "response.thank_you": none,
      "workspace.invite": none,
      "board.snapshot": none,
      "board.delete": none,
      "board.verify_email": none,
      "changelog.notify": none,
      "board.digest": none,
      "webhook.feedback": none,
      "wall.snapshot": none,
      "wall.delete": none,
      "testimonial.posts_gone": none,
      "testimonial.payments_refused": none,
      "testimonial.invite": none,
      "waitlist.positions": async (job, tx) => {
        const { formId } = job.data as { formId: string };
        seen.push(`${job.workspaceId}/${formId}`);
        if (job.workspaceId) await recalculatePositions(tx, job.workspaceId, formId);
      },
    };
    expect(await processOutboxMessage(db, key, { id: row.id }, handlers)).toBe("done");
    expect(seen).toEqual([`${ws}/${f.id}`]);
    expect(await positions(f.id)).toEqual({ a: 1, b: 2 });
  });

  it("deleting a confirmed invitee's response takes their referrer's place away", async () => {
    const f = await liveWaitlist(wsA);
    for (const n of ["a", "b", "c", "d", "e", "f"]) await member(f, `${n}@example.test`);
    const r = await member(f, "r@example.test");
    const i = await member(f, "i@example.test", r.ref);
    await recalc(wsA, f.id);
    expect((await entry(f, "r@example.test")).position).toBe(1);
    const before = (await state(f.id))?.positionsVersion ?? 0;
    expect(await deleteSubmissions(wsA, db, f.id, [i.submissionId])).toBe(1);
    expect((await state(f.id))?.positionsVersion).toBe(before + 1); // the trigger
    await recalc(wsA, f.id);
    expect(await positions(f.id)).toEqual({ a: 1, b: 2, c: 3, d: 4, e: 5, f: 6, r: 7 });
  });

  it("deleting a referrer moves everyone behind up; their invitees keep their places", async () => {
    const f = await liveWaitlist(wsA);
    const r = await member(f, "r@example.test");
    await member(f, "a@example.test");
    await member(f, "i@example.test", r.ref);
    await recalc(wsA, f.id);
    expect(await positions(f.id)).toEqual({ r: 1, a: 2, i: 3 });
    await deleteSubmissions(wsA, db, f.id, [r.submissionId]);
    await recalc(wsA, f.id);
    expect(await positions(f.id)).toEqual({ a: 1, i: 2 });
    expect((await entry(f, "i@example.test")).referredBy).toBeNull();
  });

  it("deleting an unconfirmed entry marks nothing; confirmed ones mark it", async () => {
    const f = await liveWaitlist(wsA);
    const u = await join(f, "u@example.test");
    const a = await member(f, "a@example.test");
    const b = await member(f, "b@example.test");
    const v = (await state(f.id))?.positionsVersion ?? 0;
    await deleteSubmissions(wsA, db, f.id, [u.submissionId]);
    expect((await state(f.id))?.positionsVersion).toBe(v);
    // The cascade deletes once per response, so the version may go up more than once.
    await deleteSubmissions(wsA, db, f.id, [a.submissionId, b.submissionId]);
    expect((await state(f.id))?.positionsVersion).toBeGreaterThan(v);
  });

  it("a deleted form takes its waitlist row with it", async () => {
    const f = await liveWaitlist(wsA);
    await member(f, "a@example.test");
    expect(await deleteForm(wsA, db, key, f.id)).toMatchObject({ ok: true });
    expect(await state(f.id)).toBeUndefined();
    expect(await recalc(wsA, f.id)).toBe(0);
  });
});

describe("workspaces", () => {
  it("B cannot recalculate or reach A's waitlist", async () => {
    const f = await liveWaitlist(wsA);
    await member(f, "a@example.test");
    await member(f, "b@example.test");
    expect(await recalc(wsB, f.id)).toBe(0);
    expect(await positions(f.id)).toEqual({ a: null, b: null });
    await recalc(wsA, f.id);
    expect(await positions(f.id)).toEqual({ a: 1, b: 2 });
    // A waitlist row for A's form under B, new or moved, is refused by the form key.
    const g = await liveWaitlist(wsA);
    await expect(db.insert(waitlist).values({ formId: g.id, workspaceId: wsB })).rejects.toThrow();
    await expect(
      db.update(waitlist).set({ workspaceId: wsB }).where(eq(waitlist.formId, f.id)),
    ).rejects.toThrow();
  });

  it("refuses a position for an unconfirmed entry and a join_seq below 1", async () => {
    const f = await liveWaitlist(wsA);
    await join(f, "u@example.test");
    const set = (v: Partial<typeof waitlistEntry.$inferInsert>) =>
      db.update(waitlistEntry).set(v).where(eq(waitlistEntry.formId, f.id));
    await expect(set({ position: 1 })).rejects.toThrow();
    await expect(set({ joinSeq: 0 })).rejects.toThrow();
  });
});

describe("10,000 entries", () => {
  it("are ranked well within a job's time, and a rerun writes nothing", async () => {
    const ws = await workspace();
    const f = await liveWaitlist(ws);
    // Bulk fixtures: responses, then entries (9 in 10 confirmed), then ~2,000 counted
    // referrals spread over 500 referrers.
    await db.execute(sql`
      insert into submission (id, workspace_id, created_at, form_id, version_id, answers, hidden,
        email, status, counted, alerted_at)
      select gen_random_uuid(), ${ws}, now(), ${f.id}, ${f.versionId}, '{}', '{}',
        'p' || g || '@example.test', 'accepted', true, now()
      from generate_series(1, 10000) g`);
    await db.execute(sql`
      insert into ${waitlist} (form_id, workspace_id, next_seq) values (${f.id}, ${ws}, 10000)`);
    await db.execute(sql`
      insert into ${waitlistEntry} (id, workspace_id, form_id, submission_id,
        submission_created_at, email_normalised, email_canonical, ref_code, join_seq, verified_at)
      select gen_random_uuid(), s.workspace_id, s.form_id, s.id, s.created_at, s.email, s.email,
        lpad(to_hex(g), 10, '0'), g, case when g % 10 <> 0 then now() end
      from (select *, row_number() over (order by email) as g from submission
        where form_id = ${f.id}) s`);
    await db.execute(sql`
      update ${waitlistEntry} as e
      set referred_by = r.id, referral_counted_at = case when e.verified_at is not null then now() end
      from ${waitlistEntry} as r
      where e.form_id = ${f.id} and r.form_id = ${f.id}
        and e.join_seq > 7500 and r.join_seq = 1 + (e.join_seq * 7) % 500`);

    const started = performance.now();
    const written = await recalc(ws, f.id);
    const ms = performance.now() - started;
    console.info(`10,000 entries: ${written} positions written in ${Math.round(ms)} ms`);
    expect(written).toBe(9000);
    expect(ms).toBeLessThan(5000);
    expect(await stored(f.id)).toEqual(await expected(f.id));

    const again = performance.now();
    expect(await recalc(ws, f.id)).toBe(0);
    console.info(`rerun: ${Math.round(performance.now() - again)} ms`);

    // One more counted referral moves only the entries between the old and new place.
    await db.execute(sql`
      update ${waitlistEntry} set referred_by = (select id from ${waitlistEntry}
        where form_id = ${f.id} and join_seq = 9001), referral_counted_at = now()
      where form_id = ${f.id} and join_seq = 7001`);
    const moved = await recalc(ws, f.id);
    expect(moved).toBeGreaterThan(0);
    expect(moved).toBeLessThan(9000);
    expect(await stored(f.id)).toEqual(await expected(f.id));
  }, 60_000);
});
