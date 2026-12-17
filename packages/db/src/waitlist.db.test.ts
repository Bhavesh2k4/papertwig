import { currentPeriod, type FormDefinition, importSealKey, unseal } from "@papertwig/core";
import { isDisposableEmail } from "@papertwig/core/disposable-email";
import { templateForm } from "@papertwig/core/form-templates";
import {
  hashVerifyToken,
  newVerifyToken,
  VERIFY_LINK_TTL_MS,
  VERIFY_RESEND_AFTER_MS,
  WAITLIST_ERRORS,
} from "@papertwig/core/waitlist";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createForm, publishForm } from "./form.ts";
import type { Db } from "./outbox.ts";
import { createProject } from "./project.ts";
import {
  findSubmitTarget,
  type NewSubmission,
  storeSubmission,
  submissionExists,
} from "./public-submission.ts";
import { takeEmail, verifyEntry, type WaitlistJoin } from "./public-waitlist.ts";
import { findEntryLink } from "./public-waitlist-status.ts";
import { user } from "./schema/auth.ts";
import { outbox } from "./schema/outbox.ts";
import { submission } from "./schema/submission.ts";
import { waitlistEntry } from "./schema/waitlist.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { getUsage } from "./usage.ts";
import { ensureWorkspace } from "./workspace.ts";

// Phase 4 slice 2: one entry per email on a waitlist, a second join that looks like the
// first and stores nothing, one-time links that work only on their own project's host,
// and the monthly email allowance.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(7))));
const NOW = new Date();
const PERIOD = currentPeriod(NOW);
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

/** A published waitlist from the template, in a new project. */
async function liveWaitlist(ws: WorkspaceId) {
  const slug = `wl-${uuidv7().slice(-12)}`;
  const p = await createProject(ws, db, "pro", { name: "Site", slug });
  if (!p.ok) throw new Error(p.error);
  const { kind, draft } = templateForm("waitlist");
  const f = await createForm(ws, db, { projectId: p.project.id, name: "Launch", kind, draft });
  if (!f.ok) throw new Error(f.error);
  const r = await publishForm(ws, db, key, "free", { id: f.id, revision: 0 });
  if (!r.ok) throw new Error(r.error);
  const target = await findSubmitTarget(db, slug, "launch", r.versionId);
  if (!target) throw new Error("no target");
  return { ws, id: f.id, projectSlug: slug, versionId: r.versionId, target };
}
type Live = Awaited<ReturnType<typeof liveWaitlist>>;

/** A join as the submit handler makes it; `token` is what the email's link carries. */
async function join(f: Live, email: string, over: Partial<NewSubmission> = {}) {
  const token = newVerifyToken();
  const normalised = email.trim().toLowerCase();
  const waitlist: WaitlistJoin = {
    email: normalised,
    tokenHash: await hashVerifyToken(token),
    payload: { email: normalised, url: `https://x.test/verify?token=${token}`, formName: "Launch" },
    key,
    ref: null,
  };
  const input: NewSubmission = {
    formId: f.id,
    versionId: f.versionId,
    idempotencyKey: uuidv7(),
    answers: { q1: email },
    hidden: {},
    spam: false,
    uploads: [],
    responsesLimit: 1000,
    submissionFileBytes: 1000,
    waitlist,
    now: NOW,
    ...over,
  };
  return { token, input, out: await storeSubmission(db, f.ws, input) };
}

const entries = (formId: string) =>
  db.select().from(waitlistEntry).where(eq(waitlistEntry.formId, formId));
const responses = (formId: string) =>
  db.select().from(submission).where(eq(submission.formId, formId));
const verifyJobs = (ws: string) =>
  db
    .select()
    .from(outbox)
    .where(and(eq(outbox.workspaceId, ws), eq(outbox.topic, "waitlist.verify_email")));
const hash = hashVerifyToken;
const confirmEntry = (projectSlug: string, tokenHash: string, at: Date) =>
  verifyEntry(db, projectSlug, tokenHash, at, isDisposableEmail);
