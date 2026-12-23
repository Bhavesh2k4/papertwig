import { currentPeriod, importSealKey, unseal } from "@papertwig/core";
import { isDisposableEmail } from "@papertwig/core/disposable-email";
import { templateForm } from "@papertwig/core/form-templates";
import type { PagesSite } from "@papertwig/core/pages-url";
import { PLANS } from "@papertwig/core/plans";
import { HELD_EMAIL_DAYS } from "@papertwig/core/release";
import { voteLink } from "@papertwig/core/vote";
import { hashVerifyToken, newVerifyToken, VERIFY_RESEND_AFTER_MS } from "@papertwig/core/waitlist";
import { linkToken, statusLink } from "@papertwig/core/waitlist-status";
import { and, asc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addAccountUsage } from "./account.ts";
import { openBoard, setIdeaStatus } from "./feedback.ts";
import { createForm, publishForm } from "./form.ts";
import { accountsWithHeldEmails, holdEntry, holdVoter, sendHeldEmail } from "./held-email.ts";
import type { Db } from "./outbox.ts";
import { createProject } from "./project.ts";
import { submitIdea } from "./public-board.ts";
import { commentByEmail } from "./public-comment.ts";
import { storeSubmission } from "./public-submission.ts";
import { confirmVoter, voteByEmail } from "./public-vote.ts";
import { verifyEntry } from "./public-waitlist.ts";
import { releaseResponses } from "./release.ts";
import { member, organization, user } from "./schema/auth.ts";
import { subscription } from "./schema/billing.ts";
import { comment, vote, voter } from "./schema/feedback.ts";
import { outbox } from "./schema/outbox.ts";
import { submission } from "./schema/submission.ts";
import { waitlistEntry } from "./schema/waitlist.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { readWaitlistPage } from "./waitlist-owner.ts";
import { ensureWorkspace } from "./workspace.ts";

// Phase 9 slice 5: a confirmation email the month had no room for goes out later, once,
// with a fresh link; and a waitlist signup that was hidden joins the list, and gets its
// first link the same way.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(7))));
const SITE: PagesSite = { protocol: "https:", hostSuffix: ".pages.test" };
const NOW = new Date();
const HOUR = 60 * 60 * 1000;
const ago = (ms: number) => new Date(NOW.getTime() - ms);
const daysAgo = (days: number) => ago(days * 24 * HOUR);
const FREE = PLANS.free.limits; // 250 emails a month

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

async function person(): Promise<{ userId: string; ws: WorkspaceId }> {
  const userId = uuidv7();
  await db
    .insert(user)
    .values({ id: userId, name: "Test", email: `${userId}@example.test`, emailVerified: true });
  return { userId, ws: (await ensureWorkspace(db, userId)).id };
}

async function secondWorkspace(userId: string): Promise<WorkspaceId> {
  const id = uuidv7();
  await db.insert(organization).values({ id, name: "Second", slug: id, createdAt: NOW });
  await db
    .insert(member)
    .values({ id: uuidv7(), organizationId: id, userId, role: "owner", createdAt: NOW });
  return id as WorkspaceId;
}

async function upgrade(userId: string) {
  await db.insert(subscription).values({
    userId,
    provider: "dodo",
    providerCustomerId: `cus_${uuidv7()}`,
    providerSubscriptionId: `sub_${uuidv7()}`,
    planKey: "starter",
    status: "active",
  });
}

async function newProject(ws: WorkspaceId) {
  const slug = `held-${uuidv7().slice(-12)}`;
  const p = await createProject(ws, db, "pro", { name: "Site", slug });
  if (!p.ok) throw new Error(p.error);
  return p.project;
}

async function liveWaitlist(ws: WorkspaceId) {
  const p = await newProject(ws);
  const { kind, draft } = templateForm("waitlist");
  const f = await createForm(ws, db, { projectId: p.id, name: "Launch", kind, draft });
  if (!f.ok) throw new Error(f.error);
  const r = await publishForm(ws, db, key, "free", { id: f.id, revision: 0 });
  if (!r.ok) throw new Error(r.error);
  return { ws, id: f.id, slug: p.slug, versionId: r.versionId };
}
type Live = Awaited<ReturnType<typeof liveWaitlist>>;

