import { importSealKey } from "@papertwig/core";
import { isDisposableEmail } from "@papertwig/core/disposable-email";
import { templateForm } from "@papertwig/core/form-templates";
import { hashVerifyToken, newVerifyToken } from "@papertwig/core/waitlist";
import { REF_CODE_PATTERN } from "@papertwig/core/waitlist-referral";
import { and, eq, isNotNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createForm, publishForm } from "./form.ts";
import type { Db } from "./outbox.ts";
import { createProject } from "./project.ts";
import { findSubmitTarget, storeSubmission } from "./public-submission.ts";
import { verifyEntry } from "./public-waitlist.ts";
import { user } from "./schema/auth.ts";
import { submission } from "./schema/submission.ts";
import { waitlistEntry } from "./schema/waitlist.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { ensureWorkspace } from "./workspace.ts";

// Phase 4 slice 3: ref codes, attribution on the same form only, and the rules for when a
// referral counts (confirmed invitee; not self, plus-address or Gmail dots; not disposable;
// one inbox once per waitlist). Fixtures as in waitlist.db.test.ts, kept apart so each
// file stays readable.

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
  const slug = `wr-${uuidv7().slice(-12)}`;
  const p = await createProject(ws, db, "pro", { name: "Site", slug });
  if (!p.ok) throw new Error(p.error);
  const { kind, draft } = templateForm("waitlist");
  const f = await createForm(ws, db, { projectId: p.project.id, name: "Launch", kind, draft });
  if (!f.ok) throw new Error(f.error);
  const r = await publishForm(ws, db, key, "free", { id: f.id, revision: 0 });
  if (!r.ok) throw new Error(r.error);
  const target = await findSubmitTarget(db, slug, "launch", r.versionId);
  if (!target) throw new Error("no target");
  return { ws, id: f.id, projectSlug: slug, versionId: r.versionId };
}
type Live = Awaited<ReturnType<typeof liveWaitlist>>;

/** A join through `?ref=<ref>`, as the submit handler makes it; `token` confirms it. */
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

const confirm = async (f: Live, token: string, on: Db = db) =>
  verifyEntry(on, f.projectSlug, await hashVerifyToken(token), NOW, isDisposableEmail);

async function entry(f: Live, email: string) {
  const [row] = await db
    .select()
    .from(waitlistEntry)
    .where(and(eq(waitlistEntry.formId, f.id), eq(waitlistEntry.emailNormalised, email)));
  if (!row) throw new Error(`no entry for ${email}`);
  return row;
}

/** Invitees who count for this referrer. */
const counted = async (referrerId: string) =>
  db
    .select({ email: waitlistEntry.emailNormalised })
    .from(waitlistEntry)
    .where(
      and(eq(waitlistEntry.referredBy, referrerId), isNotNull(waitlistEntry.referralCountedAt)),
    );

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

describe("ref codes", () => {
  it("gives each entry its own code and its inbox; a repeat join keeps both", async () => {
    const f = await liveWaitlist(wsA);
    await join(f, "a.da+launch@gmail.com");
    await join(f, "bo@example.test");
    const ada = await entry(f, "a.da+launch@gmail.com");
    const bo = await entry(f, "bo@example.test");
    expect(ada.refCode).toMatch(REF_CODE_PATTERN);
    expect(bo.refCode).toMatch(REF_CODE_PATTERN);
    expect(ada.refCode).not.toBe(bo.refCode);
    expect(ada.emailCanonical).toBe("ada@gmail.com");
    expect(bo.emailCanonical).toBe("bo@example.test");
    await join(f, "a.da+launch@gmail.com");
    expect((await entry(f, "a.da+launch@gmail.com")).refCode).toBe(ada.refCode);
  });
});

describe("attribution", () => {
  it("names the referrer whose code the link carried, on the same form only", async () => {
    const f = await liveWaitlist(wsA);
    const g = await liveWaitlist(wsA);
    const b = await liveWaitlist(wsB);
    await join(f, "ada@example.test");
    const ada = await entry(f, "ada@example.test");
    await join(f, "bo@example.test", ada.refCode);
    await join(f, "cy@example.test", "zzzzzzzzzz"); // no such code
    await join(f, "di@example.test"); // no code
    await join(g, "ed@example.test", ada.refCode); // another form, same workspace
    await join(b, "fi@example.test", ada.refCode); // workspace B
    expect((await entry(f, "bo@example.test")).referredBy).toBe(ada.id);
    expect((await entry(f, "cy@example.test")).referredBy).toBeNull();
    expect((await entry(f, "di@example.test")).referredBy).toBeNull();
    expect((await entry(g, "ed@example.test")).referredBy).toBeNull();
    expect((await entry(b, "fi@example.test")).referredBy).toBeNull();
  });

  it("keeps the first join's referrer, or none, when the email joins again", async () => {
    const f = await liveWaitlist(wsA);
    await join(f, "ada@example.test");
    await join(f, "cy@example.test");
    const ada = await entry(f, "ada@example.test");
    const cy = await entry(f, "cy@example.test");
    await join(f, "bo@example.test", ada.refCode);
    await join(f, "bo@example.test", cy.refCode);
    await join(f, "di@example.test");
    await join(f, "di@example.test", ada.refCode);
    expect((await entry(f, "bo@example.test")).referredBy).toBe(ada.id);
    expect((await entry(f, "di@example.test")).referredBy).toBeNull();
  });
});

