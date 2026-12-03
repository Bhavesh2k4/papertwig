// Usage: node --env-file=.env db/submission-checks.ts
// Slice 8 checks: sample-form validation, submit order (Turnstile before the database),
// workspace from the project row, and tenant isolation of spike_submission.
// Needs DATABASE_URL (local Docker). Deletes the rows it creates.
// Spike waiver: a plain script instead of Vitest (see docs/DECISIONS.md).
import { inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { type Answers, handleSubmit, Submission } from "../lib/submission.ts";
import type { TurnstileResult } from "../lib/turnstile.ts";
import { insertProject } from "./projects.ts";
import { spikeProject, spikeSubmission } from "./schema.ts";
import { insertSubmission, listSubmissions } from "./submissions.ts";

let failed = false;
function check(name: string, ok: boolean): void {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failed = true;
}

const valid = { email: "a@example.com", name: "Ada", topic: "general", message: "Hello" };
const ok = (v: unknown) => Submission.safeParse(v).success;

// ---- Validation ----
check("zod: valid input", ok(valid));
check("zod: empty message allowed", ok({ ...valid, message: "" }));
check("zod: missing email", !ok({ ...valid, email: undefined }));
check("zod: bad email", !ok({ ...valid, email: "not-an-email" }));
check("zod: over-length email", !ok({ ...valid, email: `${"a".repeat(250)}@x.io` }));
check("zod: blank name", !ok({ ...valid, name: "   " }));
check("zod: over-length name", !ok({ ...valid, name: "a".repeat(101) }));
check("zod: over-length message", !ok({ ...valid, message: "a".repeat(2001) }));
check("zod: unknown topic", !ok({ ...valid, topic: "admin" }));
check("zod: null topic", !ok({ ...valid, topic: null }));
check("zod: extra fields dropped", (() => {
  const r = Submission.safeParse({ ...valid, workspaceId: "B", projectId: "x" });
  return r.success && !("workspaceId" in r.data) && !("projectId" in r.data);
})());

// ---- Submit order (no database) ----
function form(v: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, val] of Object.entries(v)) f.set(k, val);
  return f;
}
function spy(human: TurnstileResult, stored = true) {
  const calls = { verify: 0, store: 0 };
  return {
    calls,
    deps: {
      verifyHuman: async () => (calls.verify++, human),
      store: async (_a: Answers) => (calls.store++, stored),
    },
  };
}
const pass: TurnstileResult = { ok: true };
const fail: TurnstileResult = { ok: false, reason: "rejected", codes: ["invalid-input-response"] };

{
  const s = spy(pass);
  const out = await handleSubmit(form({ ...valid, email: "bad" }), s.deps);
  check("submit: invalid input skips Turnstile and store", out.step === "invalid" && !out.result.ok && s.calls.verify === 0 && s.calls.store === 0);
}
{
  const s = spy(fail);
  const out = await handleSubmit(form(valid), s.deps);
  check("submit: failed Turnstile stores nothing", out.step === "turnstile" && !out.result.ok && s.calls.store === 0);
}
{
  const s = spy(pass, false);
  const out = await handleSubmit(form(valid), s.deps);
  check("submit: unknown project is an error", out.step === "no_project" && !out.result.ok);
}
{
  const s = spy(pass);
  const out = await handleSubmit(form(valid), s.deps);
  check("submit: valid input is stored once", out.step === "stored" && out.result.ok && s.calls.verify === 1 && s.calls.store === 1);
}
{
  const f = form(valid);
  f.set("email", new File(["x"], "x.txt"));
  const out = await handleSubmit(f, spy(pass).deps);
  check("submit: file in a text field is invalid", out.step === "invalid");
}

// ---- Database ----
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL missing");
const client = new Client({ connectionString: url });
await client.connect();
const db = drizzle(client);
const wsA = `ws-a-${uuidv7()}`;
const wsB = `ws-b-${uuidv7()}`;
try {
  const projA = await insertProject(wsA, db, `sub-a-${Date.now()}`);
  const projB = await insertProject(wsB, db, `sub-b-${Date.now()}`);
  const answers: Answers = { email: "a@example.com", name: "Ada", topic: "general", message: "" };

  const rowA = await insertSubmission(wsA, db, projA.id, answers);
  check("db: insert into own project", rowA !== null && rowA.workspaceId === wsA && rowA.projectId === projA.id);
  // jsonb reorders keys, so compare field by field.
  const stored = Submission.safeParse(rowA?.answers);
  check("db: answers stored as given", stored.success && (Object.keys(answers) as (keyof Answers)[]).every((k) => stored.data[k] === answers[k]));

  const cross = await insertSubmission(wsB, db, projA.id, answers);
  check("db: B cannot write into A's project", cross === null);
  const cross2 = await insertSubmission(wsA, db, projB.id, answers);
  check("db: A cannot write into B's project", cross2 === null);
  const missing = await insertSubmission(wsA, db, uuidv7(), answers);
  check("db: unknown project writes nothing", missing === null);

  const listA = await listSubmissions(wsA, db);
  const listB = await listSubmissions(wsB, db);
  check("db: A sees its own row", listA.length === 1 && listA[0]?.id === rowA?.id);
  check("db: B cannot read A's rows", listB.length === 0);

  // The form's workspaceId is ignored: the store step uses the project row only.
  const out = await handleSubmit(form({ ...valid, workspaceId: wsB }), {
    verifyHuman: async () => pass,
    store: async (a) => (await insertSubmission(projA.workspaceId, db, projA.id, a)) !== null,
  });
  const after = await listSubmissions(wsA, db);
  check("db: form workspaceId ignored, row under project's workspace", out.result.ok && after.length === 2 && (await listSubmissions(wsB, db)).length === 0);
  check("db: stored answers have no workspaceId", after.every((r) => !("workspaceId" in (r.answers as object))));
} finally {
  await db.delete(spikeSubmission).where(inArray(spikeSubmission.workspaceId, [wsA, wsB]));
  await db.delete(spikeProject).where(inArray(spikeProject.workspaceId, [wsA, wsB]));
  await client.end();
}

if (failed) {
  console.log("\nSOME CHECKS FAILED");
  process.exit(1);
}
console.log("\nALL CHECKS PASSED");
