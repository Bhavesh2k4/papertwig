import { importSealKey } from "@papertwig/core";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { addCategory, getBoard, openBoard } from "./feedback.ts";
import {
  COLUMN_LIMIT,
  countTagIdeas,
  IDEAS_PAGE,
  listIdeaColumns,
  listIdeaPage,
} from "./idea-board.ts";
import type { Db } from "./outbox.ts";
import { createProject } from "./project.ts";
import { user } from "./schema/auth.ts";
import { comment, idea, vote, voter } from "./schema/feedback.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { ensureWorkspace } from "./workspace.ts";

// The dashboard's Ideas and Waiting tabs (idea-board.ts).

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(5))));

let drop: () => Promise<void>;
let client: Client;
let db: Db;
let n = 0;

beforeAll(async () => {
  const created = await createTestDatabase();
  drop = created.drop;
  client = new Client({ connectionString: created.url });
  await client.connect();
  db = drizzle(client);
});

afterAll(async () => {
  await client?.end();
  await drop?.();
});

async function newBoard() {
  const id = uuidv7();
  await db
    .insert(user)
    .values({ id, name: "Test", email: `${id}@example.test`, emailVerified: true });
  const ws = (await ensureWorkspace(db, id)).id;
  const p = await createProject(ws, db, "pro", {
    name: "Acme",
    slug: `board-${++n}-${uuidv7().slice(-6)}`,
  });
  if (!p.ok) throw new Error(p.error);
  const opened = await openBoard(ws, db, key, p.project.id);
  if (!opened.ok) throw new Error(opened.error);
  await addCategory(ws, db, key, p.project.id, "Forms");
  const board = await getBoard(ws, db, p.project.id);
  if (!board) throw new Error("no board");
  return { ws, projectId: p.project.id, boardId: board.id, tag: board.categories[0]?.id ?? "" };
}
type Made = Awaited<ReturnType<typeof newBoard>>;

const at = (day: number) => new Date(Date.UTC(2026, 0, day));

async function add(b: Made, values: Partial<typeof idea.$inferInsert> & { title: string }) {
  const id = uuidv7();
  await db.insert(idea).values({ id, workspaceId: b.ws, boardId: b.boardId, ...values });
  return id;
}

/** `confirmed` people who voted for the idea, and one whose vote still waits. */
async function votes(b: Made, ideaId: string, confirmed: number) {
  for (let i = 0; i <= confirmed; i++) {
    const id = uuidv7();
    const email = `${id}@example.test`;
    await db.insert(voter).values({
      id,
      workspaceId: b.ws,
      projectId: b.projectId,
      emailNormalised: email,
      emailCanonical: email,
    });
    await db.insert(vote).values({
      workspaceId: b.ws,
      ideaId,
      voterId: id,
      confirmedAt: i < confirmed ? at(1) : null,
    });
    if (i === 0) {
      await db.insert(comment).values([
        { id: uuidv7(), workspaceId: b.ws, ideaId, voterId: id, body: "Yes", confirmedAt: at(1) },
        { id: uuidv7(), workspaceId: b.ws, ideaId, voterId: id, body: "Waiting" },
        {
          id: uuidv7(),
          workspaceId: b.ws,
          ideaId,
          voterId: id,
          body: "Hidden",
          confirmedAt: at(1),
          hiddenAt: at(2),
        },
      ]);
    }
  }
}

const titles = (list: { title: string }[]) => list.map((i) => i.title);
const all = { q: "" };

