import { BoardVerifyPayload, importSealKey, unseal } from "@papertwig/core";
import { and, eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readBoardOfSlug, takeBoardForSnapshot } from "./board-build.ts";
import { getBoard, listIdeas, openBoard, saveBoardSettings, setIdeaStatus } from "./feedback.ts";
import type { Db } from "./outbox.ts";
import { createProject, type Project } from "./project.ts";
import { submitIdea } from "./public-board.ts";
import {
  confirmVoter,
  deletePendingVotes,
  voteAsKnown,
  voteByEmail,
  voterByProvedEmail,
} from "./public-vote.ts";
import { user } from "./schema/auth.ts";
import { board, idea, vote, voter } from "./schema/feedback.ts";
import { outbox } from "./schema/outbox.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { ensureWorkspace } from "./workspace.ts";

// Acorn Feedback, slice 1b: votes from the pages Worker and the jobs Worker's cleanup.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(9))));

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
    slug: `vote-${++n}-${uuidv7().slice(-6)}`,
  });
  if (!r.ok) throw new Error(r.error);
  return r.project;
}

/** An open board with one approved idea and one waiting for approval. */
async function board1() {
  const ws = await workspace();
  const p = await project(ws);
  const opened = await openBoard(ws, db, key, p.id);
  if (!opened.ok) throw new Error(opened.error);
  const boardId = (await getBoard(ws, db, p.id))?.id ?? "";
  const idea1 = await approved(ws, p, "Dark mode");
  const pending = await submitIdea(db, key, p.slug, {
    title: "Later",
    details: "",
    categoryId: null,
    name: "",
    email: "author@example.test",
  });
  if (!pending.ok) throw new Error(pending.error);
  await taken(boardId);
  return { ws, p, boardId, idea: idea1, pendingIdea: pending.ideaId };
}

async function approved(ws: WorkspaceId, p: Project, title: string): Promise<string> {
  const r = await submitIdea(db, key, p.slug, {
    title,
    details: "",
    categoryId: null,
    name: "",
    email: "author@example.test",
  });
  if (!r.ok) throw new Error(r.error);
  await setIdeaStatus(ws, db, key, p.id, r.ideaId, "open");
  return r.ideaId;
}

/** The board's waiting job has started, as the jobs Worker does. */
async function taken(boardId: string) {
  await db.transaction((tx) => takeBoardForSnapshot(tx, boardId));
}

const now = () => new Date();
let tokens = 0;
const tokenHash = () => `hash-${++tokens}-${uuidv7()}`;

function byEmail(slug: string, ideaId: string, email: string, hash = tokenHash(), at = now()) {
  return voteByEmail(db, key, {
    projectSlug: slug,
    ideaId,
    email,
    tokenHash: hash,
    url: `https://${slug}.papertwig.link/feedback/verify?token=t`,
    now: at,
  });
}

/** A voter confirmed by their link; their id. */
async function confirmed(slug: string, ideaId: string, email: string): Promise<string> {
  const hash = tokenHash();
  await byEmail(slug, ideaId, email, hash);
  const done = await confirmVoter(db, key, { projectSlug: slug, tokenHash: hash, now: now() });
  if (!done) throw new Error("not confirmed");
  return done.voterId;
}

async function votesOf(ideaId: string) {
  return db.select().from(vote).where(eq(vote.ideaId, ideaId));
}

/** The idea's votes and the project's voters as they'd be `days` later: links sent then. */
async function aged(projectId: string, ideaId: string, days: number) {
  const old = new Date(Date.now() - days * 24 * 60 * 60_000);
  await db.update(vote).set({ createdAt: old }).where(eq(vote.ideaId, ideaId));
  await db
    .update(voter)
    .set({
      createdAt: old,
      sentAt: sql`case when ${voter.sentAt} is not null then ${old}::timestamptz end`,
    })
    .where(eq(voter.projectId, projectId));
}

async function shownVotes(slug: string, ideaId: string) {
  const built = await readBoardOfSlug(db, slug);
  return built?.snapshot.ideas.find((i) => i.id === ideaId)?.votes;
}

beforeAll(async () => {
  ({ url, drop } = await createTestDatabase());
  db = await connect();
});

afterAll(async () => {
  await Promise.all(clients.map((c) => c.end()));
  await drop();
});