/** A signup as the submit handler makes it; `url` is the link its first email would carry. */
async function join(
  f: Live,
  email: string,
  over: { ref?: string | null; hidden?: boolean; now?: Date } = {},
) {
  const token = newVerifyToken();
  const link = statusLink("https://x.test", token);
  const out = await storeSubmission(db, f.ws, {
    formId: f.id,
    versionId: f.versionId,
    idempotencyKey: uuidv7(),
    answers: { q1: email },
    hidden: {},
    spam: false,
    uploads: [],
    responsesLimit: over.hidden ? 0 : 1000,
    submissionFileBytes: 1000,
    waitlist: {
      email,
      tokenHash: await hashVerifyToken(token),
      payload: { email, url: link, formName: "Launch" },
      key,
      ref: over.ref ?? null,
    },
    now: over.now ?? NOW,
  });
  if (!out.ok || out.duplicate) throw new Error("not stored");
  return { token, url: link, ...out };
}

/** The jobs Worker found no email left for this link. */
const noEmailLeft = (ws: string, link: string) => db.transaction((tx) => holdEntry(tx, ws, link));

async function entryOf(f: Live, email: string) {
  const [row] = await db
    .select()
    .from(waitlistEntry)
    .where(and(eq(waitlistEntry.formId, f.id), eq(waitlistEntry.emailNormalised, email)));
  if (!row) throw new Error(`no entry for ${email}`);
  return row;
}
const listed = async (f: Live) =>
  (
    await db
      .select({ email: waitlistEntry.emailNormalised })
      .from(waitlistEntry)
      .where(eq(waitlistEntry.formId, f.id))
      .orderBy(asc(waitlistEntry.joinSeq))
  ).map((r) => r.email);

const confirm = async (f: Live, token: string | null) =>
  verifyEntry(db, f.slug, await hashVerifyToken(token ?? ""), NOW, isDisposableEmail);

const emailsUsed = (ws: string, n: number) =>
  addAccountUsage(db, ws, "emails", currentPeriod(NOW), n);
const due = async (userId: string) => (await accountsWithHeldEmails(db, NOW)).includes(userId);
const send = (userId: string, on: Db = db) => sendHeldEmail(on, key, SITE, userId, NOW);

/** The job a send queued, opened as the jobs Worker opens it. */
async function jobOf(id: string | null) {
  const [row] = await db
    .select()
    .from(outbox)
    .where(eq(outbox.id, id ?? uuidv7()));
  if (!row) throw new Error("no job");
  const data = (await unseal(key, row.id, row.payload)) as { email: string; url: string };
  return { topic: row.topic, workspaceId: row.workspaceId, data, token: linkToken(data.url) };
}