describe("listIdeaColumns", () => {
  it("puts the most voted first, the latest shipped first, and counts what is shown", async () => {
    const b = await newBoard();
    await add(b, { title: "Newer", status: "open", createdAt: at(9) });
    const wanted = await add(b, { title: "Wanted", status: "open", createdAt: at(1) });
    await votes(b, wanted, 2);
    await add(b, { title: "Shipped early", status: "shipped", statusChangedAt: at(3) });
    await add(b, { title: "Shipped late", status: "shipped", statusChangedAt: at(8) });
    await add(b, { title: "Waits", status: "pending" });
    await add(b, { title: "Gone", status: "declined" });
    const { ideas, totals } = await listIdeaColumns(b.ws, db, b.projectId, all);
    expect(titles(ideas)).toEqual(["Wanted", "Newer", "Shipped late", "Shipped early"]);
    expect(ideas[0]).toMatchObject({ votes: 2, comments: 1 });
    expect(totals).toEqual({ open: 2, planned: 0, in_progress: 0, shipped: 2 });
  });

  it("finds by words in the title or details, taken literally, and by tag", async () => {
    const b = await newBoard();
    await add(b, { title: "100% dark", status: "open", categoryId: b.tag });
    await add(b, { title: "Export", details: "In a DARK file", status: "planned" });
    await add(b, { title: "Other", status: "open", categoryId: b.tag });
    const find = async (match: { q: string; tag?: string }) =>
      listIdeaColumns(b.ws, db, b.projectId, match);
    expect(titles((await find({ q: "dark" })).ideas)).toEqual(["100% dark", "Export"]);
    expect(titles((await find({ q: "%" })).ideas)).toEqual(["100% dark"]);
    expect((await find({ q: "", tag: b.tag })).totals.open).toBe(2);
    expect(titles((await find({ q: "dark", tag: b.tag })).ideas)).toEqual(["100% dark"]);
    expect((await find({ q: "", tag: uuidv7() })).ideas).toEqual([]);
  });

  it("lists so many of a column, and counts them all", async () => {
    const b = await newBoard();
    await db.insert(idea).values(
      Array.from({ length: COLUMN_LIMIT + 5 }, (_, i) => ({
        id: uuidv7(),
        workspaceId: b.ws,
        boardId: b.boardId,
        title: `Idea ${i}`,
        status: "open" as const,
      })),
    );
    const { ideas, totals } = await listIdeaColumns(b.ws, db, b.projectId, all);
    expect(ideas).toHaveLength(COLUMN_LIMIT);
    expect(totals.open).toBe(COLUMN_LIMIT + 5);
  });
});

describe("listIdeaPage", () => {
  it("gives the newest first, a page at a time, and the last page when asked past it", async () => {
    const b = await newBoard();
    for (let i = 1; i <= IDEAS_PAGE + 2; i++) {
      await add(b, { title: `Request ${i}`, status: "pending", createdAt: at(i) });
    }
    await add(b, { title: "Gone", status: "declined" });
    const list = (page?: number) => listIdeaPage(b.ws, db, b.projectId, "pending", { q: "", page });
    const one = await list();
    expect(one).toMatchObject({ matched: IDEAS_PAGE + 2, page: 1 });
    expect(one.ideas).toHaveLength(IDEAS_PAGE);
    expect(one.ideas[0]?.title).toBe(`Request ${IDEAS_PAGE + 2}`);
    const last = await list(99);
    expect(last.page).toBe(2);
    expect(titles(last.ideas)).toEqual(["Request 2", "Request 1"]);
    expect(titles((await listIdeaPage(b.ws, db, b.projectId, "declined", all)).ideas)).toEqual([
      "Gone",
    ]);
  });
});

describe("another workspace", () => {
  it("reads nothing, by project or by tag", async () => {
    const b = await newBoard();
    await add(b, { title: "Secret", status: "open", categoryId: b.tag });
    await add(b, { title: "Secret too", status: "pending", categoryId: b.tag });
    const other = await newBoard();
    const as = async (ws: WorkspaceId, projectId: string) => [
      ...(await listIdeaColumns(ws, db, projectId, { q: "", tag: b.tag })).ideas,
      ...(await listIdeaPage(ws, db, projectId, "pending", { q: "", tag: b.tag })).ideas,
    ];
    expect(await as(other.ws, b.projectId)).toEqual([]);
    expect(await as(other.ws, other.projectId)).toEqual([]);
    expect(await as(b.ws, b.projectId)).toHaveLength(2);
    expect(await countTagIdeas(b.ws, db, b.projectId)).toEqual({ [b.tag]: 2 });
    expect(await countTagIdeas(other.ws, db, b.projectId)).toEqual({});
    expect(await countTagIdeas(other.ws, db, other.projectId)).toEqual({});
    // Nothing above changed them.
    expect(await db.select().from(idea).where(eq(idea.boardId, b.boardId))).toHaveLength(2);
  });
});