describe("counting", () => {
  it("counts an invitee only once confirmed, and once, even for an unconfirmed referrer", async () => {
    const f = await liveWaitlist(wsA);
    await join(f, "ada@example.test");
    const ada = await entry(f, "ada@example.test");
    const bo = await join(f, "bo@example.test", ada.refCode);
    expect(await counted(ada.id)).toEqual([]);
    expect(await confirm(f, bo.token)).toEqual({ formName: "Launch" });
    expect(await counted(ada.id)).toEqual([{ email: "bo@example.test" }]);
    expect(await confirm(f, bo.token)).toBeNull();
    expect(await counted(ada.id)).toHaveLength(1);
    expect((await entry(f, "ada@example.test")).verifiedAt).toBeNull();
  });

  it("does not count the referrer's own inbox: plus-address or Gmail dots", async () => {
    const f = await liveWaitlist(wsA);
    await join(f, "ada@gmail.com");
    const ada = await entry(f, "ada@gmail.com");
    const plus = await join(f, "ada+2@gmail.com", ada.refCode);
    const dots = await join(f, "a.d.a@googlemail.com", ada.refCode);
    expect(await confirm(f, plus.token)).not.toBeNull();
    expect(await confirm(f, dots.token)).not.toBeNull();
    expect(await counted(ada.id)).toEqual([]);
    expect((await entry(f, "ada+2@gmail.com")).verifiedAt).toEqual(NOW);
  });

  it("does not count a disposable or alias domain", async () => {
    const f = await liveWaitlist(wsA);
    await join(f, "ada@example.test");
    const ada = await entry(f, "ada@example.test");
    const temp = await join(f, "bo@mailinator.com", ada.refCode);
    const relay = await join(f, "cy@duck.com", ada.refCode);
    await confirm(f, temp.token);
    await confirm(f, relay.token);
    expect(await counted(ada.id)).toEqual([]);
  });

  it("counts one inbox once per waitlist, whoever referred each variant", async () => {
    const f = await liveWaitlist(wsA);
    await join(f, "ada@example.test");
    await join(f, "cy@example.test");
    const ada = await entry(f, "ada@example.test");
    const cy = await entry(f, "cy@example.test");
    const one = await join(f, "bo+1@example.test", ada.refCode);
    const two = await join(f, "bo+2@example.test", ada.refCode);
    const three = await join(f, "bo+3@example.test", cy.refCode);
    for (const j of [one, two, three]) expect(await confirm(f, j.token)).not.toBeNull();
    expect(await counted(ada.id)).toEqual([{ email: "bo+1@example.test" }]);
    expect(await counted(cy.id)).toEqual([]);
    expect((await entry(f, "bo+3@example.test")).verifiedAt).toEqual(NOW);
  });

  it("counts one inbox once when two variants confirm at once; both are confirmed", async () => {
    const f = await liveWaitlist(wsA);
    await join(f, "ada@example.test");
    const ada = await entry(f, "ada@example.test");
    const variants = [];
    for (let i = 0; i < 4; i++) variants.push(await join(f, `bo+${i}@example.test`, ada.refCode));
    const conns = await Promise.all(variants.map(() => connect()));
    const done = await Promise.all(variants.map((v, i) => confirm(f, v.token, conns[i])));
    expect(done.every((d) => d !== null)).toBe(true);
    expect(await counted(ada.id)).toHaveLength(1);
  });

  it("counts the same person separately on another waitlist", async () => {
    const f = await liveWaitlist(wsA);
    const g = await liveWaitlist(wsA);
    for (const w of [f, g]) {
      await join(w, "ada@example.test");
      const ada = await entry(w, "ada@example.test");
      await confirm(w, (await join(w, "bo@example.test", ada.refCode)).token);
      expect(await counted(ada.id)).toHaveLength(1);
    }
  });
});

describe("deletions", () => {
  it("a referrer's removal clears referred_by; the invitee stays and confirms", async () => {
    const f = await liveWaitlist(wsA);
    const ada = await join(f, "ada@example.test");
    const bo = await join(f, "bo@example.test", (await entry(f, "ada@example.test")).refCode);
    await db.delete(submission).where(eq(submission.id, ada.submissionId));
    expect((await entry(f, "bo@example.test")).referredBy).toBeNull();
    expect(await confirm(f, bo.token)).not.toBeNull();
    expect((await entry(f, "bo@example.test")).referralCountedAt).toBeNull();
  });

  it("an invitee's removal takes their referral with them", async () => {
    const f = await liveWaitlist(wsA);
    await join(f, "ada@example.test");
    const ada = await entry(f, "ada@example.test");
    const bo = await join(f, "bo@example.test", ada.refCode);
    await confirm(f, bo.token);
    await db.delete(submission).where(eq(submission.id, bo.submissionId));
    expect(await counted(ada.id)).toEqual([]);
  });
});

describe("checks", () => {
  it("refuses a bad code, its own referrer, a referrer on another form, and counting unconfirmed", async () => {
    const f = await liveWaitlist(wsA);
    const g = await liveWaitlist(wsA);
    await join(f, "ada@example.test");
    await join(g, "ed@example.test");
    const ada = await entry(f, "ada@example.test");
    const ed = await entry(g, "ed@example.test");
    const set = (values: Partial<typeof waitlistEntry.$inferInsert>) =>
      db.update(waitlistEntry).set(values).where(eq(waitlistEntry.id, ada.id));
    await expect(set({ refCode: "ABCDEFGHJK" })).rejects.toThrow();
    await expect(set({ refCode: "abcdefghik" })).rejects.toThrow();
    await expect(set({ refCode: ed.refCode })).rejects.toThrow();
    await expect(set({ referredBy: ada.id })).rejects.toThrow();
    await expect(set({ referredBy: ed.id })).rejects.toThrow();
    await expect(set({ referralCountedAt: NOW })).rejects.toThrow();
  });
});
