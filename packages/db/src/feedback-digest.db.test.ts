import { importSealKey, unseal } from "@papertwig/core";
import { BoardDigestPayload } from "@papertwig/core/feedback-digest";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { getBoard, openBoard, saveBoardSettings, setBoardDigests } from "./feedback.ts";
import {
  advanceDigest,
  queueBoardDigests,
  stopDigest,
  takeDigestBatch,
} from "./feedback-digest.ts";
import type { Db } from "./outbox.ts";
import { createProject, type Project } from "./project.ts";
import { user } from "./schema/auth.ts";
import { board, changelogPost, comment, idea, vote, voter } from "./schema/feedback.ts";
import { outbox } from "./schema/outbox.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { ensureWorkspace } from "./workspace.ts";

// Acorn Feedback, slice 8: the board's weekly email. Who follows its ideas, what each
// person's week holds, one job per board per week, picking up after the last person
// emailed, and stopping when the month's emails run out.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(10))));
// The week of Monday 21 December up to Monday 28 December 2026 (UTC).
const WEEK = "2026-12-28";
const IN_WEEK = new Date("2026-12-23T12:00:00Z");
const BEFORE = new Date("2026-12-20T23:59:00Z");
const AFTER = new Date("2026-12-28T00:00:00Z");

let drop: () => Promise<void>;
const clients: Client[] = [];
let db: Db;
let n = 0;

type Setup = { ws: WorkspaceId; p: Project; boardId: string };

async function setup(digests = true): Promise<Setup> {
  const userId = uuidv7();
  await db
    .insert(user)
    .values({ id: userId, name: "Test", email: `${userId}@example.test`, emailVerified: true });
  const ws = (await ensureWorkspace(db, userId)).id;
  const made = await createProject(ws, db, "pro", {
    name: "Acme",
    slug: `dig-${++n}-${uuidv7().slice(-6)}`,
  });
  if (!made.ok) throw new Error(made.error);
  const opened = await openBoard(ws, db, key, made.project.id);
  if (!opened.ok) throw new Error(opened.error);
  const boardId = (await getBoard(ws, db, made.project.id))?.id ?? "";
  if (digests) await setBoardDigests(ws, db, made.project.id, true);
  return { ws, p: made.project, boardId };
}

async function addIdea(
  s: Setup,
  title: string,
  moved: { status: "open" | "planned" | "in_progress" | "shipped" | "pending"; at?: Date } = {
    status: "open",
  },
  authorVoterId: string | null = null,
) {
  const id = uuidv7();
  await db.insert(idea).values({
    id,
    workspaceId: s.ws,
    boardId: s.boardId,
    title,
    status: moved.status,
    statusChangedAt: moved.at ?? null,
    authorVoterId,
  });
  return id;
}

async function addVoter(s: Setup, over: { confirmed?: boolean; unsubscribed?: boolean } = {}) {
  const id = uuidv7();
  const email = `${id}@example.test`;
  await db.insert(voter).values({
    id,
    workspaceId: s.ws,
    projectId: s.p.id,
    emailNormalised: email,
    emailCanonical: email,
    confirmedAt: over.confirmed === false ? null : new Date(),
    unsubscribedAt: over.unsubscribed ? new Date() : null,
  });
  return id;
}

async function addVote(s: Setup, ideaId: string, voterId: string, confirmed = true) {
  await db
    .insert(vote)
    .values({ workspaceId: s.ws, ideaId, voterId, confirmedAt: confirmed ? new Date() : null });
}

async function addComment(s: Setup, ideaId: string, voterId: string, confirmed = true) {
  await db.insert(comment).values({
    id: uuidv7(),
    workspaceId: s.ws,
    ideaId,
    voterId,
    body: "Yes please",
    confirmedAt: confirmed ? new Date() : null,
  });
}

async function addPost(s: Setup, title: string, publishedAt: Date | null) {
  await db.insert(changelogPost).values({
    id: uuidv7(),
    workspaceId: s.ws,
    boardId: s.boardId,
    slug: `${title.toLowerCase().replace(/\W+/g, "-")}-${uuidv7().slice(-4)}`,
    title,
    status: publishedAt ? "published" : "draft",
    publishedAt,
  });
}

/** The board queued for WEEK, as the Monday run leaves it. */
async function queued(s: Setup) {
  await db
    .update(board)
    .set({ digestWeek: WEEK, digestCursor: null, digestSent: 0, digestStoppedAt: null })
    .where(eq(board.id, s.boardId));
}

