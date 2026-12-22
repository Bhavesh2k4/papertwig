import { BoardDeletePayload, BoardSnapshotPayload, importSealKey, unseal } from "@papertwig/core";
import { and, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readBoardOfSlug, takeBoardForSnapshot } from "./board-build.ts";
import {
  addCategory,
  getBoard,
  ideaCounts,
  listIdeas,
  openBoard,
  removeCategory,
  renameCategory,
  saveBoardSettings,
  setIdeaStatus,
} from "./feedback.ts";
import type { Db } from "./outbox.ts";
import { createProject, deleteProject, type Project } from "./project.ts";
import { queueAccountBoards, queueBoardRebuild, submitIdea } from "./public-board.ts";
import { member, organization, user } from "./schema/auth.ts";
import { board, idea, ideaCategory, voter } from "./schema/feedback.ts";
import { outbox } from "./schema/outbox.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { ensureWorkspace } from "./workspace.ts";
import { deleteWorkspace } from "./workspace-data.ts";

// Acorn Feedback, slice 1a: the dashboard's repository (tenant) and the board seen from
// the pages and jobs Workers (public-board.ts).

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(7))));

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

async function workspace(): Promise<{ ws: WorkspaceId; userId: string }> {
  const id = uuidv7();
  await db
    .insert(user)
    .values({ id, name: "Test", email: `${id}@example.test`, emailVerified: true });
  return { ws: (await ensureWorkspace(db, id)).id, userId: id };
}

async function project(ws: WorkspaceId, name = "Acme"): Promise<Project> {
  const r = await createProject(ws, db, "pro", { name, slug: `fb-${++n}-${uuidv7().slice(-6)}` });
  if (!r.ok) throw new Error(r.error);
  return r.project;
}

/** A workspace with an open board on its first project. */
async function opened() {
  const { ws, userId } = await workspace();
  const p = await project(ws);
  const r = await openBoard(ws, db, key, p.id);
  if (!r.ok) throw new Error(r.error);
  return { ws, userId, p, jobIds: r.jobIds };
}

async function jobs(ids: string[]) {
  if (ids.length === 0) return [];
  return db.select().from(outbox).where(inArray(outbox.id, ids));
}

/** Marks the board's job as done, as the jobs Worker does before the next change. */
async function built(boardId: string) {
  await db.transaction((tx) => takeBoardForSnapshot(tx, boardId));
}

const visitor = (over: Partial<Parameters<typeof submitIdea>[3]> = {}) => ({
  title: "Dark mode",
  details: "Please",
  categoryId: null,
  name: "",
  email: "a.na+fb@gmail.com",
  ...over,
});

beforeAll(async () => {
  ({ url, drop } = await createTestDatabase());
  db = await connect();
});

afterAll(async () => {
  await Promise.all(clients.map((c) => c.end()));
  await drop();
});

describe("opening a board and its settings", () => {
  it("opens once per project, queues one rebuild, and closes without losing anything", async () => {
    const { ws, p, jobIds } = await opened();
    const b = await getBoard(ws, db, p.id);
    expect(b).toMatchObject({ enabled: true, allowNewIdeas: true, categories: [] });
    const [job] = await jobs(jobIds);
    expect(job?.topic).toBe("board.snapshot");
    expect(job?.workspaceId).toBe(ws);
    expect(
      BoardSnapshotPayload.parse(await unseal(key, job?.id ?? "", job?.payload ?? "")),
    ).toEqual({ boardId: b?.id });

    // An owner's change shows at once: it adds a job even while one waits (such as a vote's,
    // which is delayed). Visitors' rebuilds wait for it instead (public-vote.db.test.ts).
    const closed = await saveBoardSettings(ws, db, key, p.id, {
      enabled: false,
      allowNewIdeas: false,
    });
    expect(closed.ok && closed.jobIds.length).toBe(1);
    await built(b?.id ?? "");
    const again = await openBoard(ws, db, key, p.id);
    expect(again.ok && again.jobIds.length).toBe(1);
    expect(await getBoard(ws, db, p.id)).toMatchObject({ id: b?.id, enabled: true });
  });

  it("queues again when the waiting job looks lost (10 minutes)", async () => {
    const { ws, p } = await opened();
    await db
      .update(board)
      .set({ snapshotQueuedAt: new Date(Date.now() - 11 * 60_000) })
      .where(eq(board.projectId, p.id));
    const r = await saveBoardSettings(ws, db, key, p.id, { enabled: true, allowNewIdeas: false });
    expect(r.ok && r.jobIds.length).toBe(1);
  });

  it("adds, renames and removes categories, unique by name whatever the case", async () => {
    const { ws, p } = await opened();
    expect((await addCategory(ws, db, key, p.id, "Bugs")).ok).toBe(true);
    expect((await addCategory(ws, db, key, p.id, "Integrations")).ok).toBe(true);
    expect(await addCategory(ws, db, key, p.id, "bugs")).toEqual({
      ok: false,
      error: "name_taken",
    });
    const [bugs, integrations] = (await getBoard(ws, db, p.id))?.categories ?? [];
    expect([bugs?.name, integrations?.name]).toEqual(["Bugs", "Integrations"]);
    expect(await renameCategory(ws, db, key, p.id, bugs?.id ?? "", "INTEGRATIONS")).toEqual({
      ok: false,
      error: "name_taken",
    });
    expect((await renameCategory(ws, db, key, p.id, bugs?.id ?? "", "bugs")).ok).toBe(true);
    expect((await removeCategory(ws, db, key, p.id, integrations?.id ?? "")).ok).toBe(true);
    expect((await getBoard(ws, db, p.id))?.categories.map((c) => c.name)).toEqual(["bugs"]);
  });

  it("allows 20 categories", async () => {
    const { ws, p } = await opened();
    for (let i = 0; i < 20; i++) {
      expect((await addCategory(ws, db, key, p.id, `C${i}`)).ok).toBe(true);
    }
    expect(await addCategory(ws, db, key, p.id, "One more")).toEqual({
      ok: false,
      error: "too_many",
    });
  });
});

