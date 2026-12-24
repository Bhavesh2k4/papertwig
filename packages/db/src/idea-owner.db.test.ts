import { importSealKey } from "@papertwig/core";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readBoardOfSlug } from "./board-build.ts";
import { addCategory, getBoard, listIdeas, openBoard, setIdeaStatus } from "./feedback.ts";
import {
  addCustomerIdea,
  addCustomerVote,
  getIdea,
  mergeIdea,
  setIdeaReply,
} from "./idea-owner.ts";
import type { Db } from "./outbox.ts";
import { createProject, type Project } from "./project.ts";
import { submitIdea } from "./public-board.ts";
import { confirmVoter, deletePendingVotes, voteAsKnown, voteByEmail } from "./public-vote.ts";
import { user } from "./schema/auth.ts";
import { idea, vote, voter } from "./schema/feedback.ts";
import { outbox } from "./schema/outbox.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { ensureWorkspace } from "./workspace.ts";

// Acorn Feedback, slice 3: the owner's tools on an idea (idea-owner.ts).

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(5))));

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
    slug: `owner-${++n}-${uuidv7().slice(-6)}`,
  });
  if (!r.ok) throw new Error(r.error);
  return r.project;
}

/** An open board with three ideas on it. */
async function board1() {
  const ws = await workspace();
  const p = await project(ws);
  const opened = await openBoard(ws, db, key, p.id);
  if (!opened.ok) throw new Error(opened.error);
  const boardId = (await getBoard(ws, db, p.id))?.id ?? "";
  const [a, b, c] = [
    await waiting(p, "Dark mode"),
    await waiting(p, "Night theme"),
    await waiting(p, "Export"),
  ];
  for (const id of [a, b, c]) await setIdeaStatus(ws, db, key, p.id, id, "open");
  return { ws, p, boardId, a, b, c };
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

let tokens = 0;

/** A vote by email, waiting for its link; the link's hash. */
async function waitingVote(db: Db, slug: string, ideaId: string, email: string) {
  const hash = `hash-${++tokens}-${uuidv7()}`;
  const r = await voteByEmail(db, key, {
    projectSlug: slug,
    ideaId,
    email,
    tokenHash: hash,
    url: "https://x.papertwig.link/feedback/verify?token=t",
    now: new Date(),
  });
  if (!r.ok) throw new Error(r.error);
  return hash;
}

/** A confirmed vote; the voter's id. A second vote waits for a newer link, so the last is aged. */
async function counted(slug: string, ideaId: string, email: string): Promise<string> {
  await db
    .update(voter)
    .set({ sentAt: new Date(Date.now() - 3600_000) })
    .where(eq(voter.emailCanonical, email));
  const hash = await waitingVote(db, slug, ideaId, email);
  const done = await confirmVoter(db, key, { projectSlug: slug, tokenHash: hash, now: new Date() });
  if (!done) throw new Error("not confirmed");
  return done.voterId;
}

async function votesOf(ideaId: string) {
  const rows = await db
    .select({ email: voter.emailCanonical, confirmedAt: vote.confirmedAt })
    .from(vote)
    .innerJoin(voter, eq(voter.id, vote.voterId))
    .where(eq(vote.ideaId, ideaId));
  return rows.map((r) => `${r.email}${r.confirmedAt ? "" : " (waiting)"}`).sort();
}

async function shown(slug: string) {
  return (await readBoardOfSlug(db, slug))?.snapshot.ideas ?? [];
}

async function verifyEmails(ws: WorkspaceId) {
  return db
    .select({ id: outbox.id })
    .from(outbox)
    .where(and(eq(outbox.workspaceId, ws), eq(outbox.topic, "board.verify_email")));
}

beforeAll(async () => {
  ({ url, drop } = await createTestDatabase());
  db = await connect();
});

afterAll(async () => {
  await Promise.all(clients.map((c) => c.end()));
  await drop();
});

describe("the official reply", () => {
  it("shows on the board with its date, is edited and removed, and queues a rebuild", async () => {
    const { ws, p, a } = await board1();
    const saved = await setIdeaReply(ws, db, key, p.id, a, "On our list for May.");
    expect(saved.ok && saved.jobIds).toHaveLength(1);
    const first = (await shown(p.slug)).find((i) => i.id === a)?.reply;
    expect(first?.text).toBe("On our list for May.");
    expect(Number.isNaN(Date.parse(first?.at ?? ""))).toBe(false);
    expect((await getIdea(ws, db, p.id, a))?.reply?.text).toBe("On our list for May.");

    await setIdeaReply(ws, db, key, p.id, a, "Shipped in June.");
    expect((await shown(p.slug)).find((i) => i.id === a)?.reply?.text).toBe("Shipped in June.");
    await setIdeaReply(ws, db, key, p.id, a, "");
    expect((await shown(p.slug)).find((i) => i.id === a)).not.toHaveProperty("reply");
    expect((await getIdea(ws, db, p.id, a))?.reply).toBeNull();
  });
});

describe("merging", () => {
  it("moves the votes, counts each voter once, and keeps a confirmed vote confirmed", async () => {
    const { ws, p, a, b } = await board1();
    await counted(p.slug, a, "both@example.test");
    await waitingVote(db, p.slug, b, "both@example.test"); // waiting on the target only
    await counted(p.slug, a, "source@example.test");
    await waitingVote(db, p.slug, a, "pending@example.test");
    await counted(p.slug, b, "target@example.test");

    const merged = await mergeIdea(ws, db, key, p.id, a, b);
    expect(merged.ok && merged.jobIds).toHaveLength(1);
    expect(await votesOf(a)).toEqual([]);
    expect(await votesOf(b)).toEqual([
      "both@example.test",
      "pending@example.test (waiting)",
      "source@example.test",
      "target@example.test",
    ]);
    const ideas = await shown(p.slug);
    expect(ideas.map((i) => i.id)).not.toContain(a);
    expect(ideas.find((i) => i.id === b)?.votes).toBe(3);

    const declined = await listIdeas(ws, db, p.id, "declined");
    expect(declined.map((i) => [i.id, i.mergedInto?.title])).toEqual([[a, "Night theme"]]);
    expect((await listIdeas(ws, db, p.id, "public")).every((i) => i.mergedInto === null)).toBe(
      true,
    );
  });

  it("never chains: ideas merged into the source move to the target", async () => {
    const { ws, p, a, b, c } = await board1();
    expect((await mergeIdea(ws, db, key, p.id, a, b)).ok).toBe(true);
    expect((await mergeIdea(ws, db, key, p.id, b, c)).ok).toBe(true);
    const rows = await db.select({ id: idea.id, into: idea.mergedIntoId }).from(idea);
    expect(rows.find((r) => r.id === a)?.into).toBe(c);
    expect(rows.find((r) => r.id === b)?.into).toBe(c);
  });

  it("merges a waiting idea into one on the board, never the other way", async () => {
    const { ws, p, a } = await board1();
    const queued = await waiting(p, "Dark theme");
    expect(await mergeIdea(ws, db, key, p.id, a, queued)).toEqual({
      ok: false,
      error: "merge_target",
    });
    expect((await mergeIdea(ws, db, key, p.id, queued, a)).ok).toBe(true);
  });

  it("refuses itself, a merged idea, and has no unmerge", async () => {
    const { ws, p, a, b, c } = await board1();
    expect(await mergeIdea(ws, db, key, p.id, a, a)).toEqual({ ok: false, error: "merge_target" });
    await mergeIdea(ws, db, key, p.id, a, b);
    expect(await mergeIdea(ws, db, key, p.id, a, c)).toEqual({ ok: false, error: "not_found" });
    expect(await mergeIdea(ws, db, key, p.id, c, a)).toEqual({ ok: false, error: "merge_target" });
    expect(await setIdeaStatus(ws, db, key, p.id, a, "open")).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await setIdeaReply(ws, db, key, p.id, a, "Hi")).toEqual({
      ok: false,
      error: "not_found",
    });
    await expect(db.update(idea).set({ status: "open" }).where(eq(idea.id, a))).rejects.toThrow();
  });

  it("at once: two merges into one idea count each voter once; crossed merges don't deadlock", async () => {
    const { ws, p, a, b, c } = await board1();
    for (const id of [a, b, c]) await counted(p.slug, id, "all@example.test");
    await counted(p.slug, a, "a@example.test");
    await counted(p.slug, b, "b@example.test");
    const [one, two] = await Promise.all([connect(), connect()]);
    const both = await Promise.all([
      mergeIdea(ws, one, key, p.id, a, c),
      mergeIdea(ws, two, key, p.id, b, c),
    ]);
    expect(both.every((r) => r.ok)).toBe(true);
    expect(await votesOf(c)).toEqual(["a@example.test", "all@example.test", "b@example.test"]);

    const next = await board1();
    const crossed = await Promise.all([
      mergeIdea(next.ws, one, key, next.p.id, next.a, next.b),
      mergeIdea(next.ws, two, key, next.p.id, next.b, next.a),
    ]);
    expect(crossed.filter((r) => r.ok)).toHaveLength(1);
  });

  it("a visitor's vote on the idea while it is merged is refused, never left on it", async () => {
    const { ws, p, a, b } = await board1();
    const voterId = await counted(p.slug, b, "late@example.test");
    const [one, two] = await Promise.all([connect(), connect()]);
    const [merged, voted] = await Promise.all([
      mergeIdea(ws, one, key, p.id, a, b),
      voteAsKnown(two, key, { projectSlug: p.slug, voterId, ideaId: a, vote: true }),
    ]);
    expect(merged.ok).toBe(true);
    expect(await votesOf(a)).toEqual([]);
    // Either the vote came first and moved, or it waited and found the idea closed.
    if (voted.ok) expect(await votesOf(b)).toEqual(["late@example.test"]);
    else expect(voted.error).toBe("closed");
  });
});

