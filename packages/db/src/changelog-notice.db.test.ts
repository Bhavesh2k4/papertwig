import { importSealKey, parsePagesUrl, unseal } from "@papertwig/core";
import type { PostInput } from "@papertwig/core/changelog";
import { ChangelogNotifyPayload } from "@papertwig/core/changelog-notice";
import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { takeBoardForSnapshot } from "./board-build.ts";
import { createPost, setPostPublished, updatePost } from "./changelog.ts";
import { noticeStatus, postIdeaIds } from "./changelog-ideas.ts";
import {
  recordNotices,
  stopNotices,
  takeNoticeBatch,
  unsubscribeVoter,
} from "./changelog-notice.ts";
import { getBoard, openBoard } from "./feedback.ts";
import type { Db } from "./outbox.ts";
import { createProject, type Project } from "./project.ts";
import { user } from "./schema/auth.ts";
import {
  changelogNotice,
  changelogPost,
  changelogPostIdea,
  idea,
  vote,
  voter,
} from "./schema/feedback.ts";
import { outbox } from "./schema/outbox.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { ensureWorkspace } from "./workspace.ts";

// Acorn Feedback, slice 7: a changelog post's shipped ideas, and the one email per post to
// the voters of those ideas (`changelog.notify`), with the unsubscribe link.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(9))));
const pages = parsePagesUrl("https://{project}.papertwig.test");
if (!pages) throw new Error("pages");
const notify = { pages };

let drop: () => Promise<void>;
let url: string;
const clients: Client[] = [];
let db: Db;
let n = 0;

type Setup = { ws: WorkspaceId; p: Project; boardId: string };

async function setup(): Promise<Setup> {
  const userId = uuidv7();
  await db
    .insert(user)
    .values({ id: userId, name: "Test", email: `${userId}@example.test`, emailVerified: true });
  const ws = (await ensureWorkspace(db, userId)).id;
  const made = await createProject(ws, db, "pro", {
    name: "Acme",
    slug: `cln-${++n}-${uuidv7().slice(-6)}`,
  });
  if (!made.ok) throw new Error(made.error);
  const opened = await openBoard(ws, db, key, made.project.id);
  if (!opened.ok) throw new Error(opened.error);
  const boardId = (await getBoard(ws, db, made.project.id))?.id ?? "";
  await job(boardId);
  return { ws, p: made.project, boardId };
}

function job(boardId: string) {
  return db.transaction((tx) => takeBoardForSnapshot(tx, boardId));
}

async function addIdea(
  s: Setup,
  title: string,
  status: "pending" | "open" | "planned" | "declined" = "open",
  authorVoterId: string | null = null,
) {
  const id = uuidv7();
  await db
    .insert(idea)
    .values({ id, workspaceId: s.ws, boardId: s.boardId, title, status, authorVoterId });
  return id;
}

async function addVoter(
  s: Setup,
  over: { confirmed?: boolean; unsubscribed?: boolean; email?: string } = {},
) {
  const id = uuidv7();
  const email = over.email ?? `${id}@example.test`;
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
  await db.insert(vote).values({
    workspaceId: s.ws,
    ideaId,
    voterId,
    confirmedAt: confirmed ? new Date() : null,
  });
}

const input = (over: Partial<PostInput> = {}): PostInput => ({
  title: "Dark mode is here",
  body: "Now on.",
  slug: "",
  tags: ["new"],
  ideaIds: [],
  ...over,
});

async function draft(s: Setup, ideaIds: string[]) {
  const r = await createPost(s.ws, db, s.p.id, input({ ideaIds }));
  if (!r.ok) throw new Error(r.error);
  return r;
}

/** The wait is over: the job may send. */
async function due(postId: string) {
  await db
    .update(changelogPost)
    .set({ notifyAfter: sql`now() - interval '1 second'` })
    .where(eq(changelogPost.id, postId));
}

function batch(s: Setup, postId: string, limit = 100) {
  return db.transaction((tx) => takeNoticeBatch(tx, s.ws, postId, limit));
}

async function notifyJobs(ws: WorkspaceId) {
  return db
    .select()
    .from(outbox)
    .where(and(eq(outbox.workspaceId, ws), eq(outbox.topic, "changelog.notify")));
}