describe("a signup whose email the month had no room for", () => {
  it("gets one fresh link once there are emails again, and it confirms them", async () => {
    const { userId, ws } = await person();
    const f = await liveWaitlist(ws);
    const { token, url: first } = await join(f, "ada@example.test");
    await emailsUsed(ws, FREE.emails);
    await noEmailLeft(ws, first);
    expect((await entryOf(f, "ada@example.test")).verifyHeldAt).toBeInstanceOf(Date);
    expect(await due(userId)).toBe(false);
    expect((await readWaitlistPage(ws, db, { formId: f.id, limit: 10, leaders: 5 }))?.held).toBe(1);

    await upgrade(userId);
    expect(await due(userId)).toBe(true);
    const job = await jobOf(await send(userId));
    expect(job).toMatchObject({
      topic: "waitlist.verify_email",
      workspaceId: ws,
      data: { email: "ada@example.test", formName: "Launch" },
    });
    expect(new URL(job.data.url).origin).toBe(`https://${f.slug}.pages.test`);
    // Nobody is sent two: the mark is off, and the link never sent works no more.
    expect(await send(userId)).toBeNull();
    expect(await due(userId)).toBe(false);
    expect(await confirm(f, token)).toBeNull();
    expect(await confirm(f, job.token)).toEqual({ formName: "Launch" });
    expect((await readWaitlistPage(ws, db, { formId: f.id, limit: 10, leaders: 5 }))?.held).toBe(0);
  });

  it("waits again when the month's emails run out before it goes", async () => {
    const { userId, ws } = await person();
    const f = await liveWaitlist(ws);
    await noEmailLeft(ws, (await join(f, "bo@example.test")).url);
    const { data } = await jobOf(await send(userId));
    await noEmailLeft(ws, data.url);
    expect((await jobOf(await send(userId))).data.email).toBe("bo@example.test");
  });

  it("is not marked by an older link's job, nor sent to after joining again", async () => {
    const { userId, ws } = await person();
    const f = await liveWaitlist(ws);
    const { url: first } = await join(f, "cy@example.test", { now: ago(VERIFY_RESEND_AFTER_MS) });
    await noEmailLeft(ws, first);
    // They join again: that makes a new link and its own job, so the held one is over.
    const again = await join(f, "cy@example.test");
    expect(again.jobId).not.toBeNull();
    expect((await entryOf(f, "cy@example.test")).verifyHeldAt).toBeNull();
    await noEmailLeft(ws, first);
    expect(await send(userId)).toBeNull();
  });

  it("goes only while the account has used under half of the month's emails", async () => {
    const { userId, ws } = await person();
    const f = await liveWaitlist(ws);
    await noEmailLeft(ws, (await join(f, "di@example.test")).url);
    await emailsUsed(ws, FREE.emails / 2 - 1);
    expect(await due(userId)).toBe(true);
    await emailsUsed(ws, 1);
    expect(await due(userId)).toBe(false);
  });

  it(`gets none more than ${HELD_EMAIL_DAYS} days after signing up`, async () => {
    const { userId, ws } = await person();
    const f = await liveWaitlist(ws);
    await noEmailLeft(ws, (await join(f, "ed@example.test")).url);
    const joinedAt = (at: Date) =>
      db.update(waitlistEntry).set({ createdAt: at }).where(eq(waitlistEntry.formId, f.id));
    await joinedAt(daysAgo(HELD_EMAIL_DAYS - 1));
    expect(await due(userId)).toBe(true);
    await joinedAt(daysAgo(HELD_EMAIL_DAYS + 1));
    expect(await due(userId)).toBe(false);
    expect(await send(userId)).toBeNull();
    expect((await readWaitlistPage(ws, db, { formId: f.id, limit: 10, leaders: 5 }))?.held).toBe(0);
  });
});

/** An open board with one idea on it, and a vote or comment by email on it. */
async function liveBoard(ws: WorkspaceId) {
  const p = await newProject(ws);
  const opened = await openBoard(ws, db, key, p.id);
  if (!opened.ok) throw new Error(opened.error);
  const idea = await submitIdea(db, key, p.slug, {
    title: "Dark mode",
    details: "",
    categoryId: null,
    name: "",
    email: "author@example.test",
  });
  if (!idea.ok) throw new Error(idea.error);
  await setIdeaStatus(ws, db, key, p.id, idea.ideaId, "open");
  const by = async (email: string) => {
    const token = newVerifyToken();
    return {
      projectSlug: p.slug,
      ideaId: idea.ideaId,
      email,
      tokenHash: await hashVerifyToken(token),
      url: voteLink("https://x.test", token),
      now: NOW,
    };
  };
  const held = (link: string) => db.transaction((tx) => holdVoter(tx, ws, link));
  return {
    ws,
    slug: p.slug,
    projectId: p.id,
    /** A vote whose email there was no room for. */
    vote: async (email: string) => {
      const input = await by(email);
      expect((await voteByEmail(db, key, input)).ok).toBe(true);
      await held(input.url);
    },
    comment: async (email: string) => {
      const input = await by(email);
      const stored = await commentByEmail(db, key, { ...input, body: "Me too", name: "" });
      expect(stored.ok).toBe(true);
      await held(input.url);
    },
  };
}

