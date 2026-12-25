import { type FormDefinition, importSealKey } from "@papertwig/core";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { formResponseStats } from "./activity.ts";
import { createForm, publishForm } from "./form.ts";
import type { Db } from "./outbox.ts";
import { createProject } from "./project.ts";
import { type NewSubmission, storeSubmission } from "./public-submission.ts";
import { user } from "./schema/auth.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { ensureWorkspace } from "./workspace.ts";

// UI refresh: the forms table's summary counts only Inbox responses
// (not spam, not hidden over_quota) and only the workspace's own.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(5))));
const def: FormDefinition = {
  layout: "single",
  questions: [{ id: "name", type: "short_text", label: "Name", required: false }],
};

let drop: () => Promise<void>;
let client: Client;
let db: Db;

beforeAll(async () => {
  const created = await createTestDatabase();
  drop = created.drop;
  client = new Client({ connectionString: created.url });
  await client.connect();
  db = drizzle(client);
});

afterAll(async () => {
  await client.end();
  await drop();
});

async function workspace(): Promise<WorkspaceId> {
  const id = uuidv7();
  await db
    .insert(user)
    .values({ id, name: "Test", email: `${id}@example.test`, emailVerified: true });
  return (await ensureWorkspace(db, id)).id;
}

async function liveForm(ws: WorkspaceId, name: string) {
  const slug = `act-${uuidv7().slice(-12)}`;
  const p = await createProject(ws, db, "pro", { name: "Site", slug });
  if (!p.ok) throw new Error(p.error);
  const f = await createForm(ws, db, { projectId: p.project.id, name, draft: def });
  if (!f.ok) throw new Error(f.error);
  const r = await publishForm(ws, db, key, "free", { id: f.id, revision: 0 });
  if (!r.ok) throw new Error(r.error);
  return { ws, id: f.id, versionId: r.versionId, projectId: p.project.id };
}

async function store(
  f: Awaited<ReturnType<typeof liveForm>>,
  now: Date,
  over: Partial<NewSubmission> = {},
) {
  const out = await storeSubmission(db, f.ws, {
    formId: f.id,
    versionId: f.versionId,
    idempotencyKey: uuidv7(),
    answers: { name: "Ann" },
    hidden: {},
    variables: {},
    spam: false,
    uploads: [],
    responsesLimit: 1000,
    submissionFileBytes: 1000,
    now,
    ...over,
  });
  if (!out.ok || out.duplicate) throw new Error("not stored");
  return out;
}

describe("the forms table's summary", () => {
  it("counts only Inbox responses of the workspace's own forms", async () => {
    const wsA = await workspace();
    const wsB = await workspace();
    const a1 = await liveForm(wsA, "Waitlist");
    const a2 = await liveForm(wsA, "Survey");
    const b1 = await liveForm(wsB, "Other");
    const old = new Date(Date.now() - 10 * 86_400_000);
    const recent = new Date(Date.now() - 60_000);

    await store(a1, old);
    await store(a1, recent);
    await store(a1, recent, { spam: true });
    await store(a1, recent, { responsesLimit: 0 }); // over_quota: hidden
    await store(b1, recent);

    const stats = await formResponseStats(wsA, db);
    expect(stats.get(a1.id)?.responses).toBe(2);
    expect(stats.get(a1.id)?.lastAt?.getTime()).toBe(recent.getTime());
    expect(stats.has(a2.id)).toBe(false);
    expect(stats.has(b1.id)).toBe(false);
  });

  it("is empty for a workspace with no responses", async () => {
    const ws = await workspace();
    expect((await formResponseStats(ws, db)).size).toBe(0);
  });
});
