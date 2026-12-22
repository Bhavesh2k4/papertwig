import { importSealKey } from "@papertwig/core";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readBoardOfSlug } from "./board-build.ts";
import { getBoard, openBoard, setIdeaStatus } from "./feedback.ts";
import { mergeIdea } from "./idea-owner.ts";
import type { Db } from "./outbox.ts";
import { createProject, type Project } from "./project.ts";
import { submitIdea } from "./public-board.ts";
import { commentAsKnown } from "./public-comment.ts";
import { confirmVoter, voteAsKnown, voteByEmail } from "./public-vote.ts";
import { user } from "./schema/auth.ts";
import { idea } from "./schema/feedback.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { ensureWorkspace } from "./workspace.ts";

// Acorn Feedback, slice 5: the owner moves ideas along the roadmap (planned, in progress,
// shipped); the snapshot carries when an idea shipped; shipped ideas take no votes.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(6))));
const LINK = "https://x.papertwig.link/feedback/verify?token=t";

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

/** An open board with two ideas on it and one waiting for approval. */
async function setup() {
  const userId = uuidv7();
  await db
    .insert(user)
    .values({ id: userId, name: "Test", email: `${userId}@example.test`, emailVerified: true });
  const ws: WorkspaceId = (await ensureWorkspace(db, userId)).id;
  const made = await createProject(ws, db, "pro", {
    name: "Acme",
    slug: `rdm-${++n}-${uuidv7().slice(-6)}`,
  });
  if (!made.ok) throw new Error(made.error);
  const p: Project = made.project;
  const opened = await openBoard(ws, db, key, p.id);
  if (!opened.ok) throw new Error(opened.error);
  const add = async (title: string) => {
    const r = await submitIdea(db, key, p.slug, {
      title,
      details: "",
      categoryId: null,
      name: "",
      email: "author@example.test",
    });
    if (!r.ok) throw new Error(r.error);
    return r.ideaId;
  };
  const a = await add("Dark mode");
  const b = await add("Night theme");
  const pending = await add("Later");
  for (const id of [a, b]) await setIdeaStatus(ws, db, key, p.id, id, "open");
  return { ws, p, a, b, pending };
}

/** A confirmed voter of the project, as a remembered browser's cookie names it. */
async function voter(slug: string, ideaId: string): Promise<string> {
  const tokenHash = `hash-${uuidv7()}`;
  await voteByEmail(db, key, {
    projectSlug: slug,
    ideaId,
    email: `v-${uuidv7()}@example.test`,
    tokenHash,
    url: LINK,
    now: new Date(),
  });
  const done = await confirmVoter(db, key, { projectSlug: slug, tokenHash, now: new Date() });
  if (!done) throw new Error("not confirmed");
  return done.voterId;
}

async function snapshotIdeas(slug: string) {
  return Object.fromEntries(
    ((await readBoardOfSlug(db, slug))?.snapshot.ideas ?? []).map((i) => [i.title, i]),
  );
}

beforeAll(async () => {
  ({ url, drop } = await createTestDatabase());
  db = await connect();
});

afterAll(async () => {
  await Promise.all(clients.map((c) => c.end()));
  await drop();
});

