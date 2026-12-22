import { type FormDefinition, importSealKey, unseal } from "@papertwig/core";
import { webhookSecretAad } from "@papertwig/core/webhook";
import { and, eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createForm, publishForm } from "./form.ts";
import type { Db } from "./outbox.ts";
import { createProject } from "./project.ts";
import { type NewSubmission, storeSubmission } from "./public-submission.ts";
import { insertUpload } from "./public-upload.ts";
import { organization, user } from "./schema/auth.ts";
import { outbox } from "./schema/outbox.ts";
import { submission } from "./schema/submission.ts";
import { webhookDelivery, webhookEndpoint } from "./schema/webhook.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import {
  createWebhookEndpoint,
  deleteWebhookEndpoint,
  listWebhookDeliveries,
  listWebhookEndpoints,
  replayWebhookDelivery,
  rotateWebhookSecret,
  setWebhookActive,
} from "./webhook.ts";
import {
  claimDueDeliveries,
  fanOutWebhooks,
  finishDelivery,
  pruneDeliveries,
  readDeliveryTarget,
} from "./webhook-delivery.ts";
import { ensureWorkspace } from "./workspace.ts";

// Phase 5 slice 4: endpoints within the plan, secrets sealed, one delivery per endpoint and
// response, claims that never overlap, and nothing of one workspace reachable from another.

const outboxKey = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(7))));
const hookKey = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(9))));
const URL_A = "https://hooks.example.com/a";
const SITE = { protocol: "https:", hostSuffix: "papertwig.link" } as const;

let drop: () => Promise<void>;
let url: string;
let client: Client;
let db: Db;

const def: FormDefinition = {
  layout: "single",
  questions: [
    { id: "name", type: "short_text", label: "Name", required: false },
    {
      id: "cv",
      type: "file_upload",
      label: "CV",
      required: false,
      maxFiles: 2,
      maxFileBytes: 1024,
      kinds: ["pdf"],
    },
  ],
};

async function workspace(): Promise<WorkspaceId> {
  const id = uuidv7();
  await db
    .insert(user)
    .values({ id, name: "Test", email: `${id}@example.test`, emailVerified: true });
  return (await ensureWorkspace(db, id)).id;
}

async function liveForm(ws: WorkspaceId) {
  const slug = `hook-${uuidv7().slice(-12)}`;
  const p = await createProject(ws, db, "pro", { name: "Site", slug });
  if (!p.ok) throw new Error(p.error);
  const f = await createForm(ws, db, { projectId: p.project.id, name: "Apply", draft: def });
  if (!f.ok) throw new Error(f.error);
  const r = await publishForm(ws, db, outboxKey, "free", { id: f.id, revision: 0 });
  if (!r.ok) throw new Error(r.error);
  return { ws, id: f.id, versionId: r.versionId };
}
type Live = Awaited<ReturnType<typeof liveForm>>;

async function respond(f: Live, over: Partial<NewSubmission> = {}) {
  const out = await storeSubmission(db, f.ws, {
    formId: f.id,
    versionId: f.versionId,
    idempotencyKey: uuidv7(),
    answers: { name: "Ann" },
    hidden: { source: "ad" },
    spam: false,
    uploads: [],
    responsesLimit: 100_000,
    submissionFileBytes: 1000,
    webhooks: { key: outboxKey },
    now: new Date(),
    ...over,
  });
  if (!out.ok || out.duplicate) throw new Error("not stored");
  const [row] = await db
    .select({ createdAt: submission.createdAt })
    .from(submission)
    .where(and(eq(submission.workspaceId, f.ws), eq(submission.id, out.id)));
  if (!row) throw new Error("no row");
  return { ...out, createdAt: row.createdAt };
}

async function endpoint(ws: WorkspaceId, target = URL_A) {
  const r = await createWebhookEndpoint(ws, db, hookKey, "pro", target);
  if (!r.ok) throw new Error(r.error);
  return r;
}

/** A pending delivery for a new response to `f` at `endpointId`'s workspace. */
async function delivery(f: Live) {
  const r = await respond(f);
  await db.transaction((tx) =>
    fanOutWebhooks(tx, f.ws, { submissionId: r.id, createdAt: r.createdAt }, 5),
  );
  return r;
}

/** Claims everything due, oldest first. */
const claimAll = () => claimDueDeliveries(db, 1000, 120_000);

beforeAll(async () => {
  const t = await createTestDatabase();
  drop = t.drop;
  url = t.url;
  client = new Client({ connectionString: url });
  await client.connect();
  db = drizzle(client);
});

afterAll(async () => {
  await client.end();
  await drop();
});