function batch(s: Setup, limit = 100, week = WEEK) {
  return db.transaction((tx) => takeDigestBatch(tx, s.ws, s.boardId, week, limit));
}

async function digestJobs(ws: WorkspaceId) {
  return db
    .select()
    .from(outbox)
    .where(and(eq(outbox.workspaceId, ws), eq(outbox.topic, "board.digest")));
}

beforeAll(async () => {
  let url: string;
  ({ url, drop } = await createTestDatabase());
  const client = new Client({ connectionString: url });
  await client.connect();
  clients.push(client);
  db = drizzle(client);
});

afterAll(async () => {
  await Promise.all(clients.map((c) => c.end()));
  await drop();
});

describe("the Monday run", () => {
  it("queues each switched-on, open board once a week", async () => {
    const on = await setup();
    const off = await setup(false);
    const closed = await setup();
    await saveBoardSettings(closed.ws, db, key, closed.p.id, {
      enabled: false,
      allowNewIdeas: true,
    });

    const ids = await queueBoardDigests(db, key, WEEK);
    const [job] = await digestJobs(on.ws);
    if (!job) throw new Error("no job");
    expect(ids).toContain(job.id);
    expect(BoardDigestPayload.parse(await unseal(key, job.id, job.payload))).toEqual({
      boardId: on.boardId,
      week: WEEK,
    });
    expect(await digestJobs(off.ws)).toEqual([]);
    expect(await digestJobs(closed.ws)).toEqual([]);

    // A second run the same week writes nothing; the next week starts over.
    await advanceDigestFor(on);
    const again = await queueBoardDigests(db, key, WEEK);
    expect(again).not.toContain(job.id);
    expect(await digestJobs(on.ws)).toHaveLength(1);
    await queueBoardDigests(db, key, "2027-01-04");
    expect(await digestJobs(on.ws)).toHaveLength(2);
    expect((await getBoard(on.ws, db, on.p.id))?.digest).toMatchObject({
      week: "2027-01-04",
      sent: 0,
      stoppedAt: null,
    });
  });
});

/** As a job leaves the board after emailing one person. */
async function advanceDigestFor(s: Setup) {
  const v = await addVoter(s);
  await db.transaction((tx) => advanceDigest(tx, s.ws, s.boardId, v, 1));
}

