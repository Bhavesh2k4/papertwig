import { importSealKey } from "@papertwig/core";
import { isDisposableEmail } from "@papertwig/core/disposable-email";
import { templateForm } from "@papertwig/core/form-templates";
import { hashVerifyToken, newVerifyToken } from "@papertwig/core/waitlist";
import { type ExportEntry, FRIENDS_SHOWN } from "@papertwig/core/waitlist-owner";
import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createForm, publishForm } from "./form.ts";
import type { Db } from "./outbox.ts";
import { createProject } from "./project.ts";
import { storeSubmission } from "./public-submission.ts";
import { verifyEntry } from "./public-waitlist.ts";
import { findEntryLink } from "./public-waitlist-status.ts";
import { user } from "./schema/auth.ts";
import { submission } from "./schema/submission.ts";
import { waitlist, waitlistEntry } from "./schema/waitlist.ts";
import { markSubmissionsSpam } from "./submission.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import {
  findWaitlistExport,
  readWaitlistExportBatch,
  readWaitlistPage,
  removeWaitlistEntry,
} from "./waitlist-owner.ts";
import { recalculatePositions } from "./waitlist-position.ts";
import { ensureWorkspace } from "./workspace.ts";

// Phase 4 slice 6: the owner's list (waitlist order, paged), counts, the
// export and removing an entry. A plain form and another workspace's
// waitlist read as not found. Fixtures as in waitlist-status.db.test.ts.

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

async function liveForm(ws: WorkspaceId, template: "waitlist" | "blank" = "waitlist") {
  const slug = `wo-${uuidv7().slice(-12)}`;
  const p = await createProject(ws, db, "pro", { name: "Site", slug });
  if (!p.ok) throw new Error(p.error);
  const { kind, draft } = templateForm("waitlist");
  const f = await createForm(ws, db, {
    projectId: p.project.id,
    name: "Launch",
    kind: template === "waitlist" ? kind : "form",
    draft,
  });
  if (!f.ok) throw new Error(f.error);
  const r = await publishForm(ws, db, key, "free", { id: f.id, revision: 0 });
  if (!r.ok) throw new Error(r.error);
  return { ws, id: f.id, projectSlug: slug, versionId: r.versionId };
}
type Live = Awaited<ReturnType<typeof liveForm>>;