describe("endpoints", () => {
  it("are refused on Free, one on Starter, five on Pro", async () => {
    const ws = await workspace();
    expect(await createWebhookEndpoint(ws, db, hookKey, "free", URL_A)).toEqual({
      ok: false,
      error: "limit_reached",
      limit: 0,
    });
    expect((await createWebhookEndpoint(ws, db, hookKey, "starter", URL_A)).ok).toBe(true);
    expect(await createWebhookEndpoint(ws, db, hookKey, "starter", URL_A)).toMatchObject({
      ok: false,
      limit: 1,
    });
    for (let i = 0; i < 4; i++) {
      expect((await createWebhookEndpoint(ws, db, hookKey, "pro", URL_A)).ok).toBe(true);
    }
    expect((await createWebhookEndpoint(ws, db, hookKey, "pro", URL_A)).ok).toBe(false);
    expect(await listWebhookEndpoints(ws, db)).toHaveLength(5);
  });

  it("let only one of two creates at once take the last place", async () => {
    const ws = await workspace();
    const other = new Client({ connectionString: url });
    await other.connect();
    try {
      const results = await Promise.all([
        createWebhookEndpoint(ws, db, hookKey, "starter", URL_A),
        createWebhookEndpoint(ws, drizzle(other), hookKey, "starter", URL_A),
      ]);
      expect(results.filter((r) => r.ok)).toHaveLength(1);
    } finally {
      await other.end();
    }
  });

  it("keep the secret sealed for that endpoint only, and a new secret replaces it", async () => {
    const ws = await workspace();
    const a = await endpoint(ws);
    const [row] = await db
      .select({ secret: webhookEndpoint.secret })
      .from(webhookEndpoint)
      .where(eq(webhookEndpoint.id, a.endpoint.id));
    expect(JSON.stringify(row?.secret)).not.toContain(a.secret.slice(6));
    expect(await unseal(hookKey, webhookSecretAad(a.endpoint.id), row?.secret)).toBe(a.secret);
    await expect(unseal(hookKey, webhookSecretAad(uuidv7()), row?.secret)).rejects.toThrow();

    const next = await rotateWebhookSecret(ws, db, hookKey, a.endpoint.id);
    expect(next).not.toBeNull();
    expect(next).not.toBe(a.secret);
    const [after] = await db
      .select({ secret: webhookEndpoint.secret })
      .from(webhookEndpoint)
      .where(eq(webhookEndpoint.id, a.endpoint.id));
    expect(await unseal(hookKey, webhookSecretAad(a.endpoint.id), after?.secret)).toBe(next);
  });

  it("of another workspace cannot be read, changed, deleted or replayed", async () => {
    const wsA = await workspace();
    const wsB = await workspace();
    const a = await endpoint(wsA);
    const f = await liveForm(wsA);
    await delivery(f);
    const [line] = (await listWebhookDeliveries(wsA, db, [a.endpoint.id])).get(a.endpoint.id) ?? [];
    if (!line) throw new Error("no delivery");
    await db
      .update(webhookDelivery)
      .set({ status: "failed", nextAttemptAt: null })
      .where(eq(webhookDelivery.id, line.id));

    expect(await listWebhookEndpoints(wsB, db)).toEqual([]);
    expect((await listWebhookDeliveries(wsB, db, [a.endpoint.id])).get(a.endpoint.id)).toEqual([]);
    expect(await rotateWebhookSecret(wsB, db, hookKey, a.endpoint.id)).toBeNull();
    expect(await setWebhookActive(wsB, db, a.endpoint.id, false)).toBe(false);
    expect(await replayWebhookDelivery(wsB, db, line.id)).toBe("not_found");
    expect(await deleteWebhookEndpoint(wsB, db, a.endpoint.id)).toBe(false);
    expect(await listWebhookEndpoints(wsA, db)).toMatchObject([
      { id: a.endpoint.id, active: true },
    ]);
    expect(await replayWebhookDelivery(wsA, db, line.id)).toBe("queued");
  });

  it("go with their deliveries when deleted, and with the workspace", async () => {
    const ws = await workspace();
    const a = await endpoint(ws);
    await delivery(await liveForm(ws));
    expect(await deleteWebhookEndpoint(ws, db, a.endpoint.id)).toBe(true);
    expect(
      await db.select().from(webhookDelivery).where(eq(webhookDelivery.workspaceId, ws)),
    ).toEqual([]);

    const ws2 = await workspace();
    await endpoint(ws2);
    await delivery(await liveForm(ws2));
    await db.delete(organization).where(eq(organization.id, ws2));
    expect(
      await db.select().from(webhookEndpoint).where(eq(webhookEndpoint.workspaceId, ws2)),
    ).toEqual([]);
    expect(
      await db.select().from(webhookDelivery).where(eq(webhookDelivery.workspaceId, ws2)),
    ).toEqual([]);
  });
});