describe("a visitor's idea", () => {
  it("waits for approval, never on the board, with one voter per inbox", async () => {
    const { ws, p } = await opened();
    await addCategory(ws, db, key, p.id, "Bugs");
    const cat = (await getBoard(ws, db, p.id))?.categories[0];
    expect(
      await submitIdea(db, key, p.slug, visitor({ name: "Ana", categoryId: cat?.id ?? null })),
    ).toMatchObject({ ok: true });
    // The same inbox written another way, with no name: the name kept stays.
    expect(
      await submitIdea(db, key, p.slug, visitor({ email: "an.a@gmail.com", title: "Export" })),
    ).toMatchObject({ ok: true });

    const voters = await db.select().from(voter).where(eq(voter.projectId, p.id));
    expect(voters).toHaveLength(1);
    expect(voters[0]).toMatchObject({
      workspaceId: ws,
      emailNormalised: "a.na+fb@gmail.com",
      emailCanonical: "ana@gmail.com",
      name: "Ana",
      confirmedAt: null,
    });
    const waiting = await listIdeas(ws, db, p.id, "pending");
    expect(waiting.map((i) => [i.title, i.authorName, i.authorEmail, i.categoryName])).toEqual([
      ["Export", "Ana", "a.na+fb@gmail.com", null],
      ["Dark mode", "Ana", "a.na+fb@gmail.com", "Bugs"],
    ]);
    expect(await ideaCounts(ws, db, p.id)).toEqual({ pending: 2, public: 0, declined: 0 });

    const read = await readBoardOfSlug(db, p.slug);
    expect(read?.snapshot.ideas).toEqual([]);
  });

  it("drops another board's category", async () => {
    const one = await opened();
    const two = await opened();
    await addCategory(two.ws, db, key, two.p.id, "Theirs");
    const theirs = (await getBoard(two.ws, db, two.p.id))?.categories[0]?.id ?? null;
    await submitIdea(db, key, one.p.slug, visitor({ categoryId: theirs }));
    const [row] = await db
      .select({ categoryId: idea.categoryId })
      .from(idea)
      .where(eq(idea.workspaceId, one.ws));
    expect(row?.categoryId).toBeNull();
  });

  it("is refused by a board that is closed, not taking ideas, locked or missing", async () => {
    const { ws, p } = await opened();
    await saveBoardSettings(ws, db, key, p.id, { enabled: true, allowNewIdeas: false });
    expect(await submitIdea(db, key, p.slug, visitor())).toEqual({ ok: false, error: "closed" });
    await saveBoardSettings(ws, db, key, p.id, { enabled: false, allowNewIdeas: true });
    expect(await submitIdea(db, key, p.slug, visitor())).toEqual({ ok: false, error: "closed" });

    // Free allows one project: the second is locked.
    const second = await project(ws, "Second");
    await openBoard(ws, db, key, second.id);
    expect(await submitIdea(db, key, second.slug, visitor())).toEqual({
      ok: false,
      error: "closed",
    });
    expect((await readBoardOfSlug(db, second.slug))?.snapshot.state).toBe("locked");

    const none = await project((await workspace()).ws);
    expect(await submitIdea(db, key, none.slug, visitor())).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await submitIdea(db, key, "no-such-project", visitor())).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await db.select().from(idea).where(eq(idea.workspaceId, ws))).toEqual([]);
  });
});

