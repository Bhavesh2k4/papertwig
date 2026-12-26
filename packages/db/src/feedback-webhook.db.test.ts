import { importSealKey, unseal, WebhookFeedbackPayload } from "@papertwig/core";
import type { WebhookEventName } from "@papertwig/core/webhook-rules";
import { and, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createPost, setPostPublished } from "./changelog.ts";
import { setCommentHidden } from "./comment-owner.ts";
import { openBoard, setIdeaStatus } from "./feedback.ts";
import {
  type FeedbackEvent,
  fanOutFeedbackWebhooks,
  queueFeedbackWebhooks,
  readFeedbackWebhook,
} from "./feedback-webhook.ts";
import { addIdea, mergeIdea } from "./idea-owner.ts";
import type { Db } from "./outbox.ts";
import { createProject, type Project } from "./project.ts";
import { submitIdea } from "./public-board.ts";
import { commentAsKnown, commentByEmail } from "./public-comment.ts";
import { confirmVoter } from "./public-vote.ts";
import { user } from "./schema/auth.ts";
import { idea, voter } from "./schema/feedback.ts";
import { outbox } from "./schema/outbox.ts";
import { webhookDelivery, webhookEndpoint } from "./schema/webhook.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { createWebhookEndpoint } from "./webhook.ts";
import { fanOutWebhooks } from "./webhook-delivery.ts";
import { ensureWorkspace } from "./workspace.ts";

// Phase 7 slice 10: Acorn Feedback's events reach only endpoints that chose them, once
// each, and an idea, comment or post gone before sending is never sent.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(5))));
const hookKey = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(6))));
const SITE = { protocol: "https:", hostSuffix: ".papertwig.link" } as const;

let drop: () => Promise<void>;
let client: Client;
let db: Db;
let n = 0;

async function workspace(): Promise<WorkspaceId> {
  const id = uuidv7();
  await db
    .insert(user)
    .values({ id, name: "Test", email: `${id}@example.test`, emailVerified: true });
  return (await ensureWorkspace(db, id)).id;
}

/** A workspace with an open board, and an endpoint for `events` unless none is asked. */
async function setup(events: WebhookEventName[] | null = null) {
  const ws = await workspace();
  const r = await createProject(ws, db, "pro", { name: "Acme", slug: `fbh-${++n}` });
  if (!r.ok) throw new Error(r.error);
  const p = r.project;
  const opened = await openBoard(ws, db, key, p.id);
  if (!opened.ok) throw new Error(opened.error);
  const endpointId = events ? await endpoint(ws, events) : null;
  return { ws, p, endpointId };
}

async function endpoint(ws: WorkspaceId, events: WebhookEventName[]) {
  const e = await createWebhookEndpoint(ws, db, hookKey, "pro", `https://hooks.example.com/${n}`);
  if (!e.ok) throw new Error(e.error);
  await db.update(webhookEndpoint).set({ events }).where(eq(webhookEndpoint.id, e.endpoint.id));
  return e.endpoint.id;
}

/** The events of the `webhook.feedback` jobs among `ids`, in order. */
async function events(ids: string[]): Promise<FeedbackEvent[]> {
  if (ids.length === 0) return [];
  const rows = await db.select().from(outbox).where(inArray(outbox.id, ids));
  const out: FeedbackEvent[] = [];
  for (const row of rows.filter((r) => r.topic === "webhook.feedback")) {
    const p = WebhookFeedbackPayload.parse(await unseal(key, row.id, row.payload));
    for (const e of p.events) out.push({ ...e, subjectAt: new Date(e.subjectAt) });
  }
  return out;
}

const idea1 = (title = "Dark mode") => ({
  title,
  details: "Please",
  categoryId: null,
  name: "Ann",
  email: "ann@example.test",
});

async function submitted(p: Project, title?: string) {
  const r = await submitIdea(db, key, p.slug, idea1(title));
  if (!r.ok) throw new Error(r.error);
  return r;
}

/** An idea on the board (approved). */
async function open(ws: WorkspaceId, p: Project, title?: string) {
  const { ideaId } = await submitted(p, title);
  await setIdeaStatus(ws, db, key, p.id, ideaId, "open");
  return ideaId;
}

async function confirmedVoter(ws: WorkspaceId, p: Project, email = "cat@example.test") {
  const id = uuidv7();
  await db.insert(voter).values({
    id,
    workspaceId: ws,
    projectId: p.id,
    emailNormalised: email,
    emailCanonical: email,
    name: "Cat",
    confirmedAt: new Date(),
  });
  return id;
}