describe("a new response", () => {
  const jobsOf = (ws: string) =>
    db
      .select({ id: outbox.id })
      .from(outbox)
      .where(and(eq(outbox.workspaceId, ws), eq(outbox.topic, "webhook.fanout")));

  it("writes a fanout job only when the plan allows and an endpoint is on", async () => {
    const ws = await workspace();
    const f = await liveForm(ws);
    expect((await respond(f)).webhookJobId).toBeNull(); // no endpoint
    const a = await endpoint(ws);
    expect((await respond(f, { webhooks: undefined })).webhookJobId).toBeNull(); // plan
    expect((await respond(f, { spam: true })).webhookJobId).toBeNull();
    expect((await respond(f, { responsesLimit: 0 })).webhookJobId).toBeNull(); // over_quota
    const sent = await respond(f);
    expect(sent.webhookJobId).not.toBeNull();
    expect((await jobsOf(ws)).map((j) => j.id)).toEqual([sent.webhookJobId]);
    await setWebhookActive(ws, db, a.endpoint.id, false);
    expect((await respond(f)).webhookJobId).toBeNull();
  });

  it("gets one delivery per active endpoint, the oldest within the limit, once", async () => {
    const ws = await workspace();
    const f = await liveForm(ws);
    const first = await endpoint(ws);
    const off = await endpoint(ws);
    const third = await endpoint(ws);
    await setWebhookActive(ws, db, off.endpoint.id, false);
    const r = await respond(f);
    const fan = (limit: number) =>
      db.transaction((tx) =>
        fanOutWebhooks(tx, ws, { submissionId: r.id, createdAt: r.createdAt }, limit),
      );
    expect(await fan(1)).toBe(1);
    expect(await fan(5)).toBe(1); // the first is already there
    expect(await fan(5)).toBe(0);
    expect(await fan(0)).toBe(0);
    const rows = await db
      .select({ endpointId: webhookDelivery.endpointId })
      .from(webhookDelivery)
      .where(eq(webhookDelivery.workspaceId, ws));
    expect(rows.map((x) => x.endpointId).sort()).toEqual(
      [first.endpoint.id, third.endpoint.id].sort(),
    );
  });
});