describe("adding for a customer", () => {
  it("a vote counts at once; the address gets no email and stays unconfirmed", async () => {
    const { ws, p, a } = await board1();
    const added = await addCustomerVote(ws, db, key, p.id, a, {
      email: "Cu.Stomer+x@gmail.com",
      name: "Cus",
    });
    expect(added.ok && added.jobIds).toHaveLength(1);
    expect(await votesOf(a)).toEqual(["customer@gmail.com"]);
    expect((await shown(p.slug)).find((i) => i.id === a)?.votes).toBe(1);
    expect(await verifyEmails(ws)).toEqual([]);
    const [row] = await db
      .select()
      .from(voter)
      .where(eq(voter.emailCanonical, "customer@gmail.com"));
    expect(row?.confirmedAt).toBeNull();
    expect(row?.name).toBe("Cus");
    expect((await getIdea(ws, db, p.id, a))?.voters).toMatchObject([
      { name: "Cus", email: "cu.stomer+x@gmail.com", confirmed: true },
    ]);

    expect(
      await addCustomerVote(ws, db, key, p.id, a, { email: "customer@gmail.com", name: "" }),
    ).toEqual({
      ok: false,
      error: "already_voted",
    });

    // The hourly cleanup keeps them: their vote counts.
    const old = new Date(Date.now() - 31 * 24 * 60 * 60_000);
    await db.update(voter).set({ createdAt: old }).where(eq(voter.projectId, p.id));
    await db.update(vote).set({ createdAt: old }).where(eq(vote.ideaId, a));
    await deletePendingVotes(db, new Date());
    expect(await votesOf(a)).toEqual(["customer@gmail.com"]);
  });

  it("a waiting vote now counts; an idea not on the board is refused", async () => {
    const { ws, p, a } = await board1();
    await waitingVote(db, p.slug, a, "w@example.test");
    expect(
      (await addCustomerVote(ws, db, key, p.id, a, { email: "w@example.test", name: "" })).ok,
    ).toBe(true);
    expect(await votesOf(a)).toEqual(["w@example.test"]);
    const queued = await waiting(p, "Later");
    expect(
      await addCustomerVote(ws, db, key, p.id, queued, { email: "x@example.test", name: "" }),
    ).toEqual({
      ok: false,
      error: "not_found",
    });
  });

  it("an idea goes straight onto the board, with its author's vote and no email", async () => {
    const { ws, p, boardId } = await board1();
    await addCategory(ws, db, key, p.id, "Mobile");
    const category = (await getBoard(ws, db, p.id))?.categories[0]?.id ?? null;
    const other = await board1();
    await addCategory(other.ws, db, key, other.p.id, "Web");
    const foreign = (await getBoard(other.ws, db, other.p.id))?.categories[0]?.id ?? null;

    const added = await addCustomerIdea(ws, db, key, p.id, {
      title: "Offline mode",
      details: "On the train",
      categoryId: category,
      email: "rider@example.test",
      name: "Rider",
    });
    if (!added.ok) throw new Error(added.error);
    const onBoard = (await shown(p.slug)).find((i) => i.id === added.ideaId);
    expect(onBoard).toMatchObject({
      status: "open",
      author: "Rider",
      votes: 1,
      categoryId: category,
    });
    expect(await verifyEmails(ws)).toEqual([]);

    const dropped = await addCustomerIdea(ws, db, key, p.id, {
      title: "Widgets",
      details: "",
      categoryId: foreign,
      email: "rider@example.test",
      name: "",
    });
    if (!dropped.ok) throw new Error(dropped.error);
    const [row] = await db.select().from(idea).where(eq(idea.id, dropped.ideaId));
    expect(row).toMatchObject({ boardId, categoryId: null });
  });
});