const later = (ms: number) => new Date(NOW.getTime() + ms);

beforeAll(async () => {
  ({ url, drop } = await createTestDatabase());
  db = await connect();
  wsA = await workspace();
  wsB = await workspace();
});

afterAll(async () => {
  await Promise.all(clients.map((c) => c.end()));
  await drop();
});

describe("joining", () => {
  it("stores, counts and lists a new email, with one sealed confirmation job", async () => {
    const ws = await workspace();
    const f = await liveWaitlist(ws);
    const { out, token } = await join(f, " Ada@Example.test ");
    if (!out.ok || out.duplicate) throw new Error("not stored");
    expect(out).toMatchObject({ status: "accepted", jobId: expect.any(String) });
    const [row] = await responses(f.id);
    expect(row?.email).toBe("ada@example.test");
    const [entry] = await entries(f.id);
    expect(entry).toMatchObject({
      emailNormalised: "ada@example.test",
      submissionId: out.id,
      verifiedAt: null,
      verifyTokenHash: await hash(token),
    });
    expect(entry?.verifySentAt?.getTime()).toBe(NOW.getTime());
    const jobs = await verifyJobs(ws);
    expect(jobs.map((j) => j.id)).toEqual([out.jobId]);
    const data = await unseal(key, jobs[0]?.id ?? "", jobs[0]?.payload);
    expect(data).toEqual({
      email: "ada@example.test",
      url: `https://x.test/verify?token=${token}`,
      formName: "Launch",
    });
    expect(await getUsage(ws, db, "responses", PERIOD)).toBe(1);
  });

  it("a second join with the same email stores, counts and sends nothing new, and looks the same", async () => {
    const ws = await workspace();
    const f = await liveWaitlist(ws);
    const first = await join(f, "bo@example.test");
    const again = await join(f, "BO@example.test");
    if (!first.out.ok || first.out.duplicate) throw new Error("not stored");
    expect(again.out).toEqual({
      ok: true,
      duplicate: false,
      id: first.out.id,
      status: "accepted",
      jobId: null,
      webhookJobId: null,
      emailJobIds: [],
      again: true,
    });
    expect(await responses(f.id)).toHaveLength(1);
    expect(await entries(f.id)).toHaveLength(1);
    expect(await verifyJobs(ws)).toHaveLength(1);
    expect(await getUsage(ws, db, "responses", PERIOD)).toBe(1);
    // Its key is kept, so a retry of the second request is a plain duplicate.
    expect(await submissionExists(db, ws, f.id, again.input.idempotencyKey)).toBe(true);
    expect(await storeSubmission(db, ws, again.input)).toEqual({ ok: true, duplicate: true });
  });

  it("sends a new link to an unconfirmed email after the cooldown; the old link stops working", async () => {
    const ws = await workspace();
    const f = await liveWaitlist(ws);
    const first = await join(f, "cy@example.test");
    const soon = await join(f, "cy@example.test", { now: later(VERIFY_RESEND_AFTER_MS - 1000) });
    expect(soon.out).toMatchObject({ again: true, jobId: null });
    const due = await join(f, "cy@example.test", { now: later(VERIFY_RESEND_AFTER_MS) });
    expect(due.out).toMatchObject({ again: true, jobId: expect.any(String) });
    expect(await verifyJobs(ws)).toHaveLength(2);
    const at = later(VERIFY_RESEND_AFTER_MS + 1000);
    expect(await confirmEntry(f.projectSlug, await hash(first.token), at)).toBeNull();
    expect(await confirmEntry(f.projectSlug, await hash(due.token), at)).toEqual({
      formName: "Launch",
    });
  });

  it("sends nothing to a confirmed email that joins again", async () => {
    const ws = await workspace();
    const f = await liveWaitlist(ws);
    const first = await join(f, "di@example.test");
    await confirmEntry(f.projectSlug, await hash(first.token), NOW);
    const again = await join(f, "di@example.test", { now: later(VERIFY_RESEND_AFTER_MS * 3) });
    expect(again.out).toMatchObject({ again: true, jobId: null });
    expect(await verifyJobs(ws)).toHaveLength(1);
  });

  it("two joins with one email at once make one entry and one response; both succeed", async () => {
    const ws = await workspace();
    const f = await liveWaitlist(ws);
    const conns = await Promise.all(Array.from({ length: 5 }, () => connect()));
    const runs = await Promise.all(
      conns.map(async (c) => {
        const token = newVerifyToken();
        const waitlist: WaitlistJoin = {
          email: "ed@example.test",
          tokenHash: await hash(token),
          payload: {
            email: "ed@example.test",
            url: `https://x.test/verify?token=${token}`,
            formName: "L",
          },
          key,
          ref: null,
        };
        return storeSubmission(c, ws, {
          formId: f.id,
          versionId: f.versionId,
          idempotencyKey: uuidv7(),
          answers: { q1: "ed@example.test" },
          hidden: {},
          spam: false,
          uploads: [],
          responsesLimit: 1000,
          submissionFileBytes: 1000,
          waitlist,
          now: NOW,
        });
      }),
    );
    expect(runs.every((r) => r.ok && !r.duplicate)).toBe(true);
    expect(await entries(f.id)).toHaveLength(1);
    expect(await responses(f.id)).toHaveLength(1);
    expect(await verifyJobs(ws)).toHaveLength(1);
    expect(await getUsage(ws, db, "responses", PERIOD)).toBe(1);
  });

  it("lists no spam and nothing past the monthly cap", async () => {
    const ws = await workspace();
    const f = await liveWaitlist(ws);
    const spam = await join(f, "fi@example.test", { spam: true, waitlist: undefined });
    expect(spam.out).toMatchObject({ status: "spam", jobId: null });
    const over = await join(f, "gu@example.test", { responsesLimit: 0 });
    expect(over.out).toMatchObject({ status: "over_quota", jobId: null });
    expect(await entries(f.id)).toEqual([]);
    expect(await verifyJobs(ws)).toEqual([]);
    expect((await responses(f.id)).map((r) => r.email).sort()).toEqual(["gu@example.test", null]);
  });
});

