import { type FormDefinition, importSealKey } from "@papertwig/core";
import { inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createForm, publishForm } from "./form.ts";
import type { Db } from "./outbox.ts";
import { createProject } from "./project.ts";
import { type NewSubmission, storeSubmission } from "./public-submission.ts";
import { acceptedBetween, addressAnsweredBetween, readResponseForEmail } from "./response-email.ts";
import { user } from "./schema/auth.ts";
import { outbox } from "./schema/outbox.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { ensureWorkspace } from "./workspace.ts";

// Phase 6 slice 4b: an accepted response queues its instant and thank-you emails; the jobs
// read the response, the hour's count and the day's repeats within one workspace only.

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(7))));
const def: FormDefinition = {
  layout: "single",
  questions: [{ id: "mail", type: "email", label: "Email", required: false }],
  settings: { notify: true, thankYou: { on: true } },
};
const T = new Date("2026-12-17T10:00:00.000Z");
const ago = (minutes: number) => new Date(T.getTime() - minutes * 60_000);

let drop: () => Promise<void>;
let client: Client;
let db: Db;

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

async function liveForm() {
  const id = uuidv7();
  await db
    .insert(user)
    .values({ id, name: "Test", email: `${id}@example.test`, emailVerified: true });
  const ws: WorkspaceId = (await ensureWorkspace(db, id)).id;
  const p = await createProject(ws, db, "pro", { name: "Site", slug: `em-${id.slice(-12)}` });
  if (!p.ok) throw new Error(p.error);
  const f = await createForm(ws, db, { projectId: p.project.id, name: "Survey", draft: def });
  if (!f.ok) throw new Error(f.error);
  const r = await publishForm(ws, db, key, "pro", { id: f.id, revision: 0 });
  if (!r.ok) throw new Error(r.error);
  return { ws, id: f.id, versionId: r.versionId };
}
type Live = Awaited<ReturnType<typeof liveForm>>;

async function respond(f: Live, mail: string, over: Partial<NewSubmission> = {}) {
  const out = await storeSubmission(db, f.ws, {
    formId: f.id,
    versionId: f.versionId,
    idempotencyKey: uuidv7(),
    answers: { mail },
    hidden: {},
    variables: {},
    spam: false,
    uploads: [],
    responsesLimit: 100_000,
    submissionFileBytes: 1000,
    emails: { notify: true, notifyLimit: 100_000, thankYou: true, key },
    now: T,
    ...over,
  });
  if (!out.ok || out.duplicate) throw new Error("not stored");
  return out;
}

const topicsOf = (ids: string[]) =>
  ids.length === 0
    ? Promise.resolve([])
    : db.select({ topic: outbox.topic }).from(outbox).where(inArray(outbox.id, ids));

describe("storeSubmission's email jobs", () => {
  it("queues both for an accepted response, none for spam, over the quota or not asked", async () => {
    const f = await liveForm();
    const ok = await respond(f, "a@example.com");
    expect(ok.emailJobIds).toHaveLength(2);
    expect((await topicsOf(ok.emailJobIds)).map((r) => r.topic).sort()).toEqual([
      "response.notify",
      "response.thank_you",
    ]);
    const one = await respond(f, "a@example.com", {
      emails: { notify: false, notifyLimit: 100_000, thankYou: true, key },
    });
    expect((await topicsOf(one.emailJobIds)).map((r) => r.topic)).toEqual(["response.thank_you"]);
    expect((await respond(f, "a@example.com", { spam: true })).emailJobIds).toEqual([]);
    expect((await respond(f, "a@example.com", { responsesLimit: 0 })).emailJobIds).toEqual([]);
    expect((await respond(f, "a@example.com", { emails: undefined })).emailJobIds).toEqual([]);
  });

  it("stops the owners' email past the month's responses, not the thank-you, until next month", async () => {
    const f = await liveForm();
    const emails = { notify: true, notifyLimit: 2, thankYou: true, key };
    const topics = async (now: Date) => {
      const r = await respond(f, "a@example.com", { responsesLimit: null, emails, now });
      expect(r.status).toBe("accepted");
      return (await topicsOf(r.emailJobIds)).map((t) => t.topic).sort();
    };
    const both = ["response.notify", "response.thank_you"];
    expect(await topics(T)).toEqual(both);
    expect(await topics(T)).toEqual(both);
    expect(await topics(T)).toEqual(["response.thank_you"]);
    const nextMonth = new Date(Date.UTC(T.getUTCFullYear(), T.getUTCMonth() + 1, 2));
    expect(await topics(nextMonth)).toEqual(both);
  });

  it("are rows of the response's workspace", async () => {
    const f = await liveForm();
    const r = await respond(f, "a@example.com");
    const rows = await db
      .select({ ws: outbox.workspaceId })
      .from(outbox)
      .where(inArray(outbox.id, r.emailJobIds));
    expect(rows.map((x) => x.ws)).toEqual([f.ws, f.ws]);
  });
});