describe("workspace isolation", () => {
  it("workspace B can't read or change A's ideas with these tools", async () => {
    const a = await board1();
    const b = await board1();
    expect(await getIdea(b.ws, db, a.p.id, a.a)).toBeNull();
    expect(await getIdea(b.ws, db, b.p.id, a.a)).toBeNull();
    expect(await setIdeaReply(b.ws, db, key, a.p.id, a.a, "Hi")).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(await mergeIdea(b.ws, db, key, b.p.id, b.a, a.a)).toEqual({
      ok: false,
      error: "merge_target",
    });
    expect(await mergeIdea(b.ws, db, key, b.p.id, a.a, b.a)).toEqual({
      ok: false,
      error: "not_found",
    });
    expect(
      await addCustomerVote(b.ws, db, key, a.p.id, a.a, { email: "x@example.test", name: "" }),
    ).toEqual({ ok: false, error: "not_found" });
    expect(
      await addCustomerIdea(b.ws, db, key, a.p.id, {
        title: "Sneaky",
        details: "",
        categoryId: null,
        email: "x@example.test",
        name: "",
      }),
    ).toEqual({ ok: false, error: "not_found" });
    expect(await votesOf(a.a)).toEqual([]);
    const [row] = await db.select().from(idea).where(eq(idea.id, a.a));
    expect(row).toMatchObject({ status: "open", mergedIntoId: null, officialReply: null });
  });

  it("the database refuses a merge pointing into another workspace", async () => {
    const a = await board1();
    const b = await board1();
    await expect(
      db.update(idea).set({ status: "declined", mergedIntoId: a.a }).where(eq(idea.id, b.a)),
    ).rejects.toThrow();
  });
});