beforeAll(async () => {
  const t = await createTestDatabase();
  drop = t.drop;
  client = new Client({ connectionString: t.url });
  await client.connect();
  db = drizzle(client);
});

afterAll(async () => {
  await client.end();
  await drop();
});

describe("queueing feedback events", () => {
  it("writes a job only when an active endpoint chose one of the events", async () => {
    const none = await setup();
    expect((await submitted(none.p)).webhookJobIds).toEqual([]);

    const forms = await setup(["form.response.created"]);
    expect((await submitted(forms.p)).webhookJobIds).toEqual([]);

    const ideas = await setup(["feedback.idea.created"]);
    const made = await submitted(ideas.p);
    expect(await events(made.webhookJobIds)).toMatchObject([
      { event: "feedback.idea.created", subjectId: made.ideaId },
    ]);

    await db
      .update(webhookEndpoint)
      .set({ active: false })
      .where(eq(webhookEndpoint.workspaceId, ideas.ws));
    expect((await submitted(ideas.p)).webhookJobIds).toEqual([]);
  });

  it("writes 25 events a job", async () => {
    const { ws } = await setup(["feedback.comment.created"]);
    const many = Array.from({ length: 51 }, () => ({
      event: "feedback.comment.created" as const,
      subjectId: uuidv7(),
      subjectAt: new Date(),
    }));
    const ids = await db.transaction((tx) => queueFeedbackWebhooks(tx, ws, key, many));
    expect(ids).toHaveLength(3);
    expect((await events(ids)).map((e) => e.subjectId).sort()).toEqual(
      many.map((e) => e.subjectId).sort(),
    );
  });
});

describe("each change writes its event", () => {
  it("approving, moving and declining send from and to; the same status sends nothing", async () => {
    const { ws, p } = await setup(["feedback.idea.status_changed"]);
    const { ideaId, webhookJobIds } = await submitted(p);
    expect(webhookJobIds).toEqual([]);

    const approved = await setIdeaStatus(ws, db, key, p.id, ideaId, "open");
    expect(approved.ok && (await events(approved.jobIds))).toMatchObject([
      { subjectId: ideaId, detail: { from: "pending", to: "open" } },
    ]);
    const same = await setIdeaStatus(ws, db, key, p.id, ideaId, "open");
    expect(same.ok && (await events(same.jobIds))).toEqual([]);
    const planned = await setIdeaStatus(ws, db, key, p.id, ideaId, "planned");
    expect(planned.ok && (await events(planned.jobIds))).toMatchObject([
      { detail: { from: "open", to: "planned" } },
    ]);
    const declined = await setIdeaStatus(ws, db, key, p.id, ideaId, "declined");
    expect(declined.ok && (await events(declined.jobIds))).toMatchObject([
      { detail: { from: "planned", to: "declined" } },
    ]);
  });

  it("a merge declines the source; an idea the owner adds is new", async () => {
    const { ws, p } = await setup(["feedback.idea.created", "feedback.idea.status_changed"]);
    const target = await open(ws, p, "Dark mode");
    const source = await open(ws, p, "Night theme");
    const merged = await mergeIdea(ws, db, key, p.id, source, target);
    expect(merged.ok && (await events(merged.jobIds))).toMatchObject([
      { subjectId: source, detail: { from: "open", to: "declined" } },
    ]);

    const added = await addIdea(ws, db, key, p.id, {
      title: "Exports",
      details: "",
      categoryId: null,
    });
    if (!added.ok) throw new Error(added.error);
    expect(await events(added.jobIds)).toMatchObject([
      { event: "feedback.idea.created", subjectId: added.ideaId },
    ]);
  });

  it("a post's first publish is sent, with each idea it ships; later publishes are not", async () => {
    const { ws, p } = await setup(["feedback.post.published", "feedback.idea.status_changed"]);
    const ideaId = await open(ws, p);
    const post = await createPost(ws, db, p.id, {
      title: "Dark mode is here",
      body: "Now on.",
      slug: "",
      tags: [],
      ideaIds: [ideaId],
    });
    if (!post.ok) throw new Error(post.error);
    const first = await setPostPublished(ws, db, key, p.id, post.id, true);
    expect(first.ok && (await events(first.jobIds))).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ event: "feedback.post.published", subjectId: post.id }),
        expect.objectContaining({ subjectId: ideaId, detail: { from: "open", to: "shipped" } }),
      ]),
    );
    expect(first.ok && (await events(first.jobIds))).toHaveLength(2);

    await setPostPublished(ws, db, key, p.id, post.id, false);
    const again = await setPostPublished(ws, db, key, p.id, post.id, true);
    expect(again.ok && (await events(again.jobIds))).toEqual([]);
  });

  it("a comment is sent when it shows: at once when known, after the link otherwise", async () => {
    const { ws, p } = await setup(["feedback.comment.created"]);
    const ideaId = await open(ws, p);
    const voterId = await confirmedVoter(ws, p);
    const known = await commentAsKnown(db, key, {
      projectSlug: p.slug,
      voterId,
      ideaId,
      body: "Yes please",
      name: "",
    });
    if (!known.ok) throw new Error(known.error);
    expect(await events(known.webhookJobIds)).toMatchObject([
      { event: "feedback.comment.created", subjectId: known.comment.id },
    ]);

    const tokenHash = `hash-${uuidv7()}`;
    const waiting = await commentByEmail(db, key, {
      projectSlug: p.slug,
      ideaId,
      body: "Me too",
      name: "",
      email: "eve@example.test",
      tokenHash,
      url: "https://x.papertwig.link/feedback/verify?token=t",
      now: new Date(),
    });
    if (!waiting.ok) throw new Error(waiting.error);
    const confirmed = await confirmVoter(db, key, {
      projectSlug: p.slug,
      tokenHash,
      now: new Date(),
    });
    expect(await events(confirmed?.webhookJobIds ?? [])).toMatchObject([
      { subjectId: waiting.comment.id },
    ]);
  });
});