describe("a vote by email", () => {
  it("waits for its link; one voter per inbox; a new link at most every 10 minutes", async () => {
    const { p, idea: ideaId } = await board1();
    const first = await byEmail(p.slug, ideaId, "A.na+votes@gmail.com");
    expect(first).toMatchObject({ ok: true, state: "check_email" });
    const [job] = await db
      .select()
      .from(outbox)
      .where(eq(outbox.id, first.ok && first.state === "check_email" ? first.jobId : ""));
    expect(job?.topic).toBe("board.verify_email");
    expect(BoardVerifyPayload.parse(await unseal(key, job?.id ?? "", job?.payload ?? ""))).toEqual({
      email: "a.na+votes@gmail.com",
      url: `https://${p.slug}.papertwig.link/feedback/verify?token=t`,
      kind: "vote",
      projectName: "Acme",
    });

    // The same inbox typed another way: the same voter, no second email yet, still one vote.
    expect(await byEmail(p.slug, ideaId, "ana@gmail.com")).toEqual({
      ok: true,
      state: "sent_already",
    });
    const voters = await db.select().from(voter).where(eq(voter.projectId, p.id));
    expect(voters.filter((v) => v.emailCanonical === "ana@gmail.com")).toHaveLength(1);
    const rows = await votesOf(ideaId);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.confirmedAt).toBeNull();
    expect(await shownVotes(p.slug, ideaId)).toBe(0);

    // Ten minutes on, a new link replaces the old one.
    const later = new Date(Date.now() + 10 * 60_000);
    expect(await byEmail(p.slug, ideaId, "ana@gmail.com", tokenHash(), later)).toMatchObject({
      state: "check_email",
    });
  });

  it("is refused for an idea not on the board, a closed board or an unknown project", async () => {
    const { ws, p, idea: ideaId, pendingIdea } = await board1();
    expect(await byEmail(p.slug, pendingIdea, "x@example.test")).toEqual({
      ok: false,
      error: "closed",
    });
    expect(await byEmail(p.slug, uuidv7(), "x@example.test")).toEqual({
      ok: false,
      error: "closed",
    });
    expect(await byEmail("no-such-project", ideaId, "x@example.test")).toEqual({
      ok: false,
      error: "not_found",
    });
    await saveBoardSettings(ws, db, key, p.id, { enabled: false, allowNewIdeas: true });
    expect(await byEmail(p.slug, ideaId, "x@example.test")).toEqual({
      ok: false,
      error: "closed",
    });
    expect(await votesOf(ideaId)).toHaveLength(0);
  });
});

describe("the emailed link", () => {
  it("confirms the voter and their waiting votes once, on its own project only", async () => {
    const { ws, p, boardId, idea: ideaId } = await board1();
    const other = await approved(ws, p, "Exports");
    await taken(boardId);
    const hash = tokenHash();
    await byEmail(p.slug, ideaId, "b@example.test", hash);
    await byEmail(p.slug, other, "b@example.test"); // sent_already: waits for the same link

    const elsewhere = await board1();
    expect(
      await confirmVoter(db, key, { projectSlug: elsewhere.p.slug, tokenHash: hash, now: now() }),
    ).toBeNull();

    const done = await confirmVoter(db, key, { projectSlug: p.slug, tokenHash: hash, now: now() });
    expect(done?.jobIds).toHaveLength(1);
    expect((await votesOf(ideaId))[0]?.confirmedAt).not.toBeNull();
    expect((await votesOf(other))[0]?.confirmedAt).not.toBeNull();
    expect(await shownVotes(p.slug, ideaId)).toBe(1);
    expect(await shownVotes(p.slug, other)).toBe(1);
    expect((await listIdeas(ws, db, p.id, "public")).map((i) => i.votes)).toEqual([1, 1]);
  });

  it("works again until it expires: a second press, a second browser, a later vote", async () => {
    const { ws, p, boardId, idea: ideaId } = await board1();
    const other = await approved(ws, p, "Exports");
    const hash = tokenHash();
    const open = () => confirmVoter(db, key, { projectSlug: p.slug, tokenHash: hash, now: now() });
    await byEmail(p.slug, ideaId, "twice@example.test", hash);
    await taken(boardId);
    // The page posting by itself and a press of its button, at once.
    const [a, b] = await Promise.all([open(), open()]);
    expect(a?.voterId).toBeDefined();
    expect(b?.voterId).toBe(a?.voterId);
    // It counted once, so one of them rebuilds the board.
    expect([a?.jobIds.length, b?.jobIds.length].sort()).toEqual([0, 1]);
    expect(await shownVotes(p.slug, ideaId)).toBe(1);

    // Voting from a browser not remembered: no second email, and the same link confirms it.
    expect(await byEmail(p.slug, other, "twice@example.test")).toMatchObject({
      state: "sent_already",
    });
    expect((await votesOf(other))[0]?.confirmedAt).toBeNull();
    expect((await open())?.voterId).toBe(a?.voterId);
    expect((await votesOf(other))[0]?.confirmedAt).not.toBeNull();
  });

  it("stops working after 7 days, or once a newer link replaced it", async () => {
    const { p, idea: ideaId } = await board1();
    const old = tokenHash();
    await byEmail(p.slug, ideaId, "c@example.test", old);
    const eightDays = new Date(Date.now() + 8 * 24 * 60 * 60_000);
    expect(
      await confirmVoter(db, key, { projectSlug: p.slug, tokenHash: old, now: eightDays }),
    ).toBeNull();
    await byEmail(
      p.slug,
      ideaId,
      "c@example.test",
      tokenHash(),
      new Date(Date.now() + 11 * 60_000),
    );
    expect(
      await confirmVoter(db, key, { projectSlug: p.slug, tokenHash: old, now: now() }),
    ).toBeNull();
  });
});

