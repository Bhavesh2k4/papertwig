import { importSealKey, MAX_ATTEMPTS, PermanentError, unseal } from "@papertwig/core";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  type Db,
  findStaleOutbox,
  insertOutbox,
  type OutboxHandlers,
  type OutboxJob,
  processOutboxMessage,
} from "./outbox.ts";
import { outbox } from "./schema/outbox.ts";
import { createTestDatabase } from "./test-database.ts";

const KEY = btoa(String.fromCharCode(...new Uint8Array(32).fill(7)));
const OTHER_KEY = btoa(String.fromCharCode(...new Uint8Array(32).fill(8)));
const data = { email: "person@example.test", url: "https://app.example/verify?token=secret" };

let drop: () => Promise<void>;
let url: string;
const clients: Client[] = [];
let db: Db;
let key: CryptoKey;

async function connect(): Promise<Db> {
  const client = new Client({ connectionString: url });
  await client.connect();
  clients.push(client);
  return drizzle(client);
}

async function row(id: string) {
  const [r] = await db.select().from(outbox).where(eq(outbox.id, id));
  if (!r) throw new Error("row missing");
  return r;
}

function recording(fn?: (job: OutboxJob) => Promise<void>) {
  const jobs: OutboxJob[] = [];
  const record = async (job: OutboxJob) => {
    jobs.push(job);
    await fn?.(job);
  };
  const handlers: OutboxHandlers = {
    "auth.magic_link": record,
    "form.snapshot": record,
    "snapshot.delete": record,
    "files.delete": record,
    "workspace.response_digest": record,
    "waitlist.verify_email": record,
    "form.email_code": record,
    "waitlist.positions": record,
    "webhook.fanout": record,
    "domain.check": record,
    "domain.remove": record,
    "usage.views_notice": record,
    "usage.responses_notice": record,
    "usage.views_alert": record,
    "response.notify": record,
    "response.thank_you": record,
    "workspace.invite": record,
    "board.snapshot": record,
    "board.delete": record,
    "board.verify_email": record,
    "changelog.notify": record,
    "board.digest": record,
    "webhook.feedback": record,
    "wall.snapshot": record,
    "wall.delete": record,
    "testimonial.posts_gone": record,
    "testimonial.payments_refused": record,
    "testimonial.invite": record,
  };
  return { jobs, handlers };
}

beforeAll(async () => {
  ({ url, drop } = await createTestDatabase());
  db = await connect();
  key = await importSealKey(KEY);
});

afterAll(async () => {
  await Promise.all(clients.map((c) => c.end()));
  await drop();
});

describe("insertOutbox", () => {
  it("stores the payload sealed, never in plain text", async () => {
    const { id } = await insertOutbox(null, db, key, "auth.magic_link", data);
    const r = await row(id);
    const raw = JSON.stringify(r.payload);
    expect(raw).not.toContain("person@example.test");
    expect(raw).not.toContain("secret");
    expect(await unseal(key, id, r.payload)).toEqual(data);
    expect(r).toMatchObject({ attempts: 0, processedAt: null, workspaceId: null });
  });

  it("refuses a non-auth topic without a workspace (check constraint)", async () => {
    await expect(
      db.execute(
        sql`insert into outbox (id, topic, payload) values (${uuidv7()}, 'form.alert', '{}')`,
      ),
    ).rejects.toThrow();
  });
});

