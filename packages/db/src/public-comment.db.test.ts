import { BoardVerifyPayload, importSealKey, unseal } from "@papertwig/core";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readBoardOfSlug, takeBoardForSnapshot } from "./board-build.ts";
import { getBoard, openBoard, saveBoardSettings, setIdeaStatus } from "./feedback.ts";
import { mergeIdea } from "./idea-owner.ts";
import type { Db } from "./outbox.ts";
import { createProject, type Project } from "./project.ts";
import { submitIdea } from "./public-board.ts";
import {
  commentAsKnown,
  commentByEmail,
  queueCommentsRebuild,
  readIdeaCommentsOfSlug,
} from "./public-comment.ts";
import { confirmVoter, deletePendingVotes, voteByEmail } from "./public-vote.ts";
import { user } from "./schema/auth.ts";
import { comment, idea, voter } from "./schema/feedback.ts";
import { outbox } from "./schema/outbox.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { ensureWorkspace } from "./workspace.ts";

// Acorn Feedback, slice 4: comments from the pages Worker, their KV copies built by the
// board's job, and the hourly cleanup.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(4))));

let drop: () => Promise<void>;
let url: string;
const clients: Client[] = [];
let db: Db;
let n = 0;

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

async function project(ws: WorkspaceId): Promise<Project> {
  const r = await createProject(ws, db, "pro", {
    name: "Acme",
    slug: `cmt-${++n}-${uuidv7().slice(-6)}`,
  });
  if (!r.ok) throw new Error(r.error);
  return r.project;
}

/** An open board with two ideas on it and one waiting; its job has run. */
async function board1() {
  const ws = await workspace();
  const p = await project(ws);
  const opened = await openBoard(ws, db, key, p.id);
  if (!opened.ok) throw new Error(opened.error);
  const boardId = (await getBoard(ws, db, p.id))?.id ?? "";
  const a = await waiting(p, "Dark mode");
  const b = await waiting(p, "Night theme");
  const pending = await waiting(p, "Later");
  for (const id of [a, b]) await setIdeaStatus(ws, db, key, p.id, id, "open");
  await job(boardId);
  return { ws, p, boardId, a, b, pending };
}

async function waiting(p: Project, title: string): Promise<string> {
  const r = await submitIdea(db, key, p.slug, {
    title,
    details: "",
    categoryId: null,
    name: "",
    email: "author@example.test",
  });
  if (!r.ok) throw new Error(r.error);
  return r.ideaId;
}

/** Runs the board's job as the jobs Worker does: what it would write. */
function job(boardId: string) {
  return db.transaction((tx) => takeBoardForSnapshot(tx, boardId));
}

let tokens = 0;
const hash = () => `hash-${++tokens}-${uuidv7()}`;

function byEmail(slug: string, ideaId: string, email: string, tokenHash = hash(), body = "Me too") {
  return commentByEmail(db, key, {
    projectSlug: slug,
    ideaId,
    body,
    name: "",
    email,
    tokenHash,
    url: "https://x.papertwig.link/feedback/verify?token=t",
    now: new Date(),
  });
}

/** A voter confirmed by a vote's link; their id, as the browser's cookie names it. */
async function confirmedVoter(slug: string, ideaId: string, email: string): Promise<string> {
  const tokenHash = hash();
  await voteByEmail(db, key, {
    projectSlug: slug,
    ideaId,
    email,
    tokenHash,
    url: "https://x.papertwig.link/feedback/verify?token=t",
    now: new Date(),
  });
  const done = await confirmVoter(db, key, { projectSlug: slug, tokenHash, now: new Date() });
  if (!done) throw new Error("not confirmed");
  return done.voterId;
}

async function counts(slug: string) {
  const built = await readBoardOfSlug(db, slug);
  return Object.fromEntries((built?.snapshot.ideas ?? []).map((i) => [i.title, i.comments ?? 0]));
}

beforeAll(async () => {
  ({ url, drop } = await createTestDatabase());
  db = await connect();
});

afterAll(async () => {
  await Promise.all(clients.map((c) => c.end()));
  await drop();
});