describe("a vote from a remembered browser", () => {
  it("counts at once, once, and is taken back", async () => {
    const { p, boardId, idea: ideaId } = await board1();
    const voterId = await confirmed(p.slug, ideaId, "d@example.test");
    await taken(boardId);
    await db.delete(vote).where(eq(vote.ideaId, ideaId));

    const input = { projectSlug: p.slug, voterId, ideaId, vote: true };
    const counted = await voteAsKnown(db, key, input);
    expect(counted).toMatchObject({ ok: true, state: "counted" });
    expect(counted.ok && counted.jobIds).toHaveLength(1);
    // Again: nothing changes, so no rebuild.
    expect(await voteAsKnown(db, key, input)).toEqual({ ok: true, state: "counted", jobIds: [] });
    expect(await shownVotes(p.slug, ideaId)).toBe(1);

    expect(await voteAsKnown(db, key, { ...input, vote: false })).toMatchObject({
      ok: true,
      state: "removed",
    });
    expect(await votesOf(ideaId)).toHaveLength(0);
    expect(await voteAsKnown(db, key, { ...input, vote: false })).toEqual({
      ok: true,
      state: "removed",
      jobIds: [],
    });
  });

  it("a burst of votes queues one rebuild while it waits", async () => {
    const { p, boardId, idea: ideaId } = await board1();
    const a = await confirmed(p.slug, ideaId, "e1@example.test");
    const b = await confirmed(p.slug, ideaId, "e2@example.test");
    await taken(boardId);
    await db.delete(vote).where(eq(vote.ideaId, ideaId));
    const first = await voteAsKnown(db, key, {
      projectSlug: p.slug,
      voterId: a,
      ideaId,
      vote: true,
    });
    const second = await voteAsKnown(db, key, {
      projectSlug: p.slug,
      voterId: b,
      ideaId,
      vote: true,
    });
    expect(first.ok && first.jobIds).toHaveLength(1);
    expect(second.ok && second.jobIds).toEqual([]);
  });

  it("refuses an unconfirmed voter or another project's; an idea not public", async () => {
    const { p, idea: ideaId, pendingIdea } = await board1();
    await byEmail(p.slug, ideaId, "f@example.test");
    const [waiting] = await db
      .select()
      .from(voter)
      .where(and(eq(voter.projectId, p.id), eq(voter.emailCanonical, "f@example.test")));
    const input = { projectSlug: p.slug, voterId: waiting?.id ?? "", ideaId, vote: true };
    expect(await voteAsKnown(db, key, input)).toEqual({ ok: false, error: "unknown_voter" });

    const elsewhere = await board1();
    const theirs = await confirmed(elsewhere.p.slug, elsewhere.idea, "f@example.test");
    expect(await voteAsKnown(db, key, { ...input, voterId: theirs })).toEqual({
      ok: false,
      error: "unknown_voter",
    });

    const mine = await confirmed(p.slug, ideaId, "g@example.test");
    expect(await voteAsKnown(db, key, { ...input, voterId: mine, ideaId: pendingIdea })).toEqual({
      ok: false,
      error: "closed",
    });
  });

  it("each vote from a browser not remembered waits for a new link, even for a confirmed voter", async () => {
    const { ws, p, boardId, idea: ideaId } = await board1();
    const other = await approved(ws, p, "Search");
    await taken(boardId);
    await confirmed(p.slug, ideaId, "h@example.test");
    // Someone else types the same address elsewhere: the vote waits for the inbox's link.
    const later = new Date(Date.now() + 11 * 60_000);
    expect(await byEmail(p.slug, other, "h@example.test", tokenHash(), later)).toMatchObject({
      state: "check_email",
    });
    expect((await votesOf(other))[0]?.confirmedAt).toBeNull();
    expect(await shownVotes(p.slug, other)).toBe(0);
  });
});

