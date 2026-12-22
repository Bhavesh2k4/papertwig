import { importSealKey } from "@papertwig/core";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readBoardOfSlug, takeBoardForSnapshot } from "./board-build.ts";
import { deleteComment, listIdeaComments, setCommentHidden } from "./comment-owner.ts";
import { getBoard, listIdeas, openBoard, saveBoardSettings, setIdeaStatus } from "./feedback.ts";
import type { Db } from "./outbox.ts";
import { createProject, type Project } from "./project.ts";
import { submitIdea } from "./public-board.ts";
import { commentAsKnown, commentByEmail, reportComment } from "./public-comment.ts";
import { confirmVoter, voteByEmail } from "./public-vote.ts";
import { user } from "./schema/auth.ts";
import { board, comment } from "./schema/feedback.ts";
import { createTestDatabase } from "./test-database.ts";
import { ensureWorkspace } from "./workspace.ts";

// Acorn Feedback, slice 4b: the owner hides, shows and deletes comments; visitors report
// them. Each owner change rewrites the idea's KV copy from the next (forced) rebuild.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(5))));

let drop: () => Promise<void>;
let url: string;
const clients: Client[] = [];
let db: Db;
let n = 0;
let tokens = 0;
const hash = () => `hash-${++tokens}-${uuidv7()}`;
const LINK = "https://x.papertwig.link/feedback/verify?token=t";

async function connect(): Promise<Db> {
  const client = new Client({ connectionString: url });
  await client.connect();
  clients.push(client);
  return drizzle(client);
}

/** An open board with one idea on it, a confirmed comment and a waiting one; jobs run. */
async function setup() {
  const userId = uuidv7();
  await db
    .insert(user)
    .values({ id: userId, name: "Test", email: `${userId}@example.test`, emailVerified: true });
  const ws = (await ensureWorkspace(db, userId)).id;
  const made = await createProject(ws, db, "pro", {
    name: "Acme",
    slug: `cmo-${++n}-${uuidv7().slice(-6)}`,
  });
  if (!made.ok) throw new Error(made.error);
  const p: Project = made.project;
  const opened = await openBoard(ws, db, key, p.id);
  if (!opened.ok) throw new Error(opened.error);
  const boardId = (await getBoard(ws, db, p.id))?.id ?? "";
  const submitted = await submitIdea(db, key, p.slug, {
    title: "Dark mode",
    details: "",
    categoryId: null,
    name: "",
    email: "author@example.test",
  });
  if (!submitted.ok) throw new Error(submitted.error);
  const ideaId = submitted.ideaId;
  await setIdeaStatus(ws, db, key, p.id, ideaId, "open");
  const tokenHash = hash();
  await voteByEmail(db, key, {
    projectSlug: p.slug,
    ideaId,
    email: "ana@example.test",
    tokenHash,
    url: LINK,
    now: new Date(),
  });
  const confirmed = await confirmVoter(db, key, {
    projectSlug: p.slug,
    tokenHash,
    now: new Date(),
  });
  if (!confirmed) throw new Error("not confirmed");
  const posted = await commentAsKnown(db, key, {
    projectSlug: p.slug,
    voterId: confirmed.voterId,
    ideaId,
    body: "Rude words",
    name: "Ana",
  });
  if (!posted.ok) throw new Error(posted.error);
  const waiting = await commentByEmail(db, key, {
    projectSlug: p.slug,
    ideaId,
    body: "Waiting",
    name: "",
    email: "kim@example.test",
    tokenHash: hash(),
    url: LINK,
    now: new Date(),
  });
  if (!waiting.ok) throw new Error(waiting.error);
  await job(boardId);
  return { ws, p, boardId, ideaId, shown: posted.comment.id, waiting: waiting.comment.id };
}

function job(boardId: string) {
  return db.transaction((tx) => takeBoardForSnapshot(tx, boardId));
}

async function count(slug: string): Promise<number> {
  return (await readBoardOfSlug(db, slug))?.snapshot.ideas[0]?.comments ?? 0;
}

beforeAll(async () => {
  ({ url, drop } = await createTestDatabase());
  db = await connect();
});

afterAll(async () => {
  await Promise.all(clients.map((c) => c.end()));
  await drop();
});

describe("the owner's comment list", () => {
  it("lists every comment newest first, with the address, state and reports", async () => {
    const { ws, p, ideaId } = await setup();
    const list = await listIdeaComments(ws, db, p.id, ideaId);
    expect(list.map((c) => [c.body, c.name, c.email, c.confirmed, c.hidden, c.reports])).toEqual([
      ["Waiting", null, "kim@example.test", false, false, 0],
      ["Rude words", "Ana", "ana@example.test", true, false, 0],
    ]);
  });
});

