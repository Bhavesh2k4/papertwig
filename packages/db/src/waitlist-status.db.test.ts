import { importSealKey } from "@papertwig/core";
import { isDisposableEmail } from "@papertwig/core/disposable-email";
import { templateForm } from "@papertwig/core/form-templates";
import { hashVerifyToken, newVerifyToken, VERIFY_LINK_TTL_MS } from "@papertwig/core/waitlist";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createForm, deleteForm, publishForm } from "./form.ts";
import type { Db } from "./outbox.ts";
import { createProject } from "./project.ts";
import { storeSubmission } from "./public-submission.ts";
import { verifyEntry } from "./public-waitlist.ts";
import { findEntryLink } from "./public-waitlist-status.ts";
import { user } from "./schema/auth.ts";
import { form } from "./schema/form.ts";
import { waitlist, waitlistEntry } from "./schema/waitlist.ts";
import { deleteSubmissions } from "./submission.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { recalculatePositions } from "./waitlist-position.ts";
import { ensureWorkspace } from "./workspace.ts";

// Phase 4 slice 5: the emailed link shows the confirm button, then (once confirmed, with
// no expiry) the person's status: position, own code, boost and referral counts. Only on
// its own project's host. Fixtures as in waitlist-position.db.test.ts.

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

describe("the link", () => {
  it("shows the button until confirmed, then the status, with no expiry", async () => {
    const f = await liveWaitlist(wsA);
    const { token } = await join(f, "ada@example.test");
    expect(await link(f.projectSlug, token)).toEqual({ state: "confirm", formName: "Launch" });
    await confirm(f, token);
    const code = await codeOf(f, "ada@example.test");
    expect(await link(f.projectSlug, token)).toEqual({
      state: "status",
      formName: "Launch",
      formSlug: "launch",
      published: true,
      position: null,
      refCode: code,
      order: "friends",
      counted: 0,
      pending: 0,
    });
    // Long after the confirm window, a confirmed link still shows the status.
    expect(await link(f.projectSlug, token, later(10 * VERIFY_LINK_TTL_MS))).toMatchObject({
      state: "status",
    });
  });

  it("shows the position once the job has placed the entry", async () => {
    const f = await liveWaitlist(wsA);
    const ada = await member(f, "ada@example.test");
    const bo = await member(f, "bo@example.test");
    await recalc(f);
    expect(await link(f.projectSlug, ada.token)).toMatchObject({ position: 1 });
    expect(await link(f.projectSlug, bo.token)).toMatchObject({ position: 2 });
  });

  it("is dead once expired unconfirmed, or replaced by a new link", async () => {
    const f = await liveWaitlist(wsA);
    const { token } = await join(f, "cy@example.test");
    expect(await link(f.projectSlug, token, later(VERIFY_LINK_TTL_MS + 1))).toBeNull();
    // A new link (a later join after the cooldown) replaces the hash; the old one is dead.
    await db
      .update(waitlistEntry)
      .set({ verifyTokenHash: await hashVerifyToken(newVerifyToken()) })
      .where(eq(waitlistEntry.formId, f.id));
    expect(await link(f.projectSlug, token)).toBeNull();
  });

  it("does not find an unknown token", async () => {
    const f = await liveWaitlist(wsA);
    expect(await link(f.projectSlug, newVerifyToken())).toBeNull();
  });

  it("says when the form is unpublished, so there is nothing to share", async () => {
    const f = await liveWaitlist(wsA);
    const ada = await member(f, "ada@example.test");
    await db
      .update(form)
      .set({ status: "draft", publishedVersionId: null })
      .where(and(eq(form.workspaceId, f.ws), eq(form.id, f.id)));
    expect(await link(f.projectSlug, ada.token)).toMatchObject({
      state: "status",
      published: false,
    });
  });
});