describe("approving and the board's copy", () => {
  it("shows approved ideas only, with a name or none and never an email", async () => {
    const { ws, p } = await opened();
    await addCategory(ws, db, key, p.id, "Bugs");
    const cat = (await getBoard(ws, db, p.id))?.categories[0];
    await submitIdea(db, key, p.slug, visitor({ name: "Ana", categoryId: cat?.id ?? null }));
    await submitIdea(db, key, p.slug, visitor({ title: "Waiting", email: "b@example.test" }));
    await submitIdea(db, key, p.slug, visitor({ title: "No", email: "c@example.test" }));
    const [no, waiting, dark] = await listIdeas(ws, db, p.id, "pending");
    expect([no?.title, waiting?.title, dark?.title]).toEqual(["No", "Waiting", "Dark mode"]);
    expect((await setIdeaStatus(ws, db, key, p.id, dark?.id ?? "", "open")).ok).toBe(true);
    expect((await setIdeaStatus(ws, db, key, p.id, no?.id ?? "", "declined")).ok).toBe(true);
    expect(await ideaCounts(ws, db, p.id)).toEqual({ pending: 1, public: 1, declined: 1 });

    const b = await getBoard(ws, db, p.id);
    const built = await db.transaction((tx) => takeBoardForSnapshot(tx, b?.id ?? ""));
    expect(built?.projectSlug).toBe(p.slug);
    expect(built?.snapshot).toMatchObject({
      v: 3,
      state: "open",
      projectName: "Acme",
      allowNewIdeas: true,
      badge: true, // Free
      categories: [{ id: cat?.id, name: "Bugs" }],
      ideas: [
        {
          id: dark?.id,
          title: "Dark mode",
          details: "Please",
          categoryId: cat?.id,
          author: "Ana",
          status: "open",
          votes: 0,
        },
      ],
    });
    expect(JSON.stringify(built?.snapshot)).not.toContain("@");
    const [row] = await db
      .select()
      .from(board)
      .where(eq(board.id, b?.id ?? ""));
    expect(row?.snapshotQueuedAt).toBeNull();

    // A removed category leaves its ideas on the board without one.
    await removeCategory(ws, db, key, p.id, cat?.id ?? "");
    const after = await readBoardOfSlug(db, p.slug);
    expect(after?.snapshot.ideas[0]).toMatchObject({ id: dark?.id, categoryId: null });
  });

  it("a closed board's copy shows nothing", async () => {
    const { ws, p } = await opened();
    await submitIdea(db, key, p.slug, visitor());
    const [i] = await listIdeas(ws, db, p.id, "pending");
    await setIdeaStatus(ws, db, key, p.id, i?.id ?? "", "open");
    await saveBoardSettings(ws, db, key, p.id, { enabled: false, allowNewIdeas: true });
    expect((await readBoardOfSlug(db, p.slug))?.snapshot).toMatchObject({
      state: "off",
      ideas: [],
      categories: [],
    });
  });

  it("a rebuild on a missing copy is queued once while one waits", async () => {
    const { p } = await opened();
    const id = (await readBoardOfSlug(db, p.slug))?.boardId ?? "";
    expect(await queueBoardRebuild(db, key, id)).toEqual([]); // opening queued one
    await built(id);
    expect(await queueBoardRebuild(db, key, id)).toHaveLength(1);
    expect(await queueBoardRebuild(db, key, id)).toEqual([]);
  });
});

describe("deleting and the account", () => {
  it("a project's delete removes its board's copy and rebuilds the account's others", async () => {
    const { ws, p } = await opened();
    const other = await project(ws, "Other");
    await openBoard(ws, db, key, other.id);
    const otherBoard = (await getBoard(ws, db, other.id))?.id ?? "";
    await built(otherBoard);
    const r = await deleteProject(ws, db, key, p.id);
    if (!r.ok) throw new Error(r.error);
    const queued = await jobs(r.jobIds);
    const del = queued.find((j) => j.topic === "board.delete");
    expect(BoardDeletePayload.parse(await unseal(key, del?.id ?? "", del?.payload ?? ""))).toEqual({
      projectSlugs: [p.slug],
    });
    const snap = queued.find((j) => j.topic === "board.snapshot");
    expect(
      BoardSnapshotPayload.parse(await unseal(key, snap?.id ?? "", snap?.payload ?? "")),
    ).toEqual({ boardId: otherBoard });
    expect(await db.select().from(board).where(eq(board.projectId, p.id))).toEqual([]);
  });

  it("a workspace's delete removes its boards' copies and rebuilds the owner's others", async () => {
    const first = await opened();
    // A second workspace of the same owner (as account.db.test.ts makes one).
    const ws2 = uuidv7() as WorkspaceId;
    const now = new Date();
    await db.insert(organization).values({ id: ws2, name: "Second", slug: ws2, createdAt: now });
    await db.insert(member).values({
      id: uuidv7(),
      organizationId: ws2,
      userId: first.userId,
      role: "owner",
      createdAt: now,
    });
    const p2 = await project(ws2);
    await openBoard(ws2, db, key, p2.id);
    const kept = (await getBoard(first.ws, db, first.p.id))?.id ?? "";
    await built(kept);
    const r = await deleteWorkspace(ws2, db, key);
    if (!r.ok) throw new Error(r.error);
    const queued = await jobs(r.jobIds);
    const del = queued.find((j) => j.topic === "board.delete");
    expect(BoardDeletePayload.parse(await unseal(key, del?.id ?? "", del?.payload ?? ""))).toEqual({
      projectSlugs: [p2.slug],
    });
    const snap = queued.find((j) => j.topic === "board.snapshot");
    expect(snap?.workspaceId).toBe(first.ws);
  });

  it("a plan saved rebuilds every board the person owns", async () => {
    const { userId, p, ws } = await opened();
    const id = (await getBoard(ws, db, p.id))?.id ?? "";
    await built(id);
    const ids = await db.transaction((tx) => queueAccountBoards(tx, key, { userId }));
    const [job] = await jobs(ids);
    expect(job?.workspaceId).toBe(ws);
  });
});