describe("hide, show and delete", () => {
  it("a hidden comment leaves the copy and the count at the next job, and comes back", async () => {
    const { ws, p, boardId, ideaId, shown } = await setup();
    expect(await count(p.slug)).toBe(1);
    const hidden = await setCommentHidden(ws, db, key, p.id, shown, true);
    expect(hidden).toMatchObject({ ok: true, jobIds: [expect.any(String)] });
    expect(await count(p.slug)).toBe(0);
    const built = await job(boardId);
    expect(built?.comments).toEqual([{ ideaId, copy: null }]);
    const again = await setCommentHidden(ws, db, key, p.id, shown, false);
    expect(again.ok).toBe(true);
    const rebuilt = await job(boardId);
    expect(rebuilt?.comments[0]?.copy?.comments.map((c) => c.body)).toEqual(["Rude words"]);
  });

  it("a waiting comment can't be hidden, only deleted; a deleted one is gone", async () => {
    const { ws, p, boardId, ideaId, shown, waiting } = await setup();
    expect(await setCommentHidden(ws, db, key, p.id, waiting, true)).toEqual({
      ok: false,
      error: "not_found",
    });
    expect((await deleteComment(ws, db, key, p.id, waiting)).ok).toBe(true);
    expect((await deleteComment(ws, db, key, p.id, shown)).ok).toBe(true);
    expect(await listIdeaComments(ws, db, p.id, ideaId)).toEqual([]);
    expect((await job(boardId))?.comments).toEqual([{ ideaId, copy: null }]);
    expect(await deleteComment(ws, db, key, p.id, shown)).toEqual({
      ok: false,
      error: "not_found",
    });
  });
});

describe("a visitor's report", () => {
  it("counts for the owner only, on comments the board shows", async () => {
    const { ws, p, ideaId, shown, waiting } = await setup();
    expect(await reportComment(db, p.slug, shown)).toBe(true);
    expect(await reportComment(db, p.slug, shown)).toBe(true);
    expect(await reportComment(db, p.slug, waiting)).toBe(false);
    expect(await reportComment(db, p.slug, uuidv7())).toBe(false);
    const list = await listIdeaComments(ws, db, p.id, ideaId);
    expect(list.find((c) => c.id === shown)?.reports).toBe(2);
    const ideas = await listIdeas(ws, db, p.id, "public");
    expect(ideas[0]?.reported).toBe(1);
    // Nothing public changed: no rebuild queued.
    const [b] = await db
      .select({ queued: board.snapshotQueuedAt })
      .from(board)
      .where(eq(board.projectId, p.id));
    expect(b?.queued).toBeNull();
    // Hidden: no longer needs a look, and can't be reported again.
    await setCommentHidden(ws, db, key, p.id, shown, true);
    expect((await listIdeas(ws, db, p.id, "public"))[0]?.reported).toBe(0);
    expect(await reportComment(db, p.slug, shown)).toBe(false);
  });

  it("not while the board is closed", async () => {
    const { ws, p, shown } = await setup();
    await saveBoardSettings(ws, db, key, p.id, { enabled: false, allowNewIdeas: true });
    expect(await reportComment(db, p.slug, shown)).toBe(false);
  });
});

describe("workspace isolation", () => {
  it("B can't list, hide, delete or report A's comments", async () => {
    const a = await setup();
    const b = await setup();
    expect(await listIdeaComments(b.ws, db, b.p.id, a.ideaId)).toEqual([]);
    expect(await listIdeaComments(b.ws, db, a.p.id, a.ideaId)).toEqual([]);
    expect((await setCommentHidden(b.ws, db, key, b.p.id, a.shown, true)).ok).toBe(false);
    expect((await setCommentHidden(b.ws, db, key, a.p.id, a.shown, true)).ok).toBe(false);
    expect((await deleteComment(b.ws, db, key, b.p.id, a.shown)).ok).toBe(false);
    expect((await deleteComment(b.ws, db, key, a.p.id, a.shown)).ok).toBe(false);
    expect(await reportComment(db, b.p.slug, a.shown)).toBe(false);
    const [row] = await db.select().from(comment).where(eq(comment.id, a.shown));
    expect(row).toMatchObject({ hiddenAt: null, reportCount: 0 });
  });
});