describe("a comment from a remembered browser", () => {
  it("shows from the next rebuild, in its idea's copy, with the name given", async () => {
    const { p, boardId, a } = await board1();
    const voterId = await confirmedVoter(p.slug, a, "ana@example.test");
    await job(boardId);
    const posted = await commentAsKnown(db, key, {
      projectSlug: p.slug,
      voterId,
      ideaId: a,
      body: "Yes please",
      name: "Ana",
    });
    if (!posted.ok) throw new Error(posted.error);
    expect(posted.jobIds).toHaveLength(1);
    expect(await counts(p.slug)).toEqual({ "Dark mode": 1, "Night theme": 0 });

    const built = await job(boardId);
    expect(built?.comments).toEqual([
      {
        ideaId: a,
        copy: expect.objectContaining({
          v: 1,
          ideaId: a,
          comments: [
            {
              id: posted.comment.id,
              author: "Ana",
              body: "Yes please",
              createdAt: posted.comment.createdAt,
            },
          ],
        }),
      },
    ]);
    // Written once: the mark is cleared.
    expect((await job(boardId))?.comments).toEqual([]);
  });

  it("refuses an unknown or unconfirmed voter, an idea not on the board, a closed board", async () => {
    const { ws, p, a, pending } = await board1();
    const voterId = await confirmedVoter(p.slug, a, "bo@example.test");
    const input = { projectSlug: p.slug, voterId, ideaId: a, body: "Hi", name: "" };
    expect(await commentAsKnown(db, key, { ...input, voterId: uuidv7() })).toEqual({
      ok: false,
      error: "unknown_voter",
    });
    expect(await commentAsKnown(db, key, { ...input, ideaId: pending })).toEqual({
      ok: false,
      error: "closed",
    });
    await saveBoardSettings(ws, db, key, p.id, { enabled: false, allowNewIdeas: true });
    expect(await commentAsKnown(db, key, input)).toEqual({ ok: false, error: "closed" });
    expect(await db.select().from(comment).where(eq(comment.ideaId, a))).toEqual([]);
  });
});

describe("a comment by email", () => {
  it("is never shown until its link is opened; then it is, and the page goes to its idea", async () => {
    const { ws, p, boardId, a } = await board1();
    const tokenHash = hash();
    const sent = await byEmail(p.slug, a, "cy@example.test", tokenHash);
    if (!sent.ok || sent.state !== "check_email") throw new Error("not sent");
    const [mail] = await db.select().from(outbox).where(eq(outbox.id, sent.jobId));
    expect(
      BoardVerifyPayload.parse(await unseal(key, mail?.id ?? "", mail?.payload ?? "")),
    ).toMatchObject({
      email: "cy@example.test",
      kind: "comment",
    });
    expect(await counts(p.slug)).toEqual({ "Dark mode": 0, "Night theme": 0 });
    expect((await readIdeaCommentsOfSlug(db, p.slug, a))?.copy.comments).toEqual([]);
    expect((await job(boardId))?.comments).toEqual([]);

    // A second comment within 10 minutes sends no new link.
    expect((await byEmail(p.slug, a, "cy@example.test", hash(), "And another")).ok).toBe(true);

    const done = await confirmVoter(db, key, { projectSlug: p.slug, tokenHash, now: new Date() });
    expect(done?.commentIdeaId).toBe(a);
    expect(done?.jobIds).toHaveLength(1);
    expect(await counts(p.slug)).toEqual({ "Dark mode": 2, "Night theme": 0 });
    const copy = (await job(boardId))?.comments[0]?.copy;
    expect(copy).toMatchObject({ comments: [{ body: "Me too" }, { body: "And another" }] });
    // Workspace check on the outbox row.
    expect(mail?.workspaceId).toBe(ws);
  });

  it("is refused for an idea not on the board", async () => {
    const { p, pending } = await board1();
    expect(await byEmail(p.slug, pending, "dee@example.test")).toEqual({
      ok: false,
      error: "closed",
    });
    expect(await byEmail("no-such-project", pending, "dee@example.test")).toEqual({
      ok: false,
      error: "not_found",
    });
  });
});