describe("workspace isolation", () => {
  it("workspace B can't read or change A's board, categories or ideas", async () => {
    const a = await opened();
    const { ws: wsB } = await workspace();
    await addCategory(a.ws, db, key, a.p.id, "Bugs");
    await submitIdea(db, key, a.p.slug, visitor());
    const catId = (await getBoard(a.ws, db, a.p.id))?.categories[0]?.id ?? "";
    const ideaId = (await listIdeas(a.ws, db, a.p.id, "pending"))[0]?.id ?? "";

    expect(await getBoard(wsB, db, a.p.id)).toBeNull();
    expect(await listIdeas(wsB, db, a.p.id, "pending")).toEqual([]);
    expect(await ideaCounts(wsB, db, a.p.id)).toEqual({ pending: 0, public: 0, declined: 0 });
    const notFound = { ok: false, error: "not_found" };
    expect(await openBoard(wsB, db, key, a.p.id)).toEqual(notFound);
    expect(
      await saveBoardSettings(wsB, db, key, a.p.id, { enabled: false, allowNewIdeas: false }),
    ).toEqual(notFound);
    expect(await addCategory(wsB, db, key, a.p.id, "Mine")).toEqual(notFound);
    expect(await renameCategory(wsB, db, key, a.p.id, catId, "Mine")).toEqual(notFound);
    expect(await removeCategory(wsB, db, key, a.p.id, catId)).toEqual(notFound);
    expect(await setIdeaStatus(wsB, db, key, a.p.id, ideaId, "open")).toEqual(notFound);

    // B's own project id with A's idea or category: still not found.
    const pB = await project(wsB);
    await openBoard(wsB, db, key, pB.id);
    expect(await setIdeaStatus(wsB, db, key, pB.id, ideaId, "open")).toEqual(notFound);
    expect(await removeCategory(wsB, db, key, pB.id, catId)).toEqual(notFound);
    // And A's own ids under A's other project.
    const pA2 = await project(a.ws, "Two");
    await openBoard(a.ws, db, key, pA2.id);
    expect(await setIdeaStatus(a.ws, db, key, pA2.id, ideaId, "open")).toEqual(notFound);

    expect(await getBoard(a.ws, db, a.p.id)).toMatchObject({
      enabled: true,
      categories: [{ id: catId, name: "Bugs" }],
    });
    const [row] = await db.select().from(idea).where(eq(idea.id, ideaId));
    expect(row?.status).toBe("pending");
    expect(await db.select().from(ideaCategory).where(eq(ideaCategory.workspaceId, wsB))).toEqual(
      [],
    );
    expect(
      await db
        .select()
        .from(voter)
        .where(and(eq(voter.workspaceId, wsB))),
    ).toEqual([]);
  });

  it("the database refuses a row that points into another workspace", async () => {
    const a = await opened();
    const b = await opened();
    const boardA = (await getBoard(a.ws, db, a.p.id))?.id ?? "";
    await expect(
      db.insert(idea).values({ id: uuidv7(), workspaceId: b.ws, boardId: boardA, title: "x" }),
    ).rejects.toThrow();
    await expect(
      db
        .insert(ideaCategory)
        .values({ id: uuidv7(), workspaceId: b.ws, boardId: boardA, name: "x", position: 0 }),
    ).rejects.toThrow();
    await expect(
      db.insert(voter).values({
        id: uuidv7(),
        workspaceId: b.ws,
        projectId: a.p.id,
        emailNormalised: "x@example.test",
        emailCanonical: "x@example.test",
      }),
    ).rejects.toThrow();
  });
});