describe("a vote or comment whose email the month had no room for", () => {
  it("gets a fresh link that confirms it", async () => {
    const { userId, ws } = await person();
    const b = await liveBoard(ws);
    await b.vote("fi@example.test");
    const job = await jobOf(await send(userId));
    expect(job).toMatchObject({
      topic: "board.verify_email",
      workspaceId: ws,
      data: { email: "fi@example.test", projectName: "Site", kind: "vote" },
    });
    expect(new URL(job.data.url).origin).toBe(`https://${b.slug}.pages.test`);
    expect(await send(userId)).toBeNull();
    const tokenHash = await hashVerifyToken(job.token ?? "");
    expect(await confirmVoter(db, key, { projectSlug: b.slug, tokenHash, now: NOW })).toMatchObject(
      { voterId: expect.any(String) },
    );
    const votes = await db.select().from(vote).where(eq(vote.workspaceId, ws));
    expect(votes.map((v) => v.confirmedAt !== null)).toEqual([true]);
  });

  it("says which it is, and nothing is sent for one that is gone", async () => {
    const { userId, ws } = await person();
    const b = await liveBoard(ws);
    await b.comment("gu@example.test");
    expect((await jobOf(await send(userId))).data).toMatchObject({ kind: "comment" });
    await b.vote("ha@example.test");
    await db.delete(vote).where(eq(vote.workspaceId, ws));
    expect(await due(userId)).toBe(false);
    expect(await send(userId)).toBeNull();
    await b.comment("io@example.test");
    await db.update(comment).set({ createdAt: daysAgo(HELD_EMAIL_DAYS + 1) });
    expect(await send(userId)).toBeNull();
  });
});

describe("the account's queue", () => {
  it("goes longest-held first over its workspaces, and never to another owner's people", async () => {
    const mine = await person();
    const theirs = await person();
    const second = await secondWorkspace(mine.userId);
    await upgrade(mine.userId); // Free's one project would leave the others locked
    const [f, g, other] = [
      await liveWaitlist(mine.ws),
      await liveWaitlist(second),
      await liveWaitlist(theirs.ws),
    ];
    const board = await liveBoard(mine.ws);
    const heldAt = async (w: Live, email: string, at: Date) => {
      await noEmailLeft(w.ws, (await join(w, email)).url);
      await db
        .update(waitlistEntry)
        .set({ verifyHeldAt: at })
        .where(and(eq(waitlistEntry.formId, w.id), eq(waitlistEntry.emailNormalised, email)));
    };
    await heldAt(f, "third@example.test", ago(1 * HOUR));
    await heldAt(g, "first@example.test", ago(3 * HOUR));
    await heldAt(other, "theirs@example.test", ago(9 * HOUR));
    await board.vote("second@example.test");
    await db
      .update(voter)
      .set({ heldAt: ago(2 * HOUR) })
      .where(eq(voter.emailCanonical, "second@example.test"));

    const sent: string[] = [];
    for (let id = await send(mine.userId); id; id = await send(mine.userId)) {
      sent.push((await jobOf(id)).data.email);
    }
    expect(sent).toEqual(["first@example.test", "second@example.test", "third@example.test"]);
    expect((await entryOf(other, "theirs@example.test")).verifyHeldAt).not.toBeNull();
    // A link from one workspace marks nobody in another.
    const { url: link } = await join(other, "jo@example.test");
    await noEmailLeft(mine.ws, link);
    expect((await entryOf(other, "jo@example.test")).verifyHeldAt).toBeNull();
  });

  it("two runs at once send to two people, or once to one", async () => {
    const { userId, ws } = await person();
    const f = await liveWaitlist(ws);
    const three = ["ka@example.test", "lu@example.test", "mo@example.test"];
    for (const email of three) await noEmailLeft(ws, (await join(f, email)).url);
    const [a, b] = [await connect(), await connect()];
    const both = async () =>
      (await Promise.all([send(userId, a), send(userId, b)])).filter(Boolean);
    const ids = [...(await both()), ...(await both()), ...(await both())];
    const sent: string[] = [];
    for (const id of ids) sent.push((await jobOf(id)).data.email);
    expect(sent.sort()).toEqual(three);
  });
});

