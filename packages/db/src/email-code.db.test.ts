import { type FormDefinition, importSealKey, unseal } from "@papertwig/core";
import {
  CODE_AGAIN_MS,
  CODE_KEPT_MS,
  CODE_LIVE_MS,
  CODE_TRIES,
  CODES_PER_ADDRESS,
  EmailCodePayload,
} from "@papertwig/core/email-code";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  checkEmailCode,
  deleteOldEmailCodes,
  isEmailConfirmed,
  keepProvedEmail,
  sendEmailCode,
} from "./email-code.ts";
import { createForm } from "./form.ts";
import type { Db } from "./outbox.ts";
import { createProject } from "./project.ts";
import { user } from "./schema/auth.ts";
import { emailCode, form } from "./schema/form.ts";
import { outbox } from "./schema/outbox.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { ensureWorkspace } from "./workspace.ts";

const key = await importSealKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(7))));
const NOW = new Date("2026-12-26T10:00:00Z");
const after = (ms: number) => new Date(NOW.getTime() + ms);
const draft: FormDefinition = {
  layout: "steps",
  questions: [{ id: "mail", type: "email", label: "Email", required: true, verify: true }],
};

let drop: () => Promise<void>;
let url: string;
const clients: Client[] = [];
let db: Db;

async function connect(): Promise<Db> {
  const client = new Client({ connectionString: url });
  await client.connect();
  clients.push(client);
  return drizzle(client);
}

async function newForm(): Promise<{ ws: WorkspaceId; formId: string }> {
  const id = uuidv7();
  await db
    .insert(user)
    .values({ id, name: "Test", email: `${id}@example.test`, emailVerified: true });
  const ws = (await ensureWorkspace(db, id)).id;
  const slug = `code-${uuidv7().slice(-12)}`;
  const p = await createProject(ws, db, "pro", { name: "Site", slug });
  if (!p.ok) throw new Error(p.error);
  const f = await createForm(ws, db, { projectId: p.project.id, name: "Apply", draft });
  if (!f.ok) throw new Error(f.error);
  return { ws, formId: f.id };
}
type Form = Awaited<ReturnType<typeof newForm>>;

const send = (f: Form, now = NOW, email = "ada@example.com", on: Db = db) =>
  sendEmailCode(on, f.ws, { place: { formId: f.formId }, name: "Apply", email, key, now });

/** Sends a code and reads it from its sealed job, as the email would show it. */
async function sent(f: Form, now = NOW, email?: string) {
  const r = await send(f, now, email);
  if (!r.ok) throw new Error(r.error);
  const [row] = await db.select().from(outbox).where(eq(outbox.id, r.jobId));
  expect(row).toMatchObject({ workspaceId: f.ws, topic: "form.email_code" });
  const payload = EmailCodePayload.parse(await unseal(key, r.jobId, row?.payload));
  return { id: r.id, code: payload.code, payload };
}
const guess = (f: Form, id: string, code: string, now = NOW, on: Db = db) =>
  checkEmailCode(on, f.ws, { place: { formId: f.formId }, id, code, now });
const wrong = (code: string) => (code === "000000" ? "000001" : "000000");
const confirmed = (f: Form, id: string, email = "ada@example.com", now = NOW) =>
  isEmailConfirmed(db, f.ws, { place: { formId: f.formId }, id, email, now });

beforeAll(async () => {
  ({ url, drop } = await createTestDatabase());
  db = await connect();
});

afterAll(async () => {
  await Promise.all(clients.map((c) => c.end()));
  await drop();
});

