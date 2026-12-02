// Usage: node --env-file=.env db/outbox-checks.ts
// Outbox crypto, transaction, isolation, idempotency and sweeper checks against
// DATABASE_URL (local Docker only: it deletes the rows it creates).
// Spike waiver: a plain script instead of Vitest (see docs/DECISIONS.md).
import { eq, inArray, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { isPermanentEmailError } from "../lib/email.ts";
import { importOutboxKey, openPayload, sealPayload } from "../lib/outbox-crypto.ts";
import {
  findStale,
  insertOutbox,
  MAX_ATTEMPTS,
  type OutboxHandlers,
  type OutboxJob,
  PermanentError,
  processOutboxMessage,
} from "./outbox.ts";
import { outbox, spikeEffect, spikePing } from "./schema.ts";

let failed = false;
function check(name: string, ok: boolean): void {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failed = true;
}
async function throws(p: Promise<unknown>): Promise<boolean> {
  try {
    await p;
    return false;
  } catch {
    return true;
  }
}

const KEY_B64 = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
const OTHER_KEY_B64 = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64");
const key = await importOutboxKey(KEY_B64);

// Crypto
const sealed = await sealPayload(key, "row-1", { url: "https://x.test/verify?token=secret" });
check("seal/open round trip", JSON.stringify(await openPayload(key, "row-1", sealed)) === '{"url":"https://x.test/verify?token=secret"}');
check("wrong key fails", await throws(openPayload(await importOutboxKey(OTHER_KEY_B64), "row-1", sealed)));
check("ciphertext bound to row (other aad fails)", await throws(openPayload(key, "row-2", sealed)));
check("malformed sealed value fails", await throws(openPayload(key, "row-1", { v: 1, iv: "x" })));
check("16-byte key rejected", await throws(importOutboxKey(Buffer.alloc(16).toString("base64"))));
check("empty key rejected", await throws(importOutboxKey("")));

// Email error classification (4xx except 429 is permanent)
check("422 permanent", isPermanentEmailError({ statusCode: 422 }));
check("403 permanent", isPermanentEmailError({ statusCode: 403 }));
check("429 retried", !isPermanentEmailError({ statusCode: 429 }));
check("500 retried", !isPermanentEmailError({ statusCode: 500 }));
check("unknown status retried", !isPermanentEmailError({ statusCode: null }));

const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const c1 = new Client({ connectionString: url });
const c2 = new Client({ connectionString: url });
const effects = new Client({ connectionString: url }); // stands in for an external API
await Promise.all([c1.connect(), c2.connect(), effects.connect()]);
const db = drizzle(c1);
const db2 = drizzle(c2);
const effectDb = drizzle(effects);
const created: string[] = [];

// The spike effect: committed outside the consumer's transaction, keyed by outbox id,
// like an email API with an idempotency key.
let handlerCalls = 0;
let seenJobs: OutboxJob[] = [];
let failAfterEffect = false;
const handlers: OutboxHandlers = {
  "spike.effect": async (job) => {
    handlerCalls++;
    seenJobs.push(job);
    await effectDb.insert(spikeEffect).values({ outboxId: job.id }).onConflictDoNothing();
    if (failAfterEffect) throw new Error("forced failure after effect");
  },
  "auth.magic_link": async () => {
    throw new PermanentError("invalid_from_address");
  },
  "spike.snapshot": async () => {
    throw new Error("not used in these checks");
  },
};
async function effectCount(id: string): Promise<number> {
  return (await db.select().from(spikeEffect).where(eq(spikeEffect.outboxId, id))).length;
}
async function row(id: string) {
  return (await db.select().from(outbox).where(eq(outbox.id, id)))[0];
}
async function add(workspaceId: string | null, topic: "spike.effect" | "auth.magic_link", data: unknown): Promise<string> {
  const { id } = await insertOutbox(workspaceId, db, key, topic, data);
  created.push(id);
  return id;
}

try {
  const workspaceA = uuidv7();
  const workspaceB = uuidv7();

  // Transactions: the outbox row commits or rolls back with the business write.
  let rolledBackId = "";
  await db
    .transaction(async (tx) => {
      await tx.insert(spikePing).values({ id: uuidv7(), workspaceId: workspaceA, body: "rolled back" });
      rolledBackId = (await insertOutbox(workspaceA, tx, key, "spike.effect", { n: 1 })).id;
      throw new Error("rollback");
    })
    .catch(() => undefined);
  check("rolled-back transaction leaves no outbox row", rolledBackId !== "" && (await row(rolledBackId)) === undefined);
  let committedPing = "";
  const committedId = await db.transaction(async (tx) => {
    committedPing = uuidv7();
    await tx.insert(spikePing).values({ id: committedPing, workspaceId: workspaceA, body: "committed" });
    return (await insertOutbox(workspaceA, tx, key, "spike.effect", { n: 2 })).id;
  });
  created.push(committedId);
  const pingLanded = (await db.select().from(spikePing).where(eq(spikePing.id, committedPing))).length === 1;
  check("committed transaction keeps both rows", pingLanded && (await row(committedId)) !== undefined);

  // Stored payload is sealed
  const magicId = await add(null, "auth.magic_link", { email: "ana@example.com", url: "https://x.test/verify?token=tok123" });
  const stored = JSON.stringify((await row(magicId))?.payload);
  check("stored payload has no plaintext token or email", !stored.includes("tok123") && !stored.includes("ana@example.com"));
  check("system topic allowed without workspace", (await row(magicId))?.workspaceId === null);
  check("tenant topic without workspace rejected by DB", await throws(add(null, "spike.effect", { n: 3 })));

  // Bad messages are acknowledged, not thrown
  check("malformed message -> invalid", (await processOutboxMessage(db, key, { id: "1 or 1=1" }, handlers)) === "invalid");
  check("missing body -> invalid", (await processOutboxMessage(db, key, null, handlers)) === "invalid");
  check("unknown id -> skipped_missing", (await processOutboxMessage(db, key, { id: uuidv7() }, handlers)) === "skipped_missing");

  // Happy path and tenant isolation: the job's workspace comes from the row, never the message.
  const aId = await add(workspaceA, "spike.effect", { n: 4 });
  seenJobs = [];
  const r1 = await processOutboxMessage(db, key, { id: aId, workspaceId: workspaceB, topic: "auth.magic_link" }, handlers);
  check("happy path -> done", r1 === "done");
  check("handler got A's workspace, not B from the message", seenJobs.length === 1 && seenJobs[0]?.workspaceId === workspaceA);
  check("handler got the row's topic and decrypted data", seenJobs[0]?.topic === "spike.effect" && JSON.stringify(seenJobs[0]?.data) === '{"n":4}');
  const aRow = await row(aId);
  check("processed_at set, payload cleared, attempts 1", aRow?.processedAt !== null && aRow?.payload === null && aRow?.attempts === 1);
  check("redelivery after done -> skipped, effect still 1", (await processOutboxMessage(db, key, { id: aId }, handlers)) === "skipped_processed" && (await effectCount(aId)) === 1);

  // Forced failure after the side effect: retry does not repeat it.
  const fId = await add(workspaceA, "spike.effect", { n: 5 });
  failAfterEffect = true;
  check("forced failure throws (message will retry)", await throws(processOutboxMessage(db, key, { id: fId }, handlers)));
  failAfterEffect = false;
  const fRow = await row(fId);
  check("after failure: unprocessed, attempts 1, error code recorded", fRow?.processedAt === null && fRow?.attempts === 1 && fRow?.lastErrorCode === "retry:Error");
  check("after failure: payload kept for retry", fRow?.payload !== null);
  check("retry -> done", (await processOutboxMessage(db, key, { id: fId }, handlers)) === "done");
  check("retry did not repeat the effect (1 effect)", (await effectCount(fId)) === 1);
  check("attempts 2 after retry", (await row(fId))?.attempts === 2);

  // Two consumers at once on the same message: handler runs once.
  const cId = await add(workspaceB, "spike.effect", { n: 6 });
  handlerCalls = 0;
  const [x, y] = await Promise.all([
    processOutboxMessage(db, key, { id: cId }, handlers),
    processOutboxMessage(db2, key, { id: cId }, handlers),
  ]);
  check("concurrent: one done, one skipped", [x, y].sort().join(",") === "done,skipped_processed");
  check("concurrent: handler called once, one effect", handlerCalls === 1 && (await effectCount(cId)) === 1);

  // Permanent failure: acknowledged, recorded, payload cleared, never retried.
  const pRes = await processOutboxMessage(db, key, { id: magicId }, handlers);
  const pRow = await row(magicId);
  check("permanent error -> failed_permanent", pRes === "failed_permanent");
  check("permanent: processed, code recorded, payload cleared", pRow?.processedAt !== null && pRow?.lastErrorCode === "permanent:invalid_from_address" && pRow?.payload === null);

  // Wrong key: retryable failure, nothing processed.
  const kId = await add(workspaceA, "spike.effect", { n: 7 });
  check("wrong key throws, row stays unprocessed", (await throws(processOutboxMessage(db, await importOutboxKey(OTHER_KEY_B64), { id: kId }, handlers))) && (await row(kId))?.processedAt === null);

  // Sweeper
  const stale = await add(workspaceA, "spike.effect", { n: 8 });
  const fresh = await add(workspaceA, "spike.effect", { n: 9 });
  const exhausted = await add(workspaceA, "spike.effect", { n: 10 });
  await db.update(outbox).set({ createdAt: sql`now() - interval '10 minutes'` }).where(inArray(outbox.id, [stale, exhausted, aId, kId]));
  await db.update(outbox).set({ attempts: MAX_ATTEMPTS }).where(eq(outbox.id, exhausted));
  const found = await findStale(db, 2 * 60_000, 1000);
  check("sweeper finds stale unprocessed rows", found.includes(stale) && found.includes(kId));
  check("sweeper skips fresh rows", !found.includes(fresh));
  check("sweeper skips processed rows", !found.includes(aId));
  check("sweeper skips rows out of attempts", !found.includes(exhausted));
  check("sweeper respects the limit", (await findStale(db, 2 * 60_000, 1)).length <= 1);
} finally {
  if (created.length) {
    await db.delete(spikeEffect).where(inArray(spikeEffect.outboxId, created));
    await db.delete(outbox).where(inArray(outbox.id, created));
  }
  await Promise.all([c1.end(), c2.end(), effects.end()]);
}

process.exit(failed ? 1 : 0);