describe("sending", () => {
  it("claims a due delivery once, holds it, and counts the try", async () => {
    await claimAll(); // other tests' deliveries
    const ws = await workspace();
    await endpoint(ws);
    await delivery(await liveForm(ws));
    const claimed = (await claimAll()).filter((d) => d.workspaceId === ws);
    expect(claimed).toHaveLength(1);
    expect(claimed[0]?.attempts).toBe(1);
    expect((await claimAll()).filter((d) => d.workspaceId === ws)).toEqual([]);
  });

  it("never hands the same delivery to two runs at once", async () => {
    await claimAll();
    const ws = await workspace();
    await endpoint(ws);
    const f = await liveForm(ws);
    for (let i = 0; i < 20; i++) await delivery(f);
    const other = new Client({ connectionString: url });
    await other.connect();
    try {
      const [a, b] = await Promise.all([
        claimDueDeliveries(db, 15, 120_000),
        claimDueDeliveries(drizzle(other), 15, 120_000),
      ]);
      const ids = [...a, ...b].map((d) => d.id);
      expect(new Set(ids).size).toBe(ids.length);
      expect(ids.length).toBe(20);
    } finally {
      await other.end();
    }
  });

  it("reads the endpoint's secret and the response as it is now", async () => {
    await claimAll();
    const ws = await workspace();
    const a = await endpoint(ws);
    const f = await liveForm(ws);
    const fileId = uuidv7();
    const up = await insertUpload(
      db,
      ws,
      {
        id: fileId,
        formId: f.id,
        purpose: "answer",
        questionId: "cv",
        name: "cv.pdf",
        size: 10,
        contentType: "application/pdf",
      },
      1024 ** 3,
    );
    if (!up.ok) throw new Error(up.error);
    const r = await respond(f, {
      answers: { name: "Ann", cv: [fileId] },
      uploads: [{ questionId: "cv", ids: [fileId] }],
    });
    await db.transaction((tx) =>
      fanOutWebhooks(tx, ws, { submissionId: r.id, createdAt: r.createdAt }, 1),
    );
    const [d] = (await claimAll()).filter((x) => x.workspaceId === ws);
    if (!d) throw new Error("not claimed");
    const target = await readDeliveryTarget(db, hookKey, () => SITE, d);
    expect(target).toMatchObject({ kind: "send", url: URL_A, secret: a.secret });
    if (target.kind !== "send") throw new Error("not sent");
    expect(JSON.parse(target.body).data).toMatchObject({
      form: { id: f.id, name: "Apply" },
      response: {
        id: r.id,
        answers: [
          { id: "name", value: "Ann" },
          { id: "cv", value: [fileId] },
        ],
        hidden: { source: "ad" },
        files: [{ id: fileId, name: "cv.pdf", size: 10, contentType: "application/pdf" }],
      },
    });

    await db
      .update(submission)
      .set({ status: "spam" })
      .where(and(eq(submission.workspaceId, ws), eq(submission.id, r.id)));
    expect(await readDeliveryTarget(db, hookKey, () => SITE, d)).toEqual({ kind: "gone" });
    await setWebhookActive(ws, db, a.endpoint.id, false);
    expect(await readDeliveryTarget(db, hookKey, () => SITE, d)).toEqual({ kind: "inactive" });
    await deleteWebhookEndpoint(ws, db, a.endpoint.id);
    expect(await readDeliveryTarget(db, hookKey, () => SITE, d)).toEqual({ kind: "endpoint_gone" });
  });

  it("records outcomes, and leaves alone a delivery replayed meanwhile", async () => {
    await claimAll();
    const ws = await workspace();
    const a = await endpoint(ws);
    await delivery(await liveForm(ws));
    const [d] = (await claimAll()).filter((x) => x.workspaceId === ws);
    if (!d) throw new Error("not claimed");
    const next = new Date(Date.now() + 60_000);
    await finishDelivery(db, d, {
      status: "retry",
      nextAttemptAt: next,
      statusCode: 503,
      error: "http",
    });
    const line = async () =>
      (await listWebhookDeliveries(ws, db, [a.endpoint.id])).get(a.endpoint.id)?.[0];
    expect(await line()).toMatchObject({
      status: "pending",
      attempts: 1,
      lastStatusCode: 503,
      lastError: "http",
    });
    expect(await replayWebhookDelivery(ws, db, d.id)).toBe("not_finished");

    // Due again: claimed as the second try, then delivered.
    await db
      .update(webhookDelivery)
      .set({ nextAttemptAt: sql`now()` })
      .where(eq(webhookDelivery.id, d.id));
    const [again] = (await claimAll()).filter((x) => x.workspaceId === ws);
    if (!again) throw new Error("not claimed again");
    expect(again.attempts).toBe(2);
    await finishDelivery(db, d, { status: "delivered", statusCode: 200 }); // stale: first try's
    expect((await line())?.status).toBe("pending");
    await finishDelivery(db, again, { status: "delivered", statusCode: 200 });
    expect(await line()).toMatchObject({
      status: "delivered",
      lastStatusCode: 200,
      lastError: null,
    });

    expect(await replayWebhookDelivery(ws, db, d.id)).toBe("queued");
    expect(await line()).toMatchObject({ status: "pending", attempts: 0 });
    const [replayed] = (await claimAll()).filter((x) => x.workspaceId === ws);
    expect(replayed?.id).toBe(d.id); // same webhook-id
    await finishDelivery(db, again, { status: "failed", statusCode: 500, error: "http" }); // stale
    expect((await line())?.status).toBe("pending");
  });

  it("deletes finished deliveries past the age, and keeps pending and recent ones", async () => {
    const ws = await workspace();
    await endpoint(ws);
    const f = await liveForm(ws);
    for (let i = 0; i < 3; i++) await delivery(f);
    const rows = await db
      .select({ id: webhookDelivery.id })
      .from(webhookDelivery)
      .where(eq(webhookDelivery.workspaceId, ws));
    const [oldDone, oldPending] = rows;
    if (!oldDone || !oldPending) throw new Error("no rows");
    await db
      .update(webhookDelivery)
      .set({ createdAt: sql`now() - interval '31 days'`, status: "delivered", nextAttemptAt: null })
      .where(eq(webhookDelivery.id, oldDone.id));
    await db
      .update(webhookDelivery)
      .set({ createdAt: sql`now() - interval '31 days'` })
      .where(eq(webhookDelivery.id, oldPending.id));
    await pruneDeliveries(db, 30 * 24 * 3600_000, 1000);
    const left = await db
      .select({ id: webhookDelivery.id })
      .from(webhookDelivery)
      .where(eq(webhookDelivery.workspaceId, ws));
    expect(left.map((x) => x.id)).not.toContain(oldDone.id);
    expect(left).toHaveLength(2);
  });
});