describe("email codes", () => {
  it("confirms the address with the right code, storing only its hash", async () => {
    const f = await newForm();
    const { id, code, payload } = await sent(f);
    expect(payload).toMatchObject({ email: "ada@example.com", formName: "Apply" });
    const [row] = await db.select().from(emailCode).where(eq(emailCode.id, id));
    expect(JSON.stringify(row)).not.toContain(code);
    expect(await confirmed(f, id)).toBe(false);
    expect(await guess(f, id, wrong(code))).toBe("wrong");
    expect(await guess(f, id, code)).toBe("ok");
    expect(await confirmed(f, id)).toBe(true);
    // Only for that address, and for a day.
    expect(await confirmed(f, id, "eve@example.com")).toBe(false);
    expect(await confirmed(f, id, undefined, after(CODE_KEPT_MS))).toBe(false);
  });

  it("stops after five guesses, even with the right code, and when all come at once", async () => {
    const f = await newForm();
    const { id, code } = await sent(f);
    const dbs = await Promise.all(Array.from({ length: 8 }, connect));
    const all = await Promise.all(dbs.map((d) => guess(f, id, wrong(code), NOW, d)));
    expect(all.filter((r) => r === "wrong")).toHaveLength(CODE_TRIES - 1);
    expect(await guess(f, id, code)).toBe("expired");
    expect(await confirmed(f, id)).toBe(false);
  });

  it("stops working after ten minutes", async () => {
    const f = await newForm();
    const { id, code } = await sent(f);
    expect(await guess(f, id, code, after(CODE_LIVE_MS))).toBe("expired");
  });

  it("sends to one address every half minute at most, and five times an hour", async () => {
    const f = await newForm();
    await sent(f);
    expect(await send(f, after(CODE_AGAIN_MS - 1))).toEqual({ ok: false, error: "too_soon" });
    for (let i = 1; i < CODES_PER_ADDRESS; i++) await sent(f, after(i * 60_000));
    expect(await send(f, after(10 * 60_000))).toEqual({ ok: false, error: "too_many" });
    expect((await send(f, after(10 * 60_000), "bo@example.com")).ok).toBe(true);
    expect((await send(f, after(61 * 60_000))).ok).toBe(true);
  });

  it("sends one code when two are asked for at once", async () => {
    const f = await newForm();
    const [a, b] = await Promise.all([connect(), connect()]);
    const both = await Promise.all([send(f, NOW, undefined, a), send(f, NOW, undefined, b)]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
  });

  it("workspace A cannot use, check or be slowed by B's codes", async () => {
    const [a, b] = [await newForm(), await newForm()];
    const { id, code } = await sent(b);
    expect(await guess(a, id, code)).toBe("expired");
    // A's workspace with B's form reaches nothing either.
    expect(await guess({ ws: a.ws, formId: b.formId }, id, code)).toBe("expired");
    expect(await guess(b, id, code)).toBe("ok");
    expect(await confirmed(a, id)).toBe(false);
    expect(await confirmed({ ws: a.ws, formId: b.formId }, id)).toBe(false);
    await expect(send({ ws: a.ws, formId: b.formId })).rejects.toThrow();
    expect((await send(a)).ok).toBe(true);
  });

  it("deletes codes after a day", async () => {
    const f = await newForm();
    const { id } = await sent(f);
    await deleteOldEmailCodes(db, after(CODE_KEPT_MS - 1));
    expect(await db.select().from(emailCode).where(eq(emailCode.id, id))).toHaveLength(1);
    await deleteOldEmailCodes(db, after(CODE_KEPT_MS + 1));
    expect(await db.select().from(emailCode).where(eq(emailCode.id, id))).toHaveLength(0);
  });
});

describe("a code for a project's testimonial page", () => {
  it("counts for that page only, never for a form of the same workspace", async () => {
    const f = await newForm();
    const [{ projectId } = { projectId: "" }] = await db
      .select({ projectId: form.projectId })
      .from(form)
      .where(eq(form.id, f.formId));
    const place = { projectId };
    const email = "buyer@example.com";
    const sent = await sendEmailCode(db, f.ws, { place, name: "Acme", email, key, now: NOW });
    if (!sent.ok) throw new Error(sent.error);
    const [row] = await db.select().from(emailCode).where(eq(emailCode.id, sent.id));
    expect(row).toMatchObject({ projectId, formId: null });
    await db.update(emailCode).set({ confirmedAt: NOW }).where(eq(emailCode.id, sent.id));
    const is = (where: { projectId: string } | { formId: string }) =>
      isEmailConfirmed(db, f.ws, { place: where, id: sent.id, email, now: NOW });
    expect(await is(place)).toBe(true);
    expect(await is({ formId: f.formId })).toBe(false);
    expect(await is({ projectId: uuidv7() })).toBe(false);
  });
});

describe("keepProvedEmail", () => {
  it("counts as a code typed in, for that form and address, for a day", async () => {
    const [a, b] = [await newForm(), await newForm()];
    const place = { formId: a.formId };
    const email = "ada@gmail.com";
    const id = await keepProvedEmail(db, a.ws, { place, email, now: NOW });
    const proved = (f: Form, over: object = {}) =>
      isEmailConfirmed(db, f.ws, { place: { formId: f.formId }, id, email, now: NOW, ...over });
    expect(await proved(a)).toBe(true);
    expect(await proved(a, { email: "eve@gmail.com" })).toBe(false);
    expect(await proved(a, { now: after(CODE_KEPT_MS + 1) })).toBe(false);
    expect(await proved(b)).toBe(false);
    // It takes no guesses.
    expect(await checkEmailCode(db, a.ws, { place, id, code: "123456", now: NOW })).toBe("expired");
  });
});