describe("trending", () => {
  it("the copy holds each idea's votes per day for the last 7 days, today first", async () => {
    const { ws, p, idea: ideaId } = await board1();
    const quiet = await approved(ws, p, "Quiet");
    const a = await confirmed(p.slug, ideaId, "t1@example.test");
    await confirmed(p.slug, ideaId, "t2@example.test");
    const c = await confirmed(p.slug, ideaId, "t3@example.test");
    const day = 24 * 60 * 60_000;
    await db
      .update(vote)
      .set({ confirmedAt: new Date(Date.now() - 3 * day) })
      .where(and(eq(vote.ideaId, ideaId), eq(vote.voterId, a)));
    await db
      .update(vote)
      .set({ confirmedAt: new Date(Date.now() - 10 * day) })
      .where(and(eq(vote.ideaId, ideaId), eq(vote.voterId, c)));

    const built = await readBoardOfSlug(db, p.slug);
    const shown = built?.snapshot.ideas.find((i) => i.id === ideaId);
    expect(shown?.votes).toBe(3);
    expect(shown?.recent).toEqual([1, 0, 0, 1, 0, 0, 0]);
    expect(built?.snapshot.ideas.find((i) => i.id === quiet)).not.toHaveProperty("recent");
  });
});

describe("concurrent votes", () => {
  it("keep one vote per voter per idea, from a remembered browser or by email", async () => {
    const { p, idea: ideaId } = await board1();
    const voterId = await confirmed(p.slug, ideaId, "i@example.test");
    await db.delete(vote).where(eq(vote.ideaId, ideaId));
    const conns = await Promise.all(Array.from({ length: 6 }, () => connect()));
    const known = await Promise.all(
      conns.map((c) => voteAsKnown(c, key, { projectSlug: p.slug, voterId, ideaId, vote: true })),
    );
    expect(known.every((r) => r.ok)).toBe(true);
    expect(await votesOf(ideaId)).toHaveLength(1);

    const byMail = await Promise.allSettled(
      conns.map((c) =>
        voteByEmail(c, key, {
          projectSlug: p.slug,
          ideaId,
          email: "j@example.test",
          tokenHash: tokenHash(),
          url: "https://x.papertwig.link/feedback/verify?token=t",
          now: now(),
        }),
      ),
    );
    expect(byMail.every((r) => r.status === "fulfilled")).toBe(true);
    const js = await db
      .select()
      .from(voter)
      .where(and(eq(voter.projectId, p.id), eq(voter.emailCanonical, "j@example.test")));
    expect(js).toHaveLength(1);
    expect(await votesOf(ideaId)).toHaveLength(2);
  });
});

describe("the hourly cleanup", () => {
  it("deletes votes and voters left unconfirmed for 30 days, and nothing else", async () => {
    const { p, idea: ideaId } = await board1();
    const keptVoter = await confirmed(p.slug, ideaId, "k@example.test");
    await byEmail(p.slug, ideaId, "l@example.test");
    await aged(p.id, ideaId, 31);

    const cleared = await deletePendingVotes(db, now());
    expect(cleared.votes).toBeGreaterThanOrEqual(1);
    const left = await db.select().from(voter).where(eq(voter.projectId, p.id));
    // The confirmed voter and the unconfirmed author of the ideas stay.
    expect(left.map((v) => v.emailCanonical).sort()).toEqual([
      "author@example.test",
      "k@example.test",
    ]);
    const rows = await votesOf(ideaId);
    expect(rows.map((r) => r.voterId)).toEqual([keptVoter]);
  });

  it("keeps an old vote while its voter's latest link works", async () => {
    const { p, idea: ideaId } = await board1();
    for (const who of ["linked", "neither"]) {
      await byEmail(p.slug, ideaId, `${who}@example.test`);
    }
    await aged(p.id, ideaId, 31);
    const of = (email: string) => and(eq(voter.projectId, p.id), eq(voter.emailCanonical, email));
    const daysAgo = (n: number) => new Date(Date.now() - n * 24 * 60 * 60_000);
    // Sent a fresh link six days ago, by a second vote: it works for a week.
    await db
      .update(voter)
      .set({ sentAt: daysAgo(6) })
      .where(of("linked@example.test"));
    const waiting = async () => {
      const rows = await db
        .select({ email: voter.emailCanonical })
        .from(vote)
        .innerJoin(voter, eq(voter.id, vote.voterId))
        .where(eq(vote.ideaId, ideaId));
      return rows.map((r) => r.email).sort();
    };
    await deletePendingVotes(db, now());
    expect(await waiting()).toEqual(["linked@example.test"]);

    // The link ran out unused.
    await db
      .update(voter)
      .set({ sentAt: daysAgo(8) })
      .where(of("linked@example.test"));
    await deletePendingVotes(db, now());
    expect(await waiting()).toEqual([]);
    expect(await db.select().from(voter).where(of("linked@example.test"))).toEqual([]);
  });
});