describe("moving ideas along the roadmap", () => {
  it("sets planned, in progress and shipped on the board, with when, and rebuilds", async () => {
    const { ws, p, a, b } = await setup();
    const planned = await setIdeaStatus(ws, db, key, p.id, a, "planned");
    expect(planned).toMatchObject({ ok: true, jobIds: [expect.any(String)] });
    expect((await setIdeaStatus(ws, db, key, p.id, b, "in_progress")).ok).toBe(true);
    let ideas = await snapshotIdeas(p.slug);
    expect(ideas["Dark mode"]?.status).toBe("planned");
    expect(ideas["Night theme"]?.status).toBe("in_progress");
    expect(ideas["Dark mode"]?.shippedAt).toBeUndefined();

    const before = new Date();
    expect((await setIdeaStatus(ws, db, key, p.id, a, "shipped")).ok).toBe(true);
    const [row] = await db.select().from(idea).where(eq(idea.id, a));
    expect(row?.statusChangedAt?.getTime()).toBeGreaterThanOrEqual(before.getTime() - 1000);
    ideas = await snapshotIdeas(p.slug);
    expect(ideas["Dark mode"]?.shippedAt).toBe(row?.statusChangedAt?.toISOString());
    // And back: open again, no ship date.
    expect((await setIdeaStatus(ws, db, key, p.id, a, "open")).ok).toBe(true);
    expect((await snapshotIdeas(p.slug))["Dark mode"]?.shippedAt).toBeUndefined();
  });

  it("an idea shipped before slice 5 ships at its own date", async () => {
    const { ws, p, a } = await setup();
    await setIdeaStatus(ws, db, key, p.id, a, "shipped");
    await db.update(idea).set({ statusChangedAt: null }).where(eq(idea.id, a));
    const [row] = await db.select().from(idea).where(eq(idea.id, a));
    expect((await snapshotIdeas(p.slug))["Dark mode"]?.shippedAt).toBe(
      row?.createdAt.toISOString(),
    );
  });

  it("a waiting, declined or merged idea must be approved first", async () => {
    const { ws, p, a, b, pending } = await setup();
    const notFound = { ok: false, error: "not_found" };
    expect(await setIdeaStatus(ws, db, key, p.id, pending, "planned")).toEqual(notFound);
    await setIdeaStatus(ws, db, key, p.id, b, "declined");
    expect(await setIdeaStatus(ws, db, key, p.id, b, "shipped")).toEqual(notFound);
    await setIdeaStatus(ws, db, key, p.id, b, "open");
    expect((await mergeIdea(ws, db, key, p.id, b, a)).ok).toBe(true);
    expect(await setIdeaStatus(ws, db, key, p.id, b, "in_progress")).toEqual(notFound);
    const [merged] = await db.select().from(idea).where(eq(idea.id, b));
    expect(merged?.statusChangedAt).not.toBeNull();
  });
});

describe("a shipped idea", () => {
  it("takes no votes, kept or taken back, but still takes comments", async () => {
    const { ws, p, a } = await setup();
    const voterId = await voter(p.slug, a);
    await setIdeaStatus(ws, db, key, p.id, a, "shipped");
    for (const vote of [true, false]) {
      expect(await voteAsKnown(db, key, { projectSlug: p.slug, voterId, ideaId: a, vote })).toEqual(
        { ok: false, error: "closed" },
      );
    }
    expect(
      await voteByEmail(db, key, {
        projectSlug: p.slug,
        ideaId: a,
        email: "late@example.test",
        tokenHash: `hash-${uuidv7()}`,
        url: LINK,
        now: new Date(),
      }),
    ).toEqual({ ok: false, error: "closed" });
    expect((await snapshotIdeas(p.slug))["Dark mode"]?.votes).toBe(1);
    const commented = await commentAsKnown(db, key, {
      projectSlug: p.slug,
      voterId,
      ideaId: a,
      body: "Thanks!",
      name: "",
    });
    expect(commented.ok).toBe(true);
  });
});

describe("workspace isolation", () => {
  it("B can't move A's ideas along the roadmap", async () => {
    const a = await setup();
    const b = await setup();
    const notFound = { ok: false, error: "not_found" };
    expect(await setIdeaStatus(b.ws, db, key, a.p.id, a.a, "shipped")).toEqual(notFound);
    expect(await setIdeaStatus(b.ws, db, key, b.p.id, a.a, "planned")).toEqual(notFound);
    const [row] = await db.select().from(idea).where(eq(idea.id, a.a));
    expect(row).toMatchObject({ status: "open", statusChangedAt: expect.any(Date) });
    expect((await getBoard(a.ws, db, a.p.id))?.id).toBeDefined();
  });
});