describe("confirming", () => {
  it("works once, on its own project's host, within its time", async () => {
    const f = await liveWaitlist(wsA);
    const { token } = await join(f, "ha@example.test");
    const h = await hash(token);
    const link = (project: string, at = NOW) => findEntryLink(db, project, h, at);
    expect(await link(f.projectSlug)).toEqual({ state: "confirm", formName: "Launch" });
    expect(await link("another-project")).toBeNull();
    expect(await link(f.projectSlug, later(VERIFY_LINK_TTL_MS + 1))).toBeNull();
    expect(await confirmEntry("another-project", h, NOW)).toBeNull();
    expect(await confirmEntry(f.projectSlug, h, later(VERIFY_LINK_TTL_MS + 1))).toBeNull();
    expect(await confirmEntry(f.projectSlug, h, NOW)).toEqual({ formName: "Launch" });
    expect(await confirmEntry(f.projectSlug, h, NOW)).toBeNull();
    // The token stays (slice 5): the link now shows the status, not the button.
    expect(await link(f.projectSlug)).toMatchObject({ state: "status" });
    const [entry] = await entries(f.id);
    expect(entry).toMatchObject({ verifiedAt: NOW, verifyTokenHash: h, verifySentAt: null });
  });

  it("does not find an unknown token", async () => {
    const f = await liveWaitlist(wsA);
    expect(await confirmEntry(f.projectSlug, await hash(newVerifyToken()), NOW)).toBeNull();
  });
});