describe("a waitlist signup the month hid", () => {
  it("joins the list when it shows, oldest first, then gets its link and place", async () => {
    const { userId, ws } = await person();
    const f = await liveWaitlist(ws);
    await join(f, "early@example.test", { now: daysAgo(3) });
    // Hidden, so not on the list and sent nothing.
    await join(f, "two@example.test", { hidden: true, now: ago(1 * HOUR) });
    await join(f, "one@example.test", { hidden: true, now: ago(2 * HOUR) });
    expect(await listed(f)).toEqual(["early@example.test"]);
    expect(await send(userId)).toBeNull();
    // The month has room for them, as after an upgrade (it counted three of 1,000).
    expect(await releaseResponses(db, userId, NOW)).toEqual({
      shown: 2,
      signups: 2,
      deliveries: 0,
    });
    expect(await listed(f)).toEqual(["early@example.test", "one@example.test", "two@example.test"]);
    expect(await entryOf(f, "one@example.test")).toMatchObject({
      verifiedAt: null,
      verifyTokenHash: null,
      verifySentAt: null,
      verifyHeldAt: NOW,
      createdAt: ago(2 * HOUR),
    });

    const sent = [await jobOf(await send(userId)), await jobOf(await send(userId))];
    expect(sent.map((j) => j.data.email)).toEqual(["one@example.test", "two@example.test"]);
    expect(await send(userId)).toBeNull();
    expect(await confirm(f, sent[0]?.token ?? null)).toEqual({ formName: "Launch" });
    // Those who join after them come after them.
    await join(f, "later@example.test");
    expect((await listed(f)).at(-1)).toBe("later@example.test");
  });

  it("is listed once: twice hidden, or on the list already by then", async () => {
    const { userId, ws } = await person();
    const f = await liveWaitlist(ws);
    await join(f, "twice@example.test", { hidden: true, now: ago(3 * HOUR) });
    await join(f, "twice@example.test", { hidden: true, now: ago(2 * HOUR) });
    await join(f, "back@example.test", { hidden: true, now: ago(2 * HOUR) });
    const { token } = await join(f, "back@example.test");
    expect(await releaseResponses(db, userId, NOW)).toEqual({
      shown: 3,
      signups: 1,
      deliveries: 0,
    });
    expect((await listed(f)).sort()).toEqual(["back@example.test", "twice@example.test"]);
    const twice = await entryOf(f, "twice@example.test");
    const [first] = await db
      .select({ createdAt: submission.createdAt })
      .from(submission)
      .where(eq(submission.id, twice.submissionId));
    expect(first?.createdAt).toEqual(ago(3 * HOUR));
    // Their link was sent when they came back, and still works.
    expect((await jobOf(await send(userId))).data.email).toBe("twice@example.test");
    expect(await send(userId)).toBeNull();
    expect(await confirm(f, token)).toEqual({ formName: "Launch" });
  });

  it("keeps the friend's code it came with, if that friend is on this list", async () => {
    const { userId, ws } = await person();
    const [f, g] = [await liveWaitlist(ws), await liveWaitlist(ws)];
    await join(f, "friend@example.test");
    await join(g, "elsewhere@example.test");
    const friend = await entryOf(f, "friend@example.test");
    const elsewhere = await entryOf(g, "elsewhere@example.test");
    await join(f, "invited@example.test", { hidden: true, ref: friend.refCode });
    await join(f, "stranger@example.test", { hidden: true, ref: elsewhere.refCode });
    await join(f, "alone@example.test", { hidden: true });
    expect((await releaseResponses(db, userId, NOW))?.signups).toBe(3);
    expect((await entryOf(f, "invited@example.test")).referredBy).toBe(friend.id);
    expect((await entryOf(f, "stranger@example.test")).referredBy).toBeNull();
    expect((await entryOf(f, "alone@example.test")).referredBy).toBeNull();
    // Confirming counts for the friend, as for any other invited person.
    for (let id = await send(userId); id; id = await send(userId)) {
      const job = await jobOf(id);
      if (job.data.email === "invited@example.test") await confirm(f, job.token);
    }
    expect((await entryOf(f, "invited@example.test")).referralCountedAt).not.toBeNull();
  });
});
