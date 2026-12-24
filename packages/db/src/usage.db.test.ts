import { currentPeriod } from "@papertwig/core";
import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "./outbox.ts";
import { organization, user } from "./schema/auth.ts";
import { usageCounter } from "./schema/usage.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { addUsage, getUsage } from "./usage.ts";
import { ensureWorkspace } from "./workspace.ts";

let drop: () => Promise<void>;
let url: string;
const clients: Client[] = [];
let db: Db;
const PERIOD = "2026-12";

async function connect(): Promise<Db> {
  const client = new Client({ connectionString: url });
  await client.connect();
  clients.push(client);
  return drizzle(client);
}

async function workspace(): Promise<WorkspaceId> {
  const id = uuidv7();
  await db
    .insert(user)
    .values({ id, name: "Test", email: `${id}@example.test`, emailVerified: true });
  return (await ensureWorkspace(db, id)).id;
}

beforeAll(async () => {
  ({ url, drop } = await createTestDatabase());
  db = await connect();
});

afterAll(async () => {
  await Promise.all(clients.map((c) => c.end()));
  await drop();
});

describe("usage counter", () => {
  it("a month with no row has used nothing", async () => {
    expect(await getUsage(await workspace(), db, "responses", PERIOD)).toBe(0);
  });

  it("adds and returns the new total; months and metrics are separate", async () => {
    const ws = await workspace();
    expect(await addUsage(ws, db, "responses", PERIOD)).toBe(1);
    expect(await addUsage(ws, db, "responses", PERIOD, 4)).toBe(5);
    expect(await addUsage(ws, db, "responses", "2027-01")).toBe(1);
    expect(await addUsage(ws, db, "views", PERIOD, 10)).toBe(10);
    expect(await getUsage(ws, db, "responses", PERIOD)).toBe(5);
    expect(await getUsage(ws, db, "views", "2027-01")).toBe(0);
  });

  it("loses no count when 20 adds arrive at once", async () => {
    const ws = await workspace();
    const conns = await Promise.all(Array.from({ length: 5 }, () => connect()));
    await Promise.all(
      Array.from({ length: 20 }, (_, i) => addUsage(ws, conns[i % 5] ?? db, "responses", PERIOD)),
    );
    expect(await getUsage(ws, db, "responses", PERIOD)).toBe(20);
  });

  it("refuses an amount that is not a positive count", async () => {
    const ws = await workspace();
    for (const amount of [0, -1, 1.5]) {
      await expect(addUsage(ws, db, "views", PERIOD, amount)).rejects.toThrow(RangeError);
    }
    expect(await getUsage(ws, db, "views", PERIOD)).toBe(0);
  });

  it("the database refuses a bad metric, period or negative count", async () => {
    const ws = await workspace();
    const row = { workspaceId: ws, metric: "views", period: PERIOD, count: 1 };
    await expect(db.insert(usageCounter).values({ ...row, metric: "clicks" })).rejects.toThrow();
    await expect(db.insert(usageCounter).values({ ...row, period: "2026-13" })).rejects.toThrow();
    await expect(db.insert(usageCounter).values({ ...row, count: -1 })).rejects.toThrow();
    await expect(
      db.insert(usageCounter).values({ ...row, workspaceId: uuidv7() }),
    ).rejects.toThrow();
  });

  it("uses the current UTC month as its period format", async () => {
    const ws = await workspace();
    expect(await addUsage(ws, db, "views", currentPeriod(new Date()))).toBe(1);
  });

  it("goes with its workspace when the workspace is deleted", async () => {
    const ws = await workspace();
    await addUsage(ws, db, "responses", PERIOD);
    await db.delete(organization).where(eq(organization.id, ws));
    expect(await db.select().from(usageCounter).where(eq(usageCounter.workspaceId, ws))).toEqual(
      [],
    );
  });
});

// AGENTS.md: each tenant table proves workspace A cannot read or write B's rows.
describe("usage counter isolation", () => {
  it("A neither sees nor changes B's counts", async () => {
    const [a, b] = [await workspace(), await workspace()];
    await addUsage(b, db, "responses", PERIOD, 7);
    expect(await getUsage(a, db, "responses", PERIOD)).toBe(0);
    expect(await addUsage(a, db, "responses", PERIOD)).toBe(1);
    expect(await getUsage(b, db, "responses", PERIOD)).toBe(7);
  });
});
