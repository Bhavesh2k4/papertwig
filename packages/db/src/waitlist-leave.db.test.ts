import { importSealKey } from "@papertwig/core";
import { isDisposableEmail } from "@papertwig/core/disposable-email";
import { templateForm } from "@papertwig/core/form-templates";
import { hashVerifyToken, newVerifyToken, VERIFY_LINK_TTL_MS } from "@papertwig/core/waitlist";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createForm, publishForm } from "./form.ts";
import type { Db } from "./outbox.ts";
import { createProject } from "./project.ts";
import { storeSubmission } from "./public-submission.ts";
import { verifyEntry } from "./public-waitlist.ts";
import { findEntryLink, leaveWaitlist } from "./public-waitlist-status.ts";
import { user } from "./schema/auth.ts";
import { submission } from "./schema/submission.ts";
import { waitlist, waitlistEntry } from "./schema/waitlist.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { recalculatePositions } from "./waitlist-position.ts";
import { ensureWorkspace } from "./workspace.ts";

// Phase 4 slice 7: the person behind a link leaves the waitlist. Their response and entry
// go; only a live or confirmed link on its own project's host works. Fixtures as in
// waitlist-status.db.test.ts.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(7))));
const NOW = new Date();
const later = (ms: number) => new Date(NOW.getTime() + ms);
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

async function liveWaitlist(ws: WorkspaceId, name = "Launch") {
  const slug = `ws-${uuidv7().slice(-12)}`;
  const p = await createProject(ws, db, "pro", { name: "Site", slug });
  if (!p.ok) throw new Error(p.error);
  const { kind, draft } = templateForm("waitlist");
  const f = await createForm(ws, db, { projectId: p.project.id, name, kind, draft });
  if (!f.ok) throw new Error(f.error);
  const r = await publishForm(ws, db, key, "free", { id: f.id, revision: 0 });
  if (!r.ok) throw new Error(r.error);
  return { ws, id: f.id, projectSlug: slug, versionId: r.versionId };
}
type Live = Awaited<ReturnType<typeof liveWaitlist>>;

