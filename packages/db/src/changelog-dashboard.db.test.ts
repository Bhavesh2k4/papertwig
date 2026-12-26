import { importSealKey } from "@papertwig/core";
import type { IdeaStatus } from "@papertwig/core/feedback";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPost, setPostPublished } from "./changelog.ts";
import {
  findIdeasToShip,
  listPostPage,
  POSTS_PAGE,
  postIdeas,
  SHIP_IDEAS_LIMIT,
} from "./changelog-dashboard.ts";
import { getBoard, openBoard } from "./feedback.ts";
import type { Db } from "./outbox.ts";
import { createProject } from "./project.ts";
import { user } from "./schema/auth.ts";
import { changelogPost, idea, vote, voter } from "./schema/feedback.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { ensureWorkspace } from "./workspace.ts";

// The dashboard's Changelog tab (Phase 10): pages of posts, a post's ideas, and the search
// that finds ideas to add to it.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(4))));

let drop: () => Promise<void>;
let client: Client;
let db: Db;

type Setup = { ws: WorkspaceId; projectId: string; boardId: string };

async function setup(): Promise<Setup> {
  const userId = uuidv7();
  await db
    .insert(user)
    .values({ id: userId, name: "Test", email: `${userId}@example.test`, emailVerified: true });
  const ws = (await ensureWorkspace(db, userId)).id;
  const made = await createProject(ws, db, "pro", { name: "Acme", slug: `cld-${uuidv7()}` });
  if (!made.ok) throw new Error(made.error);
  const projectId = made.project.id;
  const opened = await openBoard(ws, db, key, projectId);
  if (!opened.ok) throw new Error(opened.error);
  return { ws, projectId, boardId: (await getBoard(ws, db, projectId))?.id ?? "" };
}

async function addIdea(s: Setup, title: string, status: IdeaStatus = "open", votes = 0) {
  const id = uuidv7();
  await db.insert(idea).values({ id, workspaceId: s.ws, boardId: s.boardId, title, status });
  for (let i = 0; i < votes; i++) {
    const voterId = uuidv7();
    const email = `${voterId}@example.test`;
    await db.insert(voter).values({
      id: voterId,
      workspaceId: s.ws,
      projectId: s.projectId,
      emailNormalised: email,
      emailCanonical: email,
      confirmedAt: new Date(),
    });
    await db
      .insert(vote)
      .values({ workspaceId: s.ws, ideaId: id, voterId, confirmedAt: new Date() });
  }
  return id;
}

async function addPost(s: Setup, title: string, ideaIds: string[] = [], daysAgo?: number) {
  const made = await createPost(s.ws, db, s.projectId, {
    title,
    body: "x".repeat(1000),
    slug: "",
    tags: ["new"],
    ideaIds,
  });
  if (!made.ok) throw new Error(made.error);
  if (daysAgo !== undefined) {
    await setPostPublished(s.ws, db, key, s.projectId, made.id, true);
    await db
      .update(changelogPost)
      .set({ publishedAt: sql`now() - make_interval(days => ${daysAgo})` })
      .where(eq(changelogPost.id, made.id));
  }
  return made.id;
}

const titles = (rows: { title: string }[]) => rows.map((r) => r.title);

beforeAll(async () => {
  const made = await createTestDatabase();
  drop = made.drop;
  client = new Client({ connectionString: made.url });
  await client.connect();
  db = drizzle(client);
});

afterAll(async () => {
  await client.end();
  await drop();
});

describe("the posts", () => {
  it("list drafts first, then the latest published, with their ideas counted", async () => {
    const s = await setup();
    const a = await addIdea(s, "A");
    const b = await addIdea(s, "B");
    await addPost(s, "Older", [a, b], 9);
    await addPost(s, "Newer", [], 2);
    await addPost(s, "Draft", [a]);
    const { posts, matched } = await listPostPage(s.ws, db, s.projectId);
    expect(posts.map((p) => [p.title, p.status, p.ideas])).toEqual([
      ["Draft", "draft", 1],
      ["Newer", "published", 0],
      ["Older", "published", 2],
    ]);
    expect(matched).toBe(3);
    expect(posts[0]?.body).toHaveLength(400);
  });

  it("come a page at a time; a page past the end is the last", async () => {
    const s = await setup();
    for (let i = 0; i <= POSTS_PAGE; i++) await addPost(s, `Post ${i}`, [], i);
    const first = await listPostPage(s.ws, db, s.projectId);
    expect(first.posts).toHaveLength(POSTS_PAGE);
    const last = await listPostPage(s.ws, db, s.projectId, 99);
    expect([titles(last.posts), last.page, last.matched]).toEqual([
      [`Post ${POSTS_PAGE}`],
      2,
      POSTS_PAGE + 1,
    ]);
  });
});

describe("ideas to add to a post", () => {
  it("put what is being built first, then the rest by votes; never waiting or declined", async () => {
    const s = await setup();
    await addIdea(s, "Quiet");
    await addIdea(s, "Wanted", "open", 3);
    await addIdea(s, "Shipped", "shipped");
    await addIdea(s, "Planned", "planned");
    await addIdea(s, "Building", "in_progress");
    await addIdea(s, "Waiting", "pending");
    await addIdea(s, "Declined", "declined");
    const { ideas, more } = await findIdeasToShip(s.ws, db, s.projectId, "");
    expect(titles(ideas)).toEqual(["Building", "Planned", "Shipped", "Wanted", "Quiet"]);
    expect(ideas[3]?.votes).toBe(3);
    expect(more).toBe(false);
  });

  it("are found by title, at most a screenful, saying when there are more", async () => {
    const s = await setup();
    for (let i = 0; i <= SHIP_IDEAS_LIMIT; i++) await addIdea(s, `Export ${i}`);
    await addIdea(s, "100% dark");
    const many = await findIdeasToShip(s.ws, db, s.projectId, "export");
    expect([many.ideas.length, many.more]).toEqual([SHIP_IDEAS_LIMIT, true]);
    expect(titles((await findIdeasToShip(s.ws, db, s.projectId, "0% d")).ideas)).toEqual([
      "100% dark",
    ]);
  });

  it("the ones a post has stay listed after they leave the board", async () => {
    const s = await setup();
    const kept = await addIdea(s, "Dark mode", "open", 2);
    const post = await addPost(s, "Post", [kept]);
    await db.update(idea).set({ status: "declined" }).where(eq(idea.id, kept));
    expect(await postIdeas(s.ws, db, post)).toEqual([
      { id: kept, title: "Dark mode", status: "declined", votes: 2 },
    ]);
  });
});

describe("tenant isolation", () => {
  it("B can't list A's posts, their ideas, or find A's ideas", async () => {
    const a = await setup();
    const b = await setup();
    const post = await addPost(a, "Post", [await addIdea(a, "Dark mode")], 1);
    expect(await listPostPage(b.ws, db, a.projectId)).toEqual({ posts: [], matched: 0, page: 1 });
    expect(await postIdeas(b.ws, db, post)).toEqual([]);
    expect(await findIdeasToShip(b.ws, db, a.projectId, "")).toEqual({ ideas: [], more: false });
    expect((await findIdeasToShip(b.ws, db, b.projectId, "dark")).ideas).toEqual([]);
  });
});