describe("workspace isolation", () => {
  it("a vote can't point into another workspace, and B's dashboard sees none of A's", async () => {
    const a = await board1();
    const b = await board1();
    const voterA = await confirmed(a.p.slug, a.idea, "m@example.test");
    await expect(
      db.insert(vote).values({ workspaceId: b.ws, ideaId: a.idea, voterId: voterA }),
    ).rejects.toThrow();
    const voterB = await confirmed(b.p.slug, b.idea, "m@example.test");
    await expect(
      db.insert(vote).values({ workspaceId: a.ws, ideaId: a.idea, voterId: voterB }),
    ).rejects.toThrow();
    expect(await listIdeas(b.ws, db, a.p.id, "public")).toEqual([]);
    const ideasA = await db
      .select()
      .from(idea)
      .where(inArray(idea.id, [a.idea]));
    expect(ideasA).toHaveLength(1);
    expect((await votesOf(a.idea)).map((v) => v.workspaceId)).toEqual([a.ws]);
  });

  it("deleting a board deletes its ideas' votes", async () => {
    const a = await board1();
    await confirmed(a.p.slug, a.idea, "n@example.test");
    await db.delete(board).where(eq(board.id, a.boardId));
    expect(await votesOf(a.idea)).toHaveLength(0);
  });
});

describe("an email Google proved", () => {
  it("is one confirmed voter per inbox, made or found, whose votes count at once", async () => {
    const { p, idea: ideaId } = await board1();
    const id = await voterByProvedEmail(db, p.slug, "ada.l@gmail.com");
    if (!id) throw new Error("no voter");
    expect(await voterByProvedEmail(db, p.slug, "adal@gmail.com")).toBe(id);
    const input = { projectSlug: p.slug, voterId: id, ideaId, vote: true };
    expect(await voteAsKnown(db, key, input)).toMatchObject({ ok: true, state: "counted" });
    expect(await shownVotes(p.slug, ideaId)).toBe(1);
    const linked = await confirmed(p.slug, ideaId, "bo@gmail.com");
    expect(await voterByProvedEmail(db, p.slug, "bo@gmail.com")).toBe(linked);
  });

  it("lets through nothing that waits: anyone could have typed the address", async () => {
    const { p, idea: ideaId } = await board1();
    await byEmail(p.slug, ideaId, "ada@gmail.com");
    const id = await voterByProvedEmail(db, p.slug, "ada@gmail.com");
    expect(await votesOf(ideaId)).toMatchObject([{ voterId: id, confirmedAt: null }]);
  });

  it("is a voter of that project only, and of none while its board is closed", async () => {
    const a = await board1();
    const b = await board1();
    const id = await voterByProvedEmail(db, a.p.slug, "ada@gmail.com");
    if (!id) throw new Error("no voter");
    const across = { projectSlug: b.p.slug, voterId: id, ideaId: b.idea, vote: true };
    expect(await voteAsKnown(db, key, across)).toEqual({ ok: false, error: "unknown_voter" });
    expect(await voterByProvedEmail(db, "no-such-project", "ada@gmail.com")).toBeNull();
    await db.update(board).set({ enabled: false }).where(eq(board.id, a.boardId));
    expect(await voterByProvedEmail(db, a.p.slug, "ada@gmail.com")).toBeNull();
  });
});