describe("workspace A cannot reach B", () => {
  it("keeps the same email apart in two workspaces, and A's link fails on B's host", async () => {
    const a = await liveWaitlist(wsA);
    const b = await liveWaitlist(wsB);
    const inA = await join(a, "io@example.test");
    const inB = await join(b, "io@example.test");
    expect(inA.out).toMatchObject({ status: "accepted" });
    expect(inB.out).toMatchObject({ status: "accepted" });
    expect(inB.out).not.toHaveProperty("again");
    expect(await confirmEntry(b.projectSlug, await hash(inA.token), NOW)).toBeNull();
    expect((await entries(a.id))[0]?.verifiedAt).toBeNull();
    expect(await confirmEntry(a.projectSlug, await hash(inA.token), NOW)).not.toBeNull();
    expect((await entries(b.id))[0]?.verifiedAt).toBeNull();
  });

  it("refuses an entry that points at another workspace's form or response", async () => {
    const a = await liveWaitlist(wsA);
    const { out } = await join(a, "ju@example.test");
    if (!out.ok || out.duplicate) throw new Error("not stored");
    const [row] = await responses(a.id);
    const insert = (workspaceId: string) =>
      db.insert(waitlistEntry).values({
        id: uuidv7(),
        workspaceId,
        formId: a.id,
        submissionId: out.id,
        submissionCreatedAt: row?.createdAt ?? NOW,
        emailNormalised: "other@example.test",
        emailCanonical: "other@example.test",
        refCode: "0000000000",
        joinSeq: 99,
      });
    await expect(insert(wsB)).rejects.toThrow();
  });
});

describe("cascades and checks", () => {
  it("goes with its response", async () => {
    const f = await liveWaitlist(wsA);
    const { out } = await join(f, "ka@example.test");
    if (!out.ok || out.duplicate) throw new Error("not stored");
    await db.delete(submission).where(eq(submission.id, out.id));
    expect(await entries(f.id)).toEqual([]);
  });

  it("refuses an email not normalised and a token hash of the wrong shape", async () => {
    const f = await liveWaitlist(wsA);
    const { out } = await join(f, "lu@example.test");
    if (!out.ok || out.duplicate) throw new Error("not stored");
    const set = (values: Record<string, unknown>) =>
      db.update(waitlistEntry).set(values).where(eq(waitlistEntry.submissionId, out.id));
    await expect(set({ emailNormalised: "Lu@example.test" })).rejects.toThrow();
    await expect(set({ verifyTokenHash: "abc" })).rejects.toThrow();
  });
});

describe("email allowance", () => {
  it("takes emails up to the limit, never past it, even at once", async () => {
    const ws = await workspace();
    const conns = await Promise.all(Array.from({ length: 6 }, () => connect()));
    const taken = await Promise.all(
      conns.map((c) => c.transaction((tx) => takeEmail(tx, ws, PERIOD, 4))),
    );
    expect(taken.filter(Boolean)).toHaveLength(4);
    expect(await getUsage(ws, db, "emails", PERIOD)).toBe(4);
    expect(await db.transaction((tx) => takeEmail(tx, ws, PERIOD, 0))).toBe(false);
  });

  it("gives the email back when the job's transaction rolls back", async () => {
    const ws = await workspace();
    await db
      .transaction(async (tx) => {
        expect(await takeEmail(tx, ws, PERIOD, 10)).toBe(true);
        throw new Error("send failed");
      })
      .catch(() => {});
    expect(await getUsage(ws, db, "emails", PERIOD)).toBe(0);
  });
});

describe("publishing a waitlist", () => {
  it("needs an email question every visitor answers", async () => {
    const p = await createProject(wsA, db, "pro", { name: "S", slug: `wp-${uuidv7().slice(-12)}` });
    if (!p.ok) throw new Error(p.error);
    const draft: FormDefinition = {
      layout: "steps",
      questions: [{ id: "q1", type: "short_text", label: "Name", required: true }],
    };
    const f = await createForm(wsA, db, {
      projectId: p.project.id,
      name: "Nope",
      kind: "waitlist",
      draft,
    });
    if (!f.ok) throw new Error(f.error);
    const r = await publishForm(wsA, db, key, "free", { id: f.id, revision: 0 });
    expect(r).toEqual({
      ok: false,
      error: "invalid",
      problems: [{ path: [], message: WAITLIST_ERRORS.noEmail }],
    });
  });
});
