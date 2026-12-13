import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Db } from "./outbox.ts";
import { user } from "./schema/auth.ts";
import { recordSignupSource } from "./signup-source.ts";
import { createTestDatabase } from "./test-database.ts";

let drop: () => Promise<void>;
let client: Client;
let db: Db;

async function newUser(createdAt?: string): Promise<string> {
  const id = uuidv7();
  await db.insert(user).values({
    id,
    name: "Test",
    email: `${id}@example.test`,
    emailVerified: true,
    ...(createdAt ? { createdAt: sql`now() - ${createdAt}::interval` } : {}),
  });
  return id;
}

async function sourceOf(id: string): Promise<string | null> {
  const [row] = await db.select({ source: user.signupSource }).from(user).where(eq(user.id, id));
  return row?.source ?? null;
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

describe("recordSignupSource", () => {
  it("records the source of a new account", async () => {
    const id = await newUser();
    expect(await recordSignupSource(db, id, "badge")).toBe(true);
    expect(await sourceOf(id)).toBe("badge");
  });

  it("records it once and never overwrites it", async () => {
    const id = await newUser();
    await db.update(user).set({ signupSource: "other" }).where(eq(user.id, id));
    expect(await recordSignupSource(db, id, "badge")).toBe(false);
    expect(await sourceOf(id)).toBe("other");
  });

  it("leaves an account older than an hour alone", async () => {
    const id = await newUser("61 minutes");
    expect(await recordSignupSource(db, id, "badge")).toBe(false);
    expect(await sourceOf(id)).toBeNull();
  });

  it("writes only the given user's row", async () => {
    const mine = await newUser();
    const theirs = await newUser();
    await recordSignupSource(db, mine, "badge");
    expect(await sourceOf(theirs)).toBeNull();
  });

  it("does nothing for an unknown user", async () => {
    expect(await recordSignupSource(db, uuidv7(), "badge")).toBe(false);
  });
});
