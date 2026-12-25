import { type FormDefinition, importSealKey } from "@papertwig/core";
import { and, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createForm, deleteForm, publishForm } from "./form.ts";
import type { Db } from "./outbox.ts";
import { createProject } from "./project.ts";
import { storeSubmission } from "./public-submission.ts";
import { user } from "./schema/auth.ts";
import { submission } from "./schema/submission.ts";
import { webhookDelivery, webhookEndpointForm } from "./schema/webhook.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { createWebhookEndpoint, deleteWebhookEndpoint, setWebhookActive } from "./webhook.ts";
import { fanOutWebhooks } from "./webhook-delivery.ts";
import { listWebhookForms, setWebhookForm, setWebhookForms } from "./webhook-forms.ts";
import { ensureWorkspace } from "./workspace.ts";

// Phase 5b: a webhook receives all forms or only those chosen; the choice, the submit
// path's check and the fanout agree, and nothing of one workspace reaches another.

const outboxKey = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(7))));
const hookKey = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(9))));

let drop: () => Promise<void>;
let client: Client;
let db: Db;

const def: FormDefinition = {
  layout: "single",
  questions: [{ id: "name", type: "short_text", label: "Name", required: false }],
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

async function respond(f: Live) {
  const out = await storeSubmission(db, f.ws, {
    formId: f.id,
    versionId: f.versionId,
    idempotencyKey: uuidv7(),
    answers: { name: "Ann" },
    hidden: {},
    variables: {},
    spam: false,
    uploads: [],
    responsesLimit: 100_000,
    submissionFileBytes: 1000,
    webhooks: { key: outboxKey },
    now: new Date(),
  });
  if (!out.ok || out.duplicate) throw new Error("not stored");
  const [row] = await db
    .select({ createdAt: submission.createdAt })
    .from(submission)
    .where(and(eq(submission.workspaceId, f.ws), eq(submission.id, out.id)));
  if (!row) throw new Error("no row");
  return { ...out, createdAt: row.createdAt };
}

async function endpoint(ws: WorkspaceId): Promise<string> {
  const r = await createWebhookEndpoint(ws, db, hookKey, "pro", "https://hooks.example.com/a");
  if (!r.ok) throw new Error(r.error);
  return r.endpoint.id;
}

async function choiceOf(ws: WorkspaceId, endpointId: string) {
  const found = (await listWebhookForms(ws, db)).find((c) => c.endpointId === endpointId);
  return found ? { allForms: found.allForms, formIds: [...found.formIds].sort() } : undefined;
}

const sorted = (ids: string[]) => [...ids].sort();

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

describe("choosing forms", () => {
  it("starts at all forms, keeps only the workspace's chosen forms, and goes back", async () => {
    const ws = await workspace();
    const other = await workspace();
    const [a, b, theirs] = [await liveForm(ws), await liveForm(ws), await liveForm(other)];
    const e = await endpoint(ws);
    expect(await choiceOf(ws, e)).toEqual({ allForms: true, formIds: [] });
    expect(await setWebhookForms(ws, db, e, { allForms: false, formIds: [a.id, theirs.id] })).toBe(
      true,
    );
    expect(await choiceOf(ws, e)).toEqual({ allForms: false, formIds: [a.id] });
    await setWebhookForms(ws, db, e, { allForms: false, formIds: [b.id] });
    expect(await choiceOf(ws, e)).toEqual({ allForms: false, formIds: [b.id] });
    await setWebhookForms(ws, db, e, { allForms: false, formIds: [] });
    expect(await choiceOf(ws, e)).toEqual({ allForms: false, formIds: [] });
    await setWebhookForms(ws, db, e, { allForms: true });
    expect(await choiceOf(ws, e)).toEqual({ allForms: true, formIds: [] });
  });

  it("from a form's settings: one form in or out; out of all forms keeps the others", async () => {
    const ws = await workspace();
    const [a, b, c] = [await liveForm(ws), await liveForm(ws), await liveForm(ws)];
    const e = await endpoint(ws);
    expect(await setWebhookForm(ws, db, e, a.id, true)).toBe(true);
    expect(await choiceOf(ws, e)).toEqual({ allForms: true, formIds: [] });
    expect(await setWebhookForm(ws, db, e, a.id, false)).toBe(true);
    expect(await choiceOf(ws, e)).toEqual({ allForms: false, formIds: sorted([b.id, c.id]) });
    await setWebhookForm(ws, db, e, b.id, false);
    await setWebhookForm(ws, db, e, b.id, false); // twice changes nothing
    expect(await choiceOf(ws, e)).toEqual({ allForms: false, formIds: [c.id] });
    await setWebhookForm(ws, db, e, a.id, true);
    await setWebhookForm(ws, db, e, a.id, true);
    expect(await choiceOf(ws, e)).toEqual({ allForms: false, formIds: sorted([a.id, c.id]) });
  });

  it("of another workspace's endpoint or form changes nothing", async () => {
    const ws = await workspace();
    const other = await workspace();
    const mine = await liveForm(ws);
    const theirs = await liveForm(other);
    const e = await endpoint(ws);
    const theirEndpoint = await endpoint(other);
    expect(await setWebhookForms(other, db, e, { allForms: false, formIds: [theirs.id] })).toBe(
      false,
    );
    expect(await setWebhookForm(other, db, e, theirs.id, false)).toBe(false);
    expect(await setWebhookForm(ws, db, e, theirs.id, false)).toBe(false);
    expect(await setWebhookForm(ws, db, theirEndpoint, mine.id, false)).toBe(false);
    expect(await choiceOf(ws, e)).toEqual({ allForms: true, formIds: [] });
    expect(await choiceOf(other, theirEndpoint)).toEqual({ allForms: true, formIds: [] });
    expect(await choiceOf(other, e)).toBeUndefined();
    // The database refuses a row that pairs one workspace's endpoint with another's form.
    await expect(
      db.insert(webhookEndpointForm).values({ workspaceId: ws, endpointId: e, formId: theirs.id }),
    ).rejects.toThrow();
  });

  it("goes with the form or the endpoint when either is deleted", async () => {
    const ws = await workspace();
    const [a, b] = [await liveForm(ws), await liveForm(ws)];
    const e = await endpoint(ws);
    const e2 = await endpoint(ws);
    await setWebhookForms(ws, db, e, { allForms: false, formIds: [a.id, b.id] });
    await setWebhookForms(ws, db, e2, { allForms: false, formIds: [a.id] });
    expect((await deleteForm(ws, db, outboxKey, a.id)).ok).toBe(true);
    expect(await choiceOf(ws, e)).toEqual({ allForms: false, formIds: [b.id] });
    await deleteWebhookEndpoint(ws, db, e);
    const left = await db
      .select({ endpointId: webhookEndpointForm.endpointId })
      .from(webhookEndpointForm)
      .where(eq(webhookEndpointForm.workspaceId, ws));
    expect(left).toEqual([]);
  });
});

describe("a new response", () => {
  it("writes a fanout job only when an endpoint turned on receives its form", async () => {
    const ws = await workspace();
    const [a, b] = [await liveForm(ws), await liveForm(ws)];
    const e = await endpoint(ws);
    await setWebhookForms(ws, db, e, { allForms: false, formIds: [a.id] });
    expect((await respond(a)).webhookJobId).not.toBeNull();
    expect((await respond(b)).webhookJobId).toBeNull();
    await setWebhookActive(ws, db, e, false);
    expect((await respond(a)).webhookJobId).toBeNull();
  });

  it("goes to the endpoints that receive its form, within the plan's oldest", async () => {
    const ws = await workspace();
    const [a, b] = [await liveForm(ws), await liveForm(ws)];
    const onlyB = await endpoint(ws);
    const all = await endpoint(ws);
    const onlyA = await endpoint(ws);
    await setWebhookForms(ws, db, onlyB, { allForms: false, formIds: [b.id] });
    await setWebhookForms(ws, db, onlyA, { allForms: false, formIds: [a.id] });
    const fan = async (f: Live, limit: number) => {
      const r = await respond(f);
      await db.transaction((tx) =>
        fanOutWebhooks(tx, ws, { submissionId: r.id, createdAt: r.createdAt }, limit),
      );
      const rows = await db
        .select({ endpointId: webhookDelivery.endpointId })
        .from(webhookDelivery)
        .where(and(eq(webhookDelivery.workspaceId, ws), eq(webhookDelivery.submissionId, r.id)));
      return sorted(rows.map((x) => x.endpointId));
    };
    expect(await fan(a, 5)).toEqual(sorted([all, onlyA]));
    expect(await fan(b, 5)).toEqual(sorted([onlyB, all]));
    // On a plan of two, the third endpoint does not send, even for the form it chose.
    expect(await fan(a, 2)).toEqual([all]);
  });
});