beforeAll(async () => {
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

describe("linking ideas", () => {
  it("keeps only the board's public ideas, and saving replaces the links", async () => {
    const s = await setup();
    const other = await setup();
    const open = await addIdea(s, "Dark mode");
    const planned = await addIdea(s, "Export", "planned");
    const pending = await addIdea(s, "Waiting", "pending");
    const declined = await addIdea(s, "No", "declined");
    const elsewhere = await addIdea(other, "Not here");
    const post = await draft(s, [open, pending, declined, elsewhere, planned]);
    expect((await postIdeaIds(s.ws, db, post.id)).sort()).toEqual([open, planned].sort());

    await updatePost(s.ws, db, key, s.p.id, post.id, input({ ideaIds: [planned] }), null);
    expect(await postIdeaIds(s.ws, db, post.id)).toEqual([planned]);
    // A draft ships nothing.
    const [row] = await db.select().from(idea).where(eq(idea.id, planned));
    expect(row?.status).toBe("planned");
  });

  it("publishing marks them shipped, waits, and queues the emails only with notify", async () => {
    const s = await setup();
    const a = await addIdea(s, "Dark mode");
    const b = await addIdea(s, "Export", "planned");
    const post = await draft(s, [a, b]);

    const shown = await setPostPublished(s.ws, db, key, s.p.id, post.id, true, notify);
    if (!shown.ok) throw new Error(shown.error);
    const statuses = await db
      .select({ status: idea.status })
      .from(idea)
      .where(eq(idea.boardId, s.boardId));
    expect(statuses.map((r) => r.status)).toEqual(["shipped", "shipped"]);

    const [row] = await db.select().from(changelogPost).where(eq(changelogPost.id, post.id));
    const wait = ((row?.notifyAfter?.getTime() ?? 0) - Date.now()) / 1000;
    expect(wait).toBeGreaterThan(590);
    expect(wait).toBeLessThanOrEqual(600);

    const [queued] = await notifyJobs(s.ws);
    if (!queued) throw new Error("no job");
    expect(shown.jobIds).toContain(queued.id);
    const payload = ChangelogNotifyPayload.parse(await unseal(key, queued.id, queued.payload));
    // The links go to the post's own project, not to anything the request named.
    expect(payload).toEqual({ postId: post.id, site: `https://${s.p.slug}.papertwig.test` });

    // Free: shipped all the same, but nobody is emailed.
    const free = await setup();
    const c = await addIdea(free, "Dark mode");
    const freePost = await draft(free, [c]);
    await setPostPublished(free.ws, db, key, free.p.id, freePost.id, true, null);
    expect(await notifyJobs(free.ws)).toEqual([]);
    const [shipped] = await db.select().from(idea).where(eq(idea.id, c));
    expect(shipped?.status).toBe("shipped");
  });

  it("shows on the board's copy and in the changelog copy", async () => {
    const s = await setup();
    const a = await addIdea(s, "Dark mode");
    const b = await addIdea(s, "Another");
    const post = await draft(s, [a]);
    await setPostPublished(s.ws, db, key, s.p.id, post.id, true, null);
    const built = await job(s.boardId);
    const shipped = built?.snapshot.ideas.find((i) => i.id === a);
    expect(shipped?.shippedIn).toEqual({ slug: post.slug, title: "Dark mode is here" });
    expect(built?.snapshot.ideas.find((i) => i.id === b)?.shippedIn).toBeUndefined();
    expect(built?.changelog?.posts[0]?.ideas).toEqual([{ id: a, title: "Dark mode" }]);
  });
});

describe("the emails", () => {
  it("wait, then go once per voter, with the ideas each voted for or wrote", async () => {
    const s = await setup();
    const both = await addVoter(s);
    const author = await addVoter(s);
    const unconfirmed = await addVoter(s, { confirmed: false });
    const unconfirmedVote = await addVoter(s);
    const unsubscribed = await addVoter(s, { unsubscribed: true });
    const otherIdea = await addVoter(s);
    const a = await addIdea(s, "Dark mode");
    const b = await addIdea(s, "Export", "open", author);
    const c = await addIdea(s, "Not linked");
    await addVote(s, a, both);
    await addVote(s, b, both);
    await addVote(s, a, unconfirmed);
    await addVote(s, a, unconfirmedVote, false);
    await addVote(s, b, unsubscribed);
    await addVote(s, c, otherIdea);
    const post = await draft(s, [a, b]);
    expect((await noticeStatus(s.ws, db, post.id)).waiting).toBe(2);

    await setPostPublished(s.ws, db, key, s.p.id, post.id, true, notify);
    const waiting = await batch(s, post.id);
    expect(waiting.state).toBe("wait");
    if (waiting.state === "wait") expect(waiting.seconds).toBeGreaterThan(590);

    await due(post.id);
    const sent = await batch(s, post.id);
    if (sent.state !== "send") throw new Error(sent.state);
    expect(sent.projectName).toBe("Acme");
    expect(sent.post).toEqual({ title: "Dark mode is here", slug: post.slug });
    const byId = new Map(sent.recipients.map((r) => [r.voterId, r.ideas]));
    expect(byId).toEqual(
      new Map([
        [both, ["Dark mode", "Export"]],
        [author, ["Export"]],
      ]),
    );

    // Batches of one: each goes once, lowest id first.
    const first = await batch(s, post.id, 1);
    if (first.state !== "send") throw new Error(first.state);
    expect(first.recipients.map((r) => r.voterId)).toEqual([[both, author].sort()[0]]);
    await db.transaction((tx) => recordNotices(tx, s.ws, post.id, [both, author]));
    await db.transaction((tx) => recordNotices(tx, s.ws, post.id, [both]));
    const after = await batch(s, post.id);
    expect(after.state === "send" && after.recipients).toEqual([]);
    expect(await noticeStatus(s.ws, db, post.id)).toMatchObject({ sent: 2, waiting: 0 });
  });

  it("an idea linked after publishing emails only voters not yet emailed", async () => {
    const s = await setup();
    const early = await addVoter(s);
    const late = await addVoter(s);
    const a = await addIdea(s, "Dark mode");
    const b = await addIdea(s, "Export");
    await addVote(s, a, early);
    await addVote(s, b, early);
    await addVote(s, b, late);
    const post = await draft(s, [a]);
    await setPostPublished(s.ws, db, key, s.p.id, post.id, true, notify);
    await due(post.id);
    await db.transaction((tx) => recordNotices(tx, s.ws, post.id, [early]));

    const saved = await updatePost(
      s.ws,
      db,
      key,
      s.p.id,
      post.id,
      input({ ideaIds: [a, b] }),
      notify,
    );
    expect(saved.ok && saved.jobIds.length).toBeGreaterThan(0);
    const next = await batch(s, post.id);
    expect(next.state === "send" && next.recipients.map((r) => r.voterId)).toEqual([late]);
  });

  it("unpublishing in the wait sends nothing", async () => {
    const s = await setup();
    const v = await addVoter(s);
    const a = await addIdea(s, "Dark mode");
    await addVote(s, a, v);
    const post = await draft(s, [a]);
    await setPostPublished(s.ws, db, key, s.p.id, post.id, true, notify);
    await setPostPublished(s.ws, db, key, s.p.id, post.id, false);
    await due(post.id);
    expect(await batch(s, post.id)).toEqual({ state: "gone" });
    expect(await batch(s, uuidv7())).toEqual({ state: "gone" });
  });

  it("notes when the month's emails ran out, cleared when more go", async () => {
    const s = await setup();
    const v = await addVoter(s);
    const a = await addIdea(s, "Dark mode");
    await addVote(s, a, v);
    const post = await draft(s, [a]);
    await setPostPublished(s.ws, db, key, s.p.id, post.id, true, notify);
    await db.transaction((tx) => stopNotices(tx, s.ws, post.id));
    expect((await noticeStatus(s.ws, db, post.id)).stoppedAt).toBeInstanceOf(Date);
    await db.transaction((tx) => recordNotices(tx, s.ws, post.id, [v]));
    expect(await noticeStatus(s.ws, db, post.id)).toMatchObject({ sent: 1, stoppedAt: null });
  });
});

describe("unsubscribing", () => {
  it("works only on the voter's own project, and stops the emails", async () => {
    const s = await setup();
    const other = await setup();
    const v = await addVoter(s);
    const a = await addIdea(s, "Dark mode");
    await addVote(s, a, v);
    const post = await draft(s, [a]);
    expect(await unsubscribeVoter(db, other.p.slug, v)).toBe(false);
    expect(await unsubscribeVoter(db, "no-such-project", v)).toBe(false);
    expect((await noticeStatus(s.ws, db, post.id)).waiting).toBe(1);
    expect(await unsubscribeVoter(db, s.p.slug, v)).toBe(true);
    expect(await unsubscribeVoter(db, s.p.slug, v)).toBe(true);
    expect((await noticeStatus(s.ws, db, post.id)).waiting).toBe(0);
  });
});

describe("workspace isolation", () => {
  it("B can't read A's links or emails, or link across workspaces", async () => {
    const a = await setup();
    const b = await setup();
    const v = await addVoter(a);
    const ideaA = await addIdea(a, "Dark mode");
    await addVote(a, ideaA, v);
    const post = await draft(a, [ideaA]);
    await db.transaction((tx) => recordNotices(tx, a.ws, post.id, [v]));

    expect(await postIdeaIds(b.ws, db, post.id)).toEqual([]);
    expect(await noticeStatus(b.ws, db, post.id)).toEqual({
      sent: 0,
      waiting: 0,
      notifyAfter: null,
      stoppedAt: null,
    });
    // B's own post can't link A's idea.
    const postB = await draft(b, [ideaA]);
    expect(await postIdeaIds(b.ws, db, postB.id)).toEqual([]);
    // Nor can B's job touch A's post.
    await due(post.id);
    expect(await batch(b, post.id)).toEqual({ state: "gone" });
    // A voter already emailed is skipped; anyone else is refused by the database.
    await db.transaction((tx) => recordNotices(tx, b.ws, post.id, [v]));
    const fresh = await addVoter(a);
    await expect(
      db.transaction((tx) => recordNotices(tx, b.ws, post.id, [fresh])),
    ).rejects.toThrow();
    await db.transaction((tx) => stopNotices(tx, b.ws, post.id));
    expect(await noticeStatus(a.ws, db, post.id)).toMatchObject({ sent: 1, stoppedAt: null });
    // Rows that mix the workspaces are refused by the database.
    await expect(
      db.insert(changelogPostIdea).values({ workspaceId: b.ws, postId: post.id, ideaId: ideaA }),
    ).rejects.toThrow();
    await expect(
      db.insert(changelogPostIdea).values({ workspaceId: b.ws, postId: postB.id, ideaId: ideaA }),
    ).rejects.toThrow();
    await expect(
      db.insert(changelogNotice).values({ workspaceId: b.ws, postId: postB.id, voterId: v }),
    ).rejects.toThrow();
  });
});