describe("processOutboxMessage", () => {
  it("runs the handler once, clears the payload and marks the row done", async () => {
    const { id } = await insertOutbox(null, db, key, "auth.magic_link", data);
    const { jobs, handlers } = recording();
    expect(await processOutboxMessage(db, key, { id }, handlers)).toBe("done");
    expect(jobs).toEqual([{ id, workspaceId: null, topic: "auth.magic_link", attempts: 1, data }]);
    const r = await row(id);
    expect(r.payload).toBeNull();
    expect(r.processedAt).not.toBeNull();
    expect(r.attempts).toBe(1);

    expect(await processOutboxMessage(db, key, { id }, handlers)).toBe("skipped_processed");
    expect(jobs).toHaveLength(1);
  });

  it("acknowledges malformed and unknown messages without running anything", async () => {
    const { jobs, handlers } = recording();
    expect(await processOutboxMessage(db, key, { id: "nope" }, handlers)).toBe("invalid");
    expect(await processOutboxMessage(db, key, "x", handlers)).toBe("invalid");
    expect(await processOutboxMessage(db, key, { id: uuidv7() }, handlers)).toBe("skipped_missing");
    expect(jobs).toHaveLength(0);
  });

  it("records a retry and keeps the payload when the handler fails", async () => {
    const { id } = await insertOutbox(null, db, key, "auth.magic_link", data);
    const failing = recording(async () => {
      throw new TypeError("network");
    });
    await expect(processOutboxMessage(db, key, { id }, failing.handlers)).rejects.toThrow(
      "network",
    );
    const r = await row(id);
    expect(r).toMatchObject({ attempts: 1, processedAt: null, lastErrorCode: "retry:TypeError" });
    expect(r.payload).not.toBeNull();

    const ok = recording();
    expect(await processOutboxMessage(db, key, { id }, ok.handlers)).toBe("done");
    expect(ok.jobs[0]?.attempts).toBe(2);
  });

  it("stops on a permanent error and clears the payload", async () => {
    const { id } = await insertOutbox(null, db, key, "auth.magic_link", data);
    const { handlers } = recording(async () => {
      throw new PermanentError("validation_error");
    });
    expect(await processOutboxMessage(db, key, { id }, handlers)).toBe("failed_permanent");
    const r = await row(id);
    expect(r).toMatchObject({ lastErrorCode: "permanent:validation_error", payload: null });
    expect(r.processedAt).not.toBeNull();
  });

  it("treats a payload it cannot open as permanent", async () => {
    const { id } = await insertOutbox(
      null,
      db,
      await importSealKey(OTHER_KEY),
      "auth.magic_link",
      data,
    );
    const { jobs, handlers } = recording();
    expect(await processOutboxMessage(db, key, { id }, handlers)).toBe("failed_permanent");
    expect(jobs).toHaveLength(0);
    expect((await row(id)).lastErrorCode).toBe("permanent:unsealable");
  });

  it("treats an unknown topic as permanent", async () => {
    const id = uuidv7();
    await db.insert(outbox).values({ id, workspaceId: "w1", topic: "nope.topic", payload: {} });
    const { jobs, handlers } = recording();
    expect(await processOutboxMessage(db, key, { id }, handlers)).toBe("failed_permanent");
    expect(jobs).toHaveLength(0);
    expect((await row(id)).lastErrorCode).toBe("permanent:unknown_topic");
  });

  it("runs a job once when two consumers get the same message at the same time", async () => {
    const { id } = await insertOutbox(null, db, key, "auth.magic_link", data);
    const [a, b] = [await connect(), await connect()];
    let effects = 0;
    const { handlers } = recording(async () => {
      effects++;
      await new Promise((r) => setTimeout(r, 200));
    });
    const results = await Promise.all([
      processOutboxMessage(a, key, { id }, handlers),
      processOutboxMessage(b, key, { id }, handlers),
    ]);
    expect(results.sort()).toEqual(["done", "skipped_processed"]);
    expect(effects).toBe(1);
  });
});

describe("findStaleOutbox", () => {
  it("returns old unprocessed rows with attempts left, oldest first", async () => {
    await db.delete(outbox);
    const old = await insertOutbox(null, db, key, "auth.magic_link", data);
    const older = await insertOutbox(null, db, key, "auth.magic_link", data);
    const fresh = await insertOutbox(null, db, key, "auth.magic_link", data);
    const spent = await insertOutbox(null, db, key, "auth.magic_link", data);
    const done = await insertOutbox(null, db, key, "auth.magic_link", data);
    const age = (id: string, minutes: number) =>
      db
        .update(outbox)
        .set({ createdAt: sql`now() - make_interval(mins => ${minutes})` })
        .where(eq(outbox.id, id));
    await age(old.id, 5);
    await age(older.id, 10);
    await age(spent.id, 10);
    await age(done.id, 10);
    await db.update(outbox).set({ attempts: MAX_ATTEMPTS }).where(eq(outbox.id, spent.id));
    await db.update(outbox).set({ processedAt: sql`now()` }).where(eq(outbox.id, done.id));

    expect(await findStaleOutbox(db, 2 * 60_000, 50)).toEqual([older.id, old.id]);
    expect(await findStaleOutbox(db, 2 * 60_000, 1)).toEqual([older.id]);
    expect(await findStaleOutbox(db, 2 * 60_000, 50)).not.toContain(fresh.id);
  });
});