async function join(f: Live, email: string, ref: string | null = null, name = "") {
  const token = newVerifyToken();
  const out = await storeSubmission(db, f.ws, {
    formId: f.id,
    versionId: f.versionId,
    idempotencyKey: uuidv7(),
    answers: name ? { q1: email, q2: name } : { q1: email },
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
  const [row] = await db
    .select({ id: waitlistEntry.id, code: waitlistEntry.refCode })
    .from(waitlistEntry)
    .where(and(eq(waitlistEntry.formId, f.id), eq(waitlistEntry.emailNormalised, email)));
  if (!row) throw new Error(`no entry for ${email}`);
  return { token, submissionId: out.id, ...row };
}

const confirm = async (f: Live, token: string) =>
  verifyEntry(db, f.projectSlug, await hashVerifyToken(token), NOW, isDisposableEmail);

async function member(f: Live, email: string, ref: string | null = null, name = "") {
  const j = await join(f, email, ref, name);
  if (!(await confirm(f, j.token))) throw new Error("not confirmed");
  return j;
}

const recalc = (f: Live) => db.transaction((tx) => recalculatePositions(tx, f.ws, f.id));
const page = (ws: WorkspaceId, formId: string, after?: number, limit = 50) =>
  readWaitlistPage(ws, db, { formId, after, limit });

async function version(f: Live): Promise<number> {
  const [row] = await db
    .select({ v: waitlist.positionsVersion })
    .from(waitlist)
    .where(eq(waitlist.formId, f.id));
  return row?.v ?? -1;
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

describe("the list", () => {
  it("is in waitlist order, paged by join number, with counts", async () => {
    const f = await liveForm(wsA);
    const ada = await member(f, "ada@example.test");
    await join(f, "bo@example.test"); // waiting
    await member(f, "cy@example.test", ada.code); // moves ada up
    await join(f, "di@example.test", ada.code); // ada's, still to confirm
    await member(f, "ed@example.test"); // confirmed, placed below
    await recalc(f);

    const first = await page(wsA, f.id, undefined, 3);
    expect(first).toMatchObject({
      joined: 5,
      confirmed: 3,
      order: "friends",
      form: { live: true },
    });
    expect(first?.rows.map((r) => [r.email, r.position, r.counted, r.pending])).toEqual([
      ["ada@example.test", 1, 1, 1],
      ["cy@example.test", 2, 0, 0],
      ["ed@example.test", 3, 0, 0],
    ]);
    expect(first?.next).toBe(first?.rows[2]?.joinSeq);
    const second = await page(wsA, f.id, first?.next ?? undefined, 3);
    expect(second?.rows.map((r) => [r.email, r.position, r.verifiedAt])).toEqual([
      ["bo@example.test", null, null],
      ["di@example.test", null, null],
    ]);
    expect(second?.next).toBeNull();
  });

  it("finds people by part of their email, in the same order and a page at a time", async () => {
    const f = await liveForm(wsA);
    await member(f, "ann@example.test");
    const bo = await member(f, "bo_1@example.test");
    await member(f, "annie@example.test", bo.code);
    await join(f, "joann@example.test");
    await recalc(f);
    const find = async (q: string, after?: number, limit = 50, ws = wsA) => {
      const p = await readWaitlistPage(ws, db, { formId: f.id, after, q, limit });
      return p && { emails: p.rows.map((r) => r.email), next: p.next, joined: p.joined };
    };
    const first = await find("ANN", undefined, 2);
    // Places are the whole list's (bo is first), and the counts still say how many joined.
    expect(first).toMatchObject({
      emails: ["ann@example.test", "annie@example.test"],
      joined: 4,
    });
    expect(await find("ANN", first?.next ?? undefined, 2)).toMatchObject({
      emails: ["joann@example.test"],
      next: null,
    });
    // The tab's pages: past the first `skip`, with how many match in all.
    const second = await readWaitlistPage(wsA, db, { formId: f.id, skip: 2, q: "ann", limit: 2 });
    expect(second).toMatchObject({ matched: 3, joined: 4, next: null });
    expect(second?.rows.map((r) => r.email)).toEqual(["joann@example.test"]);
    expect((await page(wsA, f.id))?.matched).toBe(4);
    expect((await find("o_1"))?.emails).toEqual(["bo_1@example.test"]);
    expect((await find("n_"))?.emails).toEqual([]); // not a wildcard
    expect((await find("%"))?.emails).toEqual([]);
    expect(await find("ann", undefined, 50, wsB)).toBeNull();
  });

  it("puts confirmed but not yet placed entries with the waiting, in joining order", async () => {
    const f = await liveForm(wsA);
    await member(f, "ada@example.test");
    await join(f, "bo@example.test");
    await member(f, "cy@example.test"); // no recalc: no places yet
    const p = await page(wsA, f.id);
    expect(p?.rows.map((r) => r.email)).toEqual([
      "ada@example.test",
      "bo@example.test",
      "cy@example.test",
    ]);
  });

  it("gives an empty page after an entry that is gone, and one for an empty waitlist", async () => {
    const f = await liveForm(wsA);
    expect(await page(wsA, f.id)).toMatchObject({ joined: 0, confirmed: 0, rows: [] });
    expect(await page(wsA, f.id, 99)).toMatchObject({ rows: [], next: null });
  });

  it("is not found for a plain form or another workspace's waitlist", async () => {
    const plain = await liveForm(wsA, "blank");
    const theirs = await liveForm(wsB);
    await member(theirs, "bea@example.test");
    expect(await page(wsA, plain.id)).toBeNull();
    expect(await page(wsA, theirs.id)).toBeNull();
    expect(await findWaitlistExport(wsA, db, theirs.id)).toBeNull();
    expect(await findWaitlistExport(wsA, db, plain.id)).toBeNull();
    expect((await readWaitlistExportBatch(wsA, db, theirs.id, 0, 10)).entries).toEqual([]);
  });
});

/** Every entry of the export, batch by batch, as the route reads them. */
async function exportAll(ws: WorkspaceId, formId: string, size = 500) {
  const entries: ExportEntry[] = [];
  let after: number | null = 0;
  let batches = 0;
  while (after !== null) {
    const b = await readWaitlistExportBatch(ws, db, formId, after, size);
    entries.push(...b.entries);
    after = b.next;
    batches++;
  }
  return { entries, batches };
}

describe("the export", () => {
  it("has every entry in order, with answers, referrer and counts", async () => {
    const f = await liveForm(wsA);
    const ada = await member(f, "ada@example.test", null, "Ada");
    await member(f, "bo@example.test", ada.code, "=Bo");
    await join(f, "cy@example.test", ada.code);
    await recalc(f);
    const found = await findWaitlistExport(wsA, db, f.id);
    expect(found).toMatchObject({ id: f.id, slug: "launch", live: true });
    expect(found?.definition.questions.map((q) => q.id)).toEqual(["q1", "q2"]);
    const out = await exportAll(wsA, f.id, 2);
    expect(out.batches).toBe(2);
    expect(
      out.entries.map((e) => [
        e.email,
        e.position,
        e.referredBy,
        e.counted,
        e.pending,
        e.answers.q2 ?? null,
        e.refCode.length,
        e.verifiedAt !== null,
      ]),
    ).toEqual([
      ["ada@example.test", 1, null, 1, 1, "Ada", 10, true],
      ["bo@example.test", 2, "ada@example.test", 0, 0, "=Bo", 10, true],
      ["cy@example.test", null, "ada@example.test", 0, 0, null, 10, false],
    ]);
  });
});

describe("removing an entry", () => {
  it("deletes it and its response, re-ranks, and frees the email", async () => {
    const f = await liveForm(wsA);
    const ada = await member(f, "ada@example.test");
    const bo = await member(f, "bo@example.test", ada.code);
    const cy = await member(f, "cy@example.test", bo.code);
    await recalc(f);
    const before = await version(f);

    expect(await removeWaitlistEntry(wsA, db, f.id, bo.id)).toBe(1);
    expect(await version(f)).toBeGreaterThan(before);
    const left = await db
      .select({ id: submission.id })
      .from(submission)
      .where(eq(submission.id, bo.submissionId));
    expect(left).toEqual([]);
    expect(await findEntryLink(db, f.projectSlug, await hashVerifyToken(bo.token), NOW)).toBeNull();

    await recalc(f);
    const p = await page(wsA, f.id);
    // ada lost bo's referral; cy stays, with no referrer
    expect(p?.rows.map((r) => [r.email, r.position, r.counted])).toEqual([
      ["ada@example.test", 1, 0],
      ["cy@example.test", 2, 0],
    ]);
    const [cyRow] = await db
      .select({ by: waitlistEntry.referredBy })
      .from(waitlistEntry)
      .where(eq(waitlistEntry.id, cy.id));
    expect(cyRow?.by).toBeNull();

    // The same email can join again, as a new entry at the back.
    const again = await join(f, "bo@example.test");
    expect(again.id).not.toBe(bo.id);
  });

  it("is 0 the second time, and for another form's or workspace's entry", async () => {
    const f = await liveForm(wsA);
    const other = await liveForm(wsA);
    const theirs = await liveForm(wsB);
    const ada = await member(f, "ada@example.test");
    const bea = await member(theirs, "bea@example.test");
    expect(await removeWaitlistEntry(wsA, db, other.id, ada.id)).toBe(0);
    expect(await removeWaitlistEntry(wsA, db, theirs.id, bea.id)).toBe(0);
    expect(await removeWaitlistEntry(wsA, db, f.id, bea.id)).toBe(0);
    expect((await page(wsB, theirs.id))?.joined).toBe(1);
    expect(await removeWaitlistEntry(wsA, db, f.id, ada.id)).toBe(1);
    expect(await removeWaitlistEntry(wsA, db, f.id, ada.id)).toBe(0);
  });

  it("takes the people they invited too when asked, but nobody who joined since", async () => {
    const f = await liveForm(wsA);
    const ada = await member(f, "ada@example.test");
    const ravi = await member(f, "ravi@example.test", ada.code);
    const meera = await member(f, "meera@example.test", ravi.code);
    await join(f, "ravi+2@example.test", ravi.code); // his own inbox: refused, still his
    await member(f, "sam@example.test", meera.code); // invited by Meera, not by Ravi
    await recalc(f);
    const shown = (await page(wsA, f.id))?.rows.find((r) => r.id === ravi.id);
    expect(shown).toMatchObject({
      referredBy: "ada@example.test",
      invited: 2,
      counted: 1,
      friends: [
        { email: "meera@example.test", place: 3, state: "counted" },
        { email: "ravi+2@example.test", place: null, state: "to_confirm" },
      ],
    });
    await member(f, "late@example.test", ravi.code); // joined after the page was opened

    expect(await removeWaitlistEntry(wsB, db, f.id, ravi.id, shown?.lastSeq)).toBe(0);
    expect(await removeWaitlistEntry(wsA, db, f.id, ravi.id, shown?.lastSeq)).toBe(3);
    await recalc(f);
    const p = await page(wsA, f.id);
    expect(p?.rows.map((r) => [r.email, r.position, r.referredBy])).toEqual([
      ["ada@example.test", 1, null],
      ["sam@example.test", 2, null],
      ["late@example.test", 3, null],
    ]);
  });

  it("shows only the first few of many friends", async () => {
    const f = await liveForm(wsA);
    const ada = await member(f, "ada@example.test");
    for (let i = 0; i < FRIENDS_SHOWN + 2; i++) await join(f, `f${i}@example.test`, ada.code);
    const row = (await page(wsA, f.id))?.rows.find((r) => r.id === ada.id);
    expect(row?.invited).toBe(FRIENDS_SHOWN + 2);
    expect(row?.friends).toHaveLength(FRIENDS_SHOWN);
    expect(row?.friends[0]).toEqual({ email: "f0@example.test", place: null, state: "to_confirm" });
  });

  it("says which friends never count: a second address of the same inbox", async () => {
    const f = await liveForm(wsA);
    const di = await member(f, "di@example.test");
    await member(f, "di+again@example.test", di.code);
    await recalc(f);
    const row = (await page(wsA, f.id))?.rows.find((r) => r.id === di.id);
    expect(row).toMatchObject({ counted: 0, pending: 0, invited: 1 });
    expect(row?.friends).toEqual([{ email: "di+again@example.test", place: 2, state: "refused" }]);
  });

  it("works when the response was moved to Spam", async () => {
    const f = await liveForm(wsA);
    const ada = await member(f, "ada@example.test");
    expect(await markSubmissionsSpam(wsA, db, f.id, [ada.submissionId])).toBe(1);
    expect((await page(wsA, f.id))?.joined).toBe(1);
    expect(await removeWaitlistEntry(wsA, db, f.id, ada.id)).toBe(1);
    expect((await page(wsA, f.id))?.joined).toBe(0);
  });
});

describe("10,000 entries", () => {
  it("list and export in good time", async () => {
    const ws = await workspace();
    const f = await liveForm(ws);
    // Bulk fixtures as in waitlist-position.db.test.ts: 9 in 10 confirmed, ~2,000 counted
    // referrals over 500 referrers.
    await db.execute(sql`
      insert into submission (id, workspace_id, created_at, form_id, version_id, answers, hidden,
        email, status, counted, alerted_at)
      select gen_random_uuid(), ${ws}, now(), ${f.id}, ${f.versionId},
        jsonb_build_object('q1', 'p' || g || '@example.test', 'q2', 'Person ' || g), '{}',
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
    await recalc(f);

    let started = performance.now();
    const first = await page(ws, f.id);
    const middle = await page(ws, f.id, 6000);
    const listMs = performance.now() - started;
    started = performance.now();
    const out = await exportAll(ws, f.id);
    const exportMs = performance.now() - started;
    console.info(
      `10,000 entries: two list pages in ${Math.round(listMs)} ms, export in ${Math.round(exportMs)} ms`,
    );
    expect(first).toMatchObject({ joined: 10000, confirmed: 9000 });
    expect(first?.rows).toHaveLength(50);
    expect(middle?.rows).toHaveLength(50);
    expect(out.entries).toHaveLength(10000);
    expect(new Set(out.entries.map((e) => e.refCode)).size).toBe(10000);
    expect(out.entries.reduce((n, e) => n + e.counted, 0)).toBe(
      out.entries.filter((e) => e.referredBy !== null && e.verifiedAt !== null).length,
    );
    expect(listMs).toBeLessThan(2000);
    expect(exportMs).toBeLessThan(5000);
  }, 60_000);
});