describe("a week's batch", () => {
  it("is for those who follow the ideas: voted, commented or wrote, confirmed and subscribed", async () => {
    const s = await setup();
    const voted = await addVoter(s);
    const commented = await addVoter(s);
    const wrote = await addVoter(s);
    const unconfirmed = await addVoter(s, { confirmed: false });
    const unsubscribed = await addVoter(s, { unsubscribed: true });
    const waitingVote = await addVoter(s);
    const waitingComment = await addVoter(s);
    const outsider = await addVoter(s);
    const moved = await addIdea(s, "Export", { status: "planned", at: IN_WEEK });
    const still = await addIdea(s, "Dark mode", { status: "open" }, wrote);
    const pending = await addIdea(s, "Not approved", { status: "pending" });
    await addVote(s, moved, voted);
    await addComment(s, still, commented);
    await addVote(s, moved, unconfirmed);
    await addVote(s, moved, unsubscribed);
    await addVote(s, moved, waitingVote, false);
    await addComment(s, moved, waitingComment, false);
    await addVote(s, pending, outsider);
    await queued(s);

    // Only an idea moved: only its followers hear.
    const quiet = await batch(s);
    if (quiet.state !== "send") throw new Error(quiet.state);
    expect(quiet.posts).toEqual([]);
    expect(quiet.recipients).toEqual([
      {
        voterId: voted,
        email: `${voted}@example.test`,
        ideas: [{ id: moved, title: "Export", status: "planned" }],
      },
    ]);

    // With a new post, everyone following the board hears, with their own ideas.
    await addPost(s, "Dark mode is here", IN_WEEK);
    const news = await batch(s);
    if (news.state !== "send") throw new Error(news.state);
    expect(news.projectName).toBe("Acme");
    expect(news.projectSlug).toBe(s.p.slug);
    expect(news.posts.map((p) => p.title)).toEqual(["Dark mode is here"]);
    const got = new Map(news.recipients.map((r) => [r.voterId, r.ideas.map((i) => i.title)]));
    expect(got).toEqual(
      new Map([
        [voted, ["Export"]],
        [commented, []],
        [wrote, []],
      ]),
    );
    // In id order, so a later batch picks up after the last.
    const ids = news.recipients.map((r) => r.voterId);
    expect(ids).toEqual([...ids].sort());
    expect((await getBoard(s.ws, db, s.p.id))?.digest.followers).toBe(3);
  });

  it("covers only that week: moves and posts before or after it don't count", async () => {
    const s = await setup();
    const v = await addVoter(s);
    const early = await addIdea(s, "Early", { status: "shipped", at: BEFORE });
    const late = await addIdea(s, "Late", { status: "in_progress", at: AFTER });
    await addVote(s, early, v);
    await addVote(s, late, v);
    await addPost(s, "Old post", BEFORE);
    await addPost(s, "Next week's", AFTER);
    await addPost(s, "A draft", null);
    await queued(s);
    expect(await batch(s)).toEqual({ state: "empty" });
    await addIdea(s, "Back to open", { status: "open", at: IN_WEEK });
    expect(await batch(s)).toEqual({ state: "empty" });
  });

  it("picks up after the last person emailed, and stops for good when emails run out", async () => {
    const s = await setup();
    const people = [await addVoter(s), await addVoter(s), await addVoter(s)].sort();
    const moved = await addIdea(s, "Export", { status: "shipped", at: IN_WEEK });
    for (const v of people) await addVote(s, moved, v);
    await queued(s);

    const first = await batch(s, 2);
    expect(first.state === "send" && first.recipients.map((r) => r.voterId)).toEqual(
      people.slice(0, 2),
    );
    await db.transaction((tx) => advanceDigest(tx, s.ws, s.boardId, people[1] ?? "", 2));
    const second = await batch(s, 2);
    expect(second.state === "send" && second.recipients.map((r) => r.voterId)).toEqual([people[2]]);
    expect((await getBoard(s.ws, db, s.p.id))?.digest).toMatchObject({ week: WEEK, sent: 2 });

    await db.transaction((tx) => stopDigest(tx, s.ws, s.boardId));
    expect(await batch(s)).toEqual({ state: "gone" });
    expect((await getBoard(s.ws, db, s.p.id))?.digest.stoppedAt).toBeInstanceOf(Date);
  });

  it("sends nothing once switched off, closed, or for another week", async () => {
    const s = await setup();
    const v = await addVoter(s);
    const moved = await addIdea(s, "Export", { status: "planned", at: IN_WEEK });
    await addVote(s, moved, v);
    await queued(s);
    expect(await batch(s, 100, "2027-01-04")).toEqual({ state: "gone" });
    await setBoardDigests(s.ws, db, s.p.id, false);
    expect(await batch(s)).toEqual({ state: "gone" });
    await setBoardDigests(s.ws, db, s.p.id, true);
    await saveBoardSettings(s.ws, db, key, s.p.id, { enabled: false, allowNewIdeas: true });
    expect(await batch(s)).toEqual({ state: "gone" });
  });
});

describe("workspace isolation", () => {
  it("B can't switch, read or send A's weekly email", async () => {
    const a = await setup(false);
    const b = await setup();
    expect(await setBoardDigests(b.ws, db, a.p.id, true)).toEqual({
      ok: false,
      error: "not_found",
    });
    expect((await getBoard(a.ws, db, a.p.id))?.digest.on).toBe(false);
    expect(await getBoard(b.ws, db, a.p.id)).toBeNull();

    await setBoardDigests(a.ws, db, a.p.id, true);
    const v = await addVoter(a);
    const moved = await addIdea(a, "Export", { status: "planned", at: IN_WEEK });
    await addVote(a, moved, v);
    await queued(a);
    expect(await db.transaction((tx) => takeDigestBatch(tx, b.ws, a.boardId, WEEK, 100))).toEqual({
      state: "gone",
    });
    await db.transaction((tx) => advanceDigest(tx, b.ws, a.boardId, v, 5));
    await db.transaction((tx) => stopDigest(tx, b.ws, a.boardId));
    expect((await getBoard(a.ws, db, a.p.id))?.digest).toMatchObject({ sent: 0, stoppedAt: null });
    // B's followers count only B's people.
    expect((await getBoard(b.ws, db, b.p.id))?.digest.followers).toBe(0);
  });
});