describe("referral counts", () => {
  it("count confirmed friends and those still to confirm, and the waitlist's order", async () => {
    const f = await liveWaitlist(wsA);
    const ada = await member(f, "ada@example.test");
    await member(f, "bo@example.test", ada.code);
    await member(f, "cy@example.test", ada.code);
    await join(f, "di@example.test", ada.code);
    await join(f, "ed@example.test"); // joined without the code
    await db.update(waitlist).set({ referralBoost: 0 }).where(eq(waitlist.formId, f.id));
    expect(await link(f.projectSlug, ada.token)).toMatchObject({
      order: "joined",
      counted: 2,
      pending: 1,
    });
  });

  it("leave out refused referrals, which are neither counted nor waiting", async () => {
    const f = await liveWaitlist(wsA);
    const ada = await member(f, "ada@example.test");
    await member(f, "ada+2@example.test", ada.code); // own inbox: refused
    await member(f, "fy@mailinator.com", ada.code); // disposable: refused
    expect(await link(f.projectSlug, ada.token)).toMatchObject({ counted: 0, pending: 0 });
  });

  it("drop a friend whose entry is deleted", async () => {
    const f = await liveWaitlist(wsA);
    const ada = await member(f, "ada@example.test");
    const bo = await member(f, "bo@example.test", ada.code);
    expect(await link(f.projectSlug, ada.token)).toMatchObject({ counted: 1 });
    await deleteSubmissions(f.ws, db, f.id, [bo.submissionId]);
    expect(await link(f.projectSlug, ada.token)).toMatchObject({ counted: 0, pending: 0 });
  });

  it("are per form: the same people on another waitlist do not count here", async () => {
    const f = await liveWaitlist(wsA);
    const g = await liveWaitlist(wsA, "Other");
    const ada = await member(f, "ada@example.test");
    const adaG = await member(g, "ada@example.test");
    await member(g, "bo@example.test", adaG.code);
    // A's code on another form is ignored there (slice 3), so it counts nowhere.
    await member(g, "cy@example.test", ada.code);
    expect(await link(f.projectSlug, ada.token)).toMatchObject({ counted: 0, pending: 0 });
    expect(await link(g.projectSlug, adaG.token)).toMatchObject({ counted: 1 });
  });
});

describe("workspace A cannot reach B", () => {
  it("A's link shows nothing on B's host, nor on another project of A", async () => {
    const a = await liveWaitlist(wsA);
    const b = await liveWaitlist(wsB);
    const otherA = await liveWaitlist(wsA);
    const ada = await member(a, "ada@example.test");
    const unconfirmed = await join(a, "bo@example.test");
    for (const host of [b.projectSlug, otherA.projectSlug]) {
      expect(await link(host, ada.token)).toBeNull();
      expect(await link(host, unconfirmed.token)).toBeNull();
    }
    expect(await link(a.projectSlug, ada.token)).toMatchObject({ state: "status" });
  });

  it("B's entries with A's code count nowhere for A", async () => {
    const a = await liveWaitlist(wsA);
    const b = await liveWaitlist(wsB);
    const ada = await member(a, "ada@example.test");
    await member(b, "bo@example.test", ada.code);
    expect(await link(a.projectSlug, ada.token)).toMatchObject({ counted: 0, pending: 0 });
  });
});

describe("deletions", () => {
  it("a deleted entry's link and a deleted form's links read as dead", async () => {
    const f = await liveWaitlist(wsA);
    const ada = await member(f, "ada@example.test");
    const bo = await member(f, "bo@example.test");
    await deleteSubmissions(f.ws, db, f.id, [ada.submissionId]);
    expect(await link(f.projectSlug, ada.token)).toBeNull();
    expect(await link(f.projectSlug, bo.token)).toMatchObject({ state: "status" });
    expect(await deleteForm(f.ws, db, key, f.id)).toMatchObject({ ok: true });
    expect(await link(f.projectSlug, bo.token)).toBeNull();
  });
});