/** A join through `?ref=<ref>`; `token` is the emailed link's. */
async function join(f: Live, email: string, ref: string | null = null) {
  const token = newVerifyToken();
  const out = await storeSubmission(db, f.ws, {
    formId: f.id,
    versionId: f.versionId,
    idempotencyKey: uuidv7(),
    answers: { q1: email },
    hidden: {},
    variables: {},
    spam: false,
    uploads: [],
    responsesLimit: 1000,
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

const link = async (projectSlug: string, token: string, at = NOW) =>
  findEntryLink(db, projectSlug, await hashVerifyToken(token), at);

async function codeOf(f: Live, email: string): Promise<string> {
  const [row] = await db
    .select({ code: waitlistEntry.refCode })
    .from(waitlistEntry)
    .where(and(eq(waitlistEntry.formId, f.id), eq(waitlistEntry.emailNormalised, email)));
  if (!row) throw new Error(`no entry for ${email}`);
  return row.code;
}

/** Joins and confirms; returns the link's token and the entry's own code. */
async function member(f: Live, email: string, ref: string | null = null) {
  const j = await join(f, email, ref);
  if (!(await confirm(f, j.token))) throw new Error("not confirmed");
  return { ...j, code: await codeOf(f, email) };
}

const recalc = (f: Live) => db.transaction((tx) => recalculatePositions(tx, f.ws, f.id));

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
const leave = async (projectSlug: string, token: string, at = NOW, on: Db = db) =>
  leaveWaitlist(on, projectSlug, await hashVerifyToken(token), at);

async function version(f: Live): Promise<number> {
  const [row] = await db
    .select({ v: waitlist.positionsVersion })
    .from(waitlist)
    .where(eq(waitlist.formId, f.id));
  return row?.v ?? -1;
}

async function entries(f: Live): Promise<string[]> {
  const rows = await db
    .select({ email: waitlistEntry.emailNormalised })
    .from(waitlistEntry)
    .where(eq(waitlistEntry.formId, f.id))
    .orderBy(waitlistEntry.joinSeq);
  return rows.map((r) => r.email);
}

async function responseExists(id: string): Promise<boolean> {
  const rows = await db.select({ id: submission.id }).from(submission).where(eq(submission.id, id));
  return rows.length > 0;
}

describe("leaving", () => {
  it("deletes a member's response and entry, re-ranks, kills the link and frees the email", async () => {
    const f = await liveWaitlist(wsA);
    const ada = await member(f, "ada@example.test");
    await member(f, "bo@example.test");
    await recalc(f);
    const before = await version(f);

    expect(await leave(f.projectSlug, ada.token)).toBe(true);
    expect(await responseExists(ada.submissionId)).toBe(false);
    expect(await entries(f)).toEqual(["bo@example.test"]);
    expect(await version(f)).toBeGreaterThan(before);
    expect(await link(f.projectSlug, ada.token)).toBeNull();

    // The same email can join again, at the back.
    await join(f, "ada@example.test");
    expect(await entries(f)).toEqual(["bo@example.test", "ada@example.test"]);
  });

  it("works for a live unconfirmed link, not an expired one", async () => {
    const f = await liveWaitlist(wsA);
    const cy = await join(f, "cy@example.test");
    const di = await join(f, "di@example.test");
    expect(await leave(f.projectSlug, cy.token, later(VERIFY_LINK_TTL_MS + 1))).toBe(false);
    expect(await leave(f.projectSlug, cy.token)).toBe(true);
    expect(await responseExists(cy.submissionId)).toBe(false);
    expect(await entries(f)).toEqual(["di@example.test"]);
    expect(await responseExists(di.submissionId)).toBe(true);
  });

  it("does nothing for another project's host, an unknown link or a second press", async () => {
    const f = await liveWaitlist(wsA);
    const theirs = await liveWaitlist(wsB);
    const ada = await member(f, "ada@example.test");
    const bea = await member(theirs, "bea@example.test");
    expect(await leave(theirs.projectSlug, ada.token)).toBe(false);
    expect(await leave(f.projectSlug, bea.token)).toBe(false);
    expect(await leave(f.projectSlug, newVerifyToken())).toBe(false);
    expect(await entries(f)).toEqual(["ada@example.test"]);
    expect(await entries(theirs)).toEqual(["bea@example.test"]);
    expect(await leave(f.projectSlug, ada.token)).toBe(true);
    expect(await leave(f.projectSlug, ada.token)).toBe(false);
  });

  it("keeps a leaving referrer's friends, and takes a leaving friend off the count", async () => {
    const f = await liveWaitlist(wsA);
    const ada = await member(f, "ada@example.test");
    const bo = await member(f, "bo@example.test", ada.code);
    const cy = await member(f, "cy@example.test", ada.code);
    expect(await link(f.projectSlug, ada.token)).toMatchObject({ counted: 2 });

    expect(await leave(f.projectSlug, bo.token)).toBe(true);
    expect(await link(f.projectSlug, ada.token)).toMatchObject({ counted: 1 });

    expect(await leave(f.projectSlug, ada.token)).toBe(true);
    const [cyRow] = await db
      .select({ by: waitlistEntry.referredBy })
      .from(waitlistEntry)
      .where(
        and(eq(waitlistEntry.formId, f.id), eq(waitlistEntry.emailNormalised, "cy@example.test")),
      );
    expect(cyRow?.by).toBeNull();
    expect(await link(f.projectSlug, cy.token)).toMatchObject({ state: "status" });
  });

  it("removes once when the same link is pressed twice at once", async () => {
    const f = await liveWaitlist(wsA);
    const ada = await member(f, "ada@example.test");
    const other = await connect();
    const results = await Promise.all([
      leave(f.projectSlug, ada.token),
      leave(f.projectSlug, ada.token, NOW, other),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await entries(f)).toEqual([]);
  });
});