describe("fanning out and reading", () => {
  it("adds one delivery per endpoint that chose the event, within the plan, once", async () => {
    const { ws, p, endpointId } = await setup(["feedback.idea.created"]);
    const formsOnly = await endpoint(ws, ["form.response.created"]);
    const both = await endpoint(ws, ["feedback.idea.created", "feedback.comment.created"]);
    const { ideaId } = await submitted(p);
    const [row] = await db
      .select({ at: idea.createdAt })
      .from(idea)
      .where(and(eq(idea.workspaceId, ws), eq(idea.id, ideaId)));
    const e: FeedbackEvent = {
      event: "feedback.idea.created",
      subjectId: ideaId,
      subjectAt: row?.at ?? new Date(),
    };

    expect(await db.transaction((tx) => fanOutFeedbackWebhooks(tx, ws, [e], 1))).toBe(1);
    expect(await db.transaction((tx) => fanOutFeedbackWebhooks(tx, ws, [e], 5))).toBe(1);
    expect(await db.transaction((tx) => fanOutFeedbackWebhooks(tx, ws, [e], 5))).toBe(0);
    const rows = await db
      .select({ endpointId: webhookDelivery.endpointId })
      .from(webhookDelivery)
      .where(eq(webhookDelivery.workspaceId, ws));
    expect(rows.map((r) => r.endpointId).sort()).toEqual([endpointId, both].sort());
    expect(rows.some((r) => r.endpointId === formsOnly)).toBe(false);
    expect(await db.transaction((tx) => fanOutFeedbackWebhooks(tx, ws, [e], 0))).toBe(0);
  });

  it("form responses skip endpoints that did not choose them", async () => {
    const { ws } = await setup(["feedback.idea.created"]);
    const added = await db.transaction((tx) =>
      fanOutWebhooks(tx, ws, { submissionId: uuidv7(), createdAt: new Date() }, 5),
    );
    expect(added).toBe(0);
  });

  it("reads the idea with its author and link, and null once it is gone", async () => {
    const { ws, p } = await setup(["feedback.idea.created"]);
    const { ideaId } = await submitted(p);
    const e: FeedbackEvent = {
      event: "feedback.idea.created",
      subjectId: ideaId,
      subjectAt: new Date(),
    };
    expect(await readFeedbackWebhook(db, ws, SITE, e)).toMatchObject({
      project: { id: p.id, slug: p.slug, name: "Acme" },
      idea: {
        id: ideaId,
        status: "pending",
        url: null,
        votes: 0,
        author: { name: "Ann", email: "ann@example.test" },
      },
    });
    await setIdeaStatus(ws, db, key, p.id, ideaId, "open");
    expect(await readFeedbackWebhook(db, ws, SITE, e)).toMatchObject({
      idea: { url: `https://${p.slug}.papertwig.link/feedback/${ideaId}` },
    });
    const change = { ...e, event: "feedback.idea.status_changed" as const };
    expect(await readFeedbackWebhook(db, ws, SITE, change)).toBeNull();

    await db.delete(idea).where(and(eq(idea.workspaceId, ws), eq(idea.id, ideaId)));
    expect(await readFeedbackWebhook(db, ws, SITE, e)).toBeNull();
  });

  it("a hidden or waiting comment and a post back to a draft are gone", async () => {
    const { ws, p } = await setup(["feedback.comment.created"]);
    const ideaId = await open(ws, p);
    const voterId = await confirmedVoter(ws, p);
    const known = await commentAsKnown(db, key, {
      projectSlug: p.slug,
      voterId,
      ideaId,
      body: "Yes please",
      name: "",
    });
    if (!known.ok) throw new Error(known.error);
    const c: FeedbackEvent = {
      event: "feedback.comment.created",
      subjectId: known.comment.id,
      subjectAt: new Date(),
    };
    expect(await readFeedbackWebhook(db, ws, SITE, c)).toMatchObject({
      idea: { id: ideaId, title: "Dark mode" },
      comment: { body: "Yes please", author: { name: "Cat", email: "cat@example.test" } },
    });
    await setCommentHidden(ws, db, key, p.id, known.comment.id, true);
    expect(await readFeedbackWebhook(db, ws, SITE, c)).toBeNull();

    const waiting = await commentByEmail(db, key, {
      projectSlug: p.slug,
      ideaId,
      body: "Me too",
      name: "",
      email: "eve@example.test",
      tokenHash: `hash-${uuidv7()}`,
      url: "https://x.papertwig.link/feedback/verify?token=t",
      now: new Date(),
    });
    if (!waiting.ok) throw new Error(waiting.error);
    expect(
      await readFeedbackWebhook(db, ws, SITE, { ...c, subjectId: waiting.comment.id }),
    ).toBeNull();

    const post = await createPost(ws, db, p.id, {
      title: "Dark mode is here",
      body: "Now on.",
      slug: "",
      tags: ["new"],
      ideaIds: [ideaId],
    });
    if (!post.ok) throw new Error(post.error);
    const pe: FeedbackEvent = {
      event: "feedback.post.published",
      subjectId: post.id,
      subjectAt: new Date(),
    };
    expect(await readFeedbackWebhook(db, ws, SITE, pe)).toBeNull();
    await setPostPublished(ws, db, key, p.id, post.id, true);
    expect(await readFeedbackWebhook(db, ws, SITE, pe)).toMatchObject({
      post: {
        id: post.id,
        url: `https://${p.slug}.papertwig.link/changelog/${post.slug}`,
        tags: ["new"],
        ideaIds: [ideaId],
      },
    });
    await setPostPublished(ws, db, key, p.id, post.id, false);
    expect(await readFeedbackWebhook(db, ws, SITE, pe)).toBeNull();
  });

  it("keeps workspace A's ideas and endpoints from workspace B", async () => {
    const a = await setup(["feedback.idea.created"]);
    const b = await setup(["feedback.idea.created"]);
    const { ideaId } = await submitted(a.p);
    const e: FeedbackEvent = {
      event: "feedback.idea.created",
      subjectId: ideaId,
      subjectAt: new Date(),
    };
    expect(await readFeedbackWebhook(db, b.ws, SITE, e)).toBeNull();
    expect(await db.transaction((tx) => fanOutFeedbackWebhooks(tx, a.ws, [e], 5))).toBe(1);
    const rows = await db
      .select({ endpointId: webhookDelivery.endpointId })
      .from(webhookDelivery)
      .where(eq(webhookDelivery.subjectId, ideaId));
    expect(rows.map((r) => r.endpointId)).toEqual([a.endpointId]);
  });

  it("a delivery is either a response's or a subject's", async () => {
    const { ws, endpointId } = await setup(["feedback.idea.created"]);
    const base = {
      workspaceId: ws,
      endpointId: endpointId ?? "",
      nextAttemptAt: new Date(),
    };
    await expect(
      db.insert(webhookDelivery).values({ ...base, id: uuidv7(), event: "feedback.idea.created" }),
    ).rejects.toThrow();
    await expect(
      db.insert(webhookDelivery).values({
        ...base,
        id: uuidv7(),
        event: "form.response.created",
        subjectId: uuidv7(),
        subjectAt: new Date(),
      }),
    ).rejects.toThrow();
    await expect(
      db.update(webhookEndpoint).set({ events: [] }).where(eq(webhookEndpoint.workspaceId, ws)),
    ).rejects.toThrow();
  });
});