describe("the copy and merges", () => {
  it("a missing copy is read from the database once and queued", async () => {
    const { p, boardId, a } = await board1();
    const voterId = await confirmedVoter(p.slug, a, "eve@example.test");
    await commentAsKnown(db, key, {
      projectSlug: p.slug,
      voterId,
      ideaId: a,
      body: "Hi",
      name: "",
    });
    await job(boardId);
    const read = await readIdeaCommentsOfSlug(db, p.slug, a);
    expect(read?.copy.comments.map((c) => c.body)).toEqual(["Hi"]);
    if (!read) throw new Error("no read");
    expect(await queueCommentsRebuild(db, key, read, a)).toHaveLength(1);
    expect((await job(boardId))?.comments.map((c) => c.ideaId)).toEqual([a]);
  });

  it("a merge moves comments, deletes the merged idea's copy, and sends its link on", async () => {
    const { ws, p, boardId, a, b } = await board1();
    const voterId = await confirmedVoter(p.slug, a, "fay@example.test");
    await commentAsKnown(db, key, {
      projectSlug: p.slug,
      voterId,
      ideaId: b,
      body: "Night!",
      name: "",
    });
    await byEmail(p.slug, b, "gus@example.test");
    await job(boardId);
    expect((await mergeIdea(ws, db, key, p.id, b, a)).ok).toBe(true);
    const built = await job(boardId);
    const due = Object.fromEntries((built?.comments ?? []).map((c) => [c.ideaId, c.copy]));
    expect(due[b]).toBeNull();
    expect(due[a]).toMatchObject({ comments: [{ body: "Night!" }] });
    expect(built?.snapshot.merged).toEqual({ [b]: a });
    // The waiting one moved too: confirming it later shows it on the idea it joined.
    const waitingRows = await db.select().from(comment).where(eq(comment.ideaId, a));
    expect(waitingRows).toHaveLength(2);
  });
});

describe("the hourly cleanup", () => {
  it("deletes comments left unconfirmed for 30 days and keeps voters with a comment", async () => {
    const { p, a } = await board1();
    const voterId = await confirmedVoter(p.slug, a, "hal@example.test");
    await commentAsKnown(db, key, {
      projectSlug: p.slug,
      voterId,
      ideaId: a,
      body: "Kept",
      name: "",
    });
    await byEmail(p.slug, a, "ivy@example.test");
    // Ivy never confirmed: her waiting comment goes, and then her voter row. Hal's stays.
    const old = new Date(Date.now() - 31 * 24 * 60 * 60_000);
    await db.update(comment).set({ createdAt: old }).where(eq(comment.ideaId, a));
    const ivys = and(eq(voter.projectId, p.id), eq(voter.emailCanonical, "ivy@example.test"));
    await db.update(voter).set({ createdAt: old }).where(eq(voter.projectId, p.id));
    // While her email is held back, it waits too.
    await db.update(voter).set({ sentAt: old, heldAt: old }).where(ivys);
    await deletePendingVotes(db, new Date());
    expect(await db.select().from(comment).where(eq(comment.ideaId, a))).toHaveLength(2);
    await db.update(voter).set({ heldAt: null }).where(ivys);
    const cleared = await deletePendingVotes(db, new Date());
    expect(cleared.comments).toBeGreaterThanOrEqual(1);
    const left = await db.select({ body: comment.body }).from(comment).where(eq(comment.ideaId, a));
    expect(left).toEqual([{ body: "Kept" }]);
    expect(await db.select().from(voter).where(ivys)).toEqual([]);
  });
});

describe("workspace isolation", () => {
  it("a comment can't point into another workspace; another host can't read A's", async () => {
    const a = await board1();
    const b = await board1();
    const voterA = await confirmedVoter(a.p.slug, a.a, "jo@example.test");
    await expect(
      db
        .insert(comment)
        .values({ id: uuidv7(), workspaceId: b.ws, ideaId: a.a, voterId: voterA, body: "x" }),
    ).rejects.toThrow();
    const voterB = await confirmedVoter(b.p.slug, b.a, "jo@example.test");
    await expect(
      db
        .insert(comment)
        .values({ id: uuidv7(), workspaceId: a.ws, ideaId: a.a, voterId: voterB, body: "x" }),
    ).rejects.toThrow();
    // B's cookie on A's host, and A's idea through B's host: nothing.
    expect(
      await commentAsKnown(db, key, {
        projectSlug: a.p.slug,
        voterId: voterB,
        ideaId: a.a,
        body: "x",
        name: "",
      }),
    ).toEqual({ ok: false, error: "unknown_voter" });
    expect(await byEmail(b.p.slug, a.a, "kim@example.test")).toEqual({
      ok: false,
      error: "closed",
    });
    expect(await readIdeaCommentsOfSlug(db, b.p.slug, a.a)).toBeNull();
    const rows = await db.select().from(idea).where(eq(idea.id, a.a));
    expect(rows[0]?.commentsDue).toBe(false);
  });
});