describe("what the email jobs read", () => {
  it("reads the response with its form and version, in its own workspace only", async () => {
    const f = await liveForm();
    const other = await liveForm();
    const r = await respond(f, "a@example.com");
    const ref = { submissionId: r.id, createdAt: T };
    expect(await readResponseForEmail(db, f.ws, ref)).toMatchObject({
      formId: f.id,
      formName: "Survey",
      projectName: "Site",
      kind: "form",
      status: "accepted",
      answers: { mail: "a@example.com" },
      schema: { settings: { notify: true } },
    });
    expect(await readResponseForEmail(db, other.ws, ref)).toBeNull();
    expect(await readResponseForEmail(db, f.ws, { ...ref, createdAt: ago(1) })).toBeNull();
  });

  it("counts the hour's accepted responses before this one, never another workspace's", async () => {
    const f = await liveForm();
    const other = await liveForm();
    await respond(f, "a@example.com", { now: ago(30) });
    await respond(f, "b@example.com", { now: ago(59) });
    await respond(f, "c@example.com", { now: ago(61) }); // more than an hour before
    await respond(f, "d@example.com", { now: ago(10), spam: true });
    await respond(f, "e@example.com", { now: T }); // this one
    await respond(other, "a@example.com", { now: ago(5) });
    expect(await acceptedBetween(db, f.ws, f.id, ago(60), T)).toBe(2);
    expect(await acceptedBetween(db, other.ws, f.id, ago(60), T)).toBe(0);
  });

  it("finds the same address that day, case and spaces aside, not the response itself", async () => {
    const f = await liveForm();
    const other = await liveForm();
    const earlier = await respond(f, "  Ada@Example.com ", { now: ago(23 * 60) });
    const now = await respond(f, "ada@example.com");
    const q = (over: object = {}) => ({
      formId: f.id,
      questionId: "mail",
      address: "ada@example.com",
      exceptId: now.id,
      since: ago(24 * 60),
      before: T,
      ...over,
    });
    expect(await addressAnsweredBetween(db, f.ws, q())).toBe(true);
    expect(await addressAnsweredBetween(db, f.ws, q({ since: ago(22 * 60) }))).toBe(false);
    expect(await addressAnsweredBetween(db, f.ws, q({ address: "bob@example.com" }))).toBe(false);
    expect(
      await addressAnsweredBetween(db, f.ws, q({ exceptId: earlier.id, before: ago(1) })),
    ).toBe(false);
    expect(await addressAnsweredBetween(db, other.ws, q())).toBe(false);
    // An answer that was spam did not get a thank-you, so it does not count.
    const g = await liveForm();
    await respond(g, "ada@example.com", { now: ago(60), spam: true });
    const later = await respond(g, "ada@example.com");
    expect(await addressAnsweredBetween(db, g.ws, q({ formId: g.id, exceptId: later.id }))).toBe(
      false,
    );
  });
});
