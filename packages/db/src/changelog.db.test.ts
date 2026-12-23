import { importSealKey } from "@papertwig/core";
import type { PostInput } from "@papertwig/core/changelog";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { takeBoardForSnapshot } from "./board-build.ts";
import {
  createPost,
  deletePost,
  getPost,
  listPosts,
  setPostPublished,
  updatePost,
  updatePostDraft,
} from "./changelog.ts";
import { queueChangelogRebuild, readChangelogOfSlug } from "./changelog-copy.ts";
import { getBoard, openBoard } from "./feedback.ts";
import type { Db } from "./outbox.ts";
import { createProject, type Project } from "./project.ts";
import { user } from "./schema/auth.ts";
import { board, changelogPost } from "./schema/feedback.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { ensureWorkspace } from "./workspace.ts";

// Acorn Feedback, slice 6: the owner's changelog posts, and the KV copy the board's job
// writes only when a published post changed.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(8))));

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

async function setup(): Promise<{ ws: WorkspaceId; p: Project; boardId: string }> {
  const userId = uuidv7();
  await db
    .insert(user)
    .values({ id: userId, name: "Test", email: `${userId}@example.test`, emailVerified: true });
  const ws = (await ensureWorkspace(db, userId)).id;
  const made = await createProject(ws, db, "pro", {
    name: "Acme",
    slug: `chl-${++n}-${uuidv7().slice(-6)}`,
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

const input = (over: Partial<PostInput> = {}): PostInput => ({
  title: "Dark mode is here",
  body: "# Hello\n\nNow **on**. <script>alert(1)</script>",
  slug: "",
  tags: ["new"],
  ideaIds: [],
  ...over,
});

async function created(ws: WorkspaceId, p: Project, over: Partial<PostInput> = {}) {
  const r = await createPost(ws, db, p.id, input(over));
  if (!r.ok) throw new Error(r.error);
  return r;
}

beforeAll(async () => {
  ({ url, drop } = await createTestDatabase());
  db = await connect();
});

afterAll(async () => {
  await Promise.all(clients.map((c) => c.end()));
  await drop();
});

describe("drafts", () => {
  it("take their address from the title, made free when taken, and change nothing public", async () => {
    const { ws, p, boardId } = await setup();
    const first = await created(ws, p);
    expect(first).toMatchObject({ slug: "dark-mode-is-here", jobIds: [] });
    expect((await created(ws, p)).slug).toBe("dark-mode-is-here-2");
    expect(await createPost(ws, db, p.id, input({ slug: "dark-mode-is-here" }))).toEqual({
      ok: false,
      error: "slug_taken",
    });
    expect((await job(boardId))?.changelog).toBeUndefined();
    const list = await listPosts(ws, db, p.id);
    expect(list.map((x) => [x.slug, x.status, x.publishedAt])).toEqual([
      ["dark-mode-is-here-2", "draft", null],
      ["dark-mode-is-here", "draft", null],
    ]);
  });

  it("can change their address until first published, then it stays", async () => {
    const { ws, p } = await setup();
    const post = await created(ws, p);
    const renamed = await updatePost(
      ws,
      db,
      key,
      p.id,
      post.id,
      input({ slug: "dark-mode" }),
      null,
    );
    expect(renamed).toMatchObject({ ok: true, slug: "dark-mode", jobIds: [] });
    await created(ws, p, { title: "Other", slug: "other" });
    expect(await updatePost(ws, db, key, p.id, post.id, input({ slug: "other" }), null)).toEqual({
      ok: false,
      error: "slug_taken",
    });
    await setPostPublished(ws, db, key, p.id, post.id, true);
    await setPostPublished(ws, db, key, p.id, post.id, false);
    const after = await updatePost(
      ws,
      db,
      key,
      p.id,
      post.id,
      input({ slug: "new-address" }),
      null,
    );
    expect(after).toMatchObject({ ok: true, slug: "dark-mode" });
  });
});

describe("updatePostDraft (Phase 8b, the MCP draft tools)", () => {
  const edit = { title: "Dark mode, take two", body: "New words", tags: ["fixed" as const] };

  it("saves a draft's title, body and tags, keeping its address, and queues nothing", async () => {
    const { ws, p, boardId } = await setup();
    const post = await created(ws, p);
    expect(await updatePostDraft(ws, db, p.id, post.id, edit)).toEqual({ ok: true, id: post.id });
    expect(await getPost(ws, db, p.id, post.id)).toMatchObject({
      slug: post.slug,
      title: edit.title,
      bodyMd: edit.body,
      tags: ["fixed"],
      status: "draft",
    });
    const [row] = await db.select().from(board).where(eq(board.id, boardId));
    expect(row?.changelogDue).toBe(false);
  });

  it("refuses a published post and leaves it as it was; a post taken back to a draft saves", async () => {
    const { ws, p } = await setup();
    const post = await created(ws, p);
    await setPostPublished(ws, db, key, p.id, post.id, true);
    expect(await updatePostDraft(ws, db, p.id, post.id, edit)).toEqual({
      ok: false,
      error: "published",
    });
    expect(await getPost(ws, db, p.id, post.id)).toMatchObject({ title: "Dark mode is here" });
    await setPostPublished(ws, db, key, p.id, post.id, false);
    expect((await updatePostDraft(ws, db, p.id, post.id, edit)).ok).toBe(true);
  });
});

describe("publishing", () => {
  it("writes the copy at the next job, rendered safely; drafts stay out", async () => {
    const { ws, p, boardId } = await setup();
    const post = await created(ws, p);
    await created(ws, p, { title: "Still a draft" });
    const published = await setPostPublished(ws, db, key, p.id, post.id, true);
    expect(published).toMatchObject({ ok: true, jobIds: [expect.any(String)] });
    const built = await job(boardId);
    expect(built?.changelog?.posts.map((x) => [x.slug, x.tags])).toEqual([
      ["dark-mode-is-here", ["new"]],
    ]);
    const html = built?.changelog?.posts[0]?.html ?? "";
    expect(html).toContain("<h2>Hello</h2>");
    expect(html).toContain("<strong>on</strong>");
    expect(html).not.toContain("<script");
    // Done: the next job (a vote's, say) leaves the changelog alone.
    expect((await job(boardId))?.changelog).toBeUndefined();
  });

  it("an edit to a published post shows; its first publish date stays through unpublishing", async () => {
    const { ws, p, boardId } = await setup();
    const post = await created(ws, p);
    await setPostPublished(ws, db, key, p.id, post.id, true);
    const first = (await getPost(ws, db, p.id, post.id))?.publishedAt;
    await job(boardId);
    const edited = await updatePost(
      ws,
      db,
      key,
      p.id,
      post.id,
      input({ title: "Dark mode, now" }),
      null,
    );
    expect(edited).toMatchObject({ ok: true, jobIds: [expect.any(String)] });
    expect((await job(boardId))?.changelog?.posts[0]?.title).toBe("Dark mode, now");
    await setPostPublished(ws, db, key, p.id, post.id, false);
    expect((await job(boardId))?.changelog?.posts).toEqual([]);
    await setPostPublished(ws, db, key, p.id, post.id, true);
    expect((await getPost(ws, db, p.id, post.id))?.publishedAt).toEqual(first);
  });

  it("deleting a published post rewrites the copy; a draft's doesn't", async () => {
    const { ws, p, boardId } = await setup();
    const shown = await created(ws, p);
    const draft = await created(ws, p, { title: "Draft" });
    await setPostPublished(ws, db, key, p.id, shown.id, true);
    await job(boardId);
    expect(await deletePost(ws, db, key, p.id, draft.id)).toMatchObject({ ok: true, jobIds: [] });
    expect(await deletePost(ws, db, key, p.id, shown.id)).toMatchObject({
      ok: true,
      jobIds: [expect.any(String)],
    });
    expect((await job(boardId))?.changelog?.posts).toEqual([]);
    expect(await deletePost(ws, db, key, p.id, shown.id)).toEqual({
      ok: false,
      error: "not_found",
    });
  });

  it("a database check: a published post always has its date", async () => {
    const { ws, p } = await setup();
    const post = await created(ws, p);
    await expect(
      db.update(changelogPost).set({ status: "published" }).where(eq(changelogPost.id, post.id)),
    ).rejects.toThrow();
  });
});

describe("the pages Worker's fallback", () => {
  it("reads a missing copy from the database and queues its rebuild once", async () => {
    const { ws, p, boardId } = await setup();
    const post = await created(ws, p);
    await setPostPublished(ws, db, key, p.id, post.id, true);
    await job(boardId);
    const read = await readChangelogOfSlug(db, p.slug);
    expect(read?.copy.posts.map((x) => x.slug)).toEqual(["dark-mode-is-here"]);
    expect(await readChangelogOfSlug(db, "no-such-project")).toBeNull();
    const jobs = await queueChangelogRebuild(db, key, { boardId, workspaceId: ws });
    expect(jobs).toHaveLength(1);
    expect(await queueChangelogRebuild(db, key, { boardId, workspaceId: ws })).toEqual([]);
    expect((await job(boardId))?.changelog?.posts).toHaveLength(1);
  });
});

describe("workspace isolation", () => {
  it("B can't list, read, edit, publish or delete A's posts", async () => {
    const a = await setup();
    const b = await setup();
    const post = await created(a.ws, a.p);
    const notFound = { ok: false, error: "not_found" };
    expect(await listPosts(b.ws, db, a.p.id)).toEqual([]);
    expect(await getPost(b.ws, db, a.p.id, post.id)).toBeNull();
    expect(await getPost(b.ws, db, b.p.id, post.id)).toBeNull();
    expect(await updatePost(b.ws, db, key, a.p.id, post.id, input(), null)).toEqual(notFound);
    expect(await updatePostDraft(b.ws, db, a.p.id, post.id, input())).toEqual(notFound);
    expect(await setPostPublished(b.ws, db, key, b.p.id, post.id, true)).toEqual(notFound);
    expect(await deletePost(b.ws, db, key, a.p.id, post.id)).toEqual(notFound);
    expect(await createPost(b.ws, db, a.p.id, input())).toEqual(notFound);
    await expect(
      db.insert(changelogPost).values({
        id: uuidv7(),
        workspaceId: b.ws,
        boardId: a.boardId,
        slug: "x",
        title: "x",
      }),
    ).rejects.toThrow();
    const [row] = await db.select().from(changelogPost).where(eq(changelogPost.id, post.id));
    expect(row).toMatchObject({ status: "draft", title: "Dark mode is here" });
    const [boardA] = await db.select().from(board).where(eq(board.id, a.boardId));
    expect(boardA?.changelogDue).toBe(false);
  });
});
