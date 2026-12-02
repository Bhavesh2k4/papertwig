// Usage: node --env-file=.env db/checks.ts
// Input validation and tenant isolation checks against DATABASE_URL (local Docker).
// Spike waiver: a plain script instead of Vitest (see docs/DECISIONS.md).
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { PingCreate, PingQuery } from "../app/api/ping/input.ts";
import { getPing, insertPing } from "./pings.ts";

let failed = false;
function check(name: string, ok: boolean): void {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}`);
  if (!ok) failed = true;
}

// Input validation
check("body accepted", PingCreate.safeParse({ body: "hello" }).success);
check("body trimmed", PingCreate.safeParse({ body: "  hi  " }).data?.body === "hi");
check("empty body rejected", !PingCreate.safeParse({ body: "   " }).success);
check("missing body rejected", !PingCreate.safeParse({}).success);
check("201-char body rejected", !PingCreate.safeParse({ body: "x".repeat(201) }).success);
check("200-char body accepted", PingCreate.safeParse({ body: "x".repeat(200) }).success);
check("extra workspaceId field ignored", !("workspaceId" in (PingCreate.safeParse({ body: "a", workspaceId: "x" }).data ?? {})));
check("uuid id accepted", PingQuery.safeParse({ id: uuidv7() }).success);
check("malformed id rejected", !PingQuery.safeParse({ id: "1 or 1=1" }).success);

// Tenant isolation
const url = process.env.DATABASE_URL;
if (!url) throw new Error("DATABASE_URL is not set");
const client = new Client({ connectionString: url });
await client.connect();
try {
  const db = drizzle(client);
  const workspaceA = uuidv7();
  const workspaceB = uuidv7();

  const a = await insertPing(workspaceA, db, "from A");
  check("A reads its own row", (await getPing(workspaceA, db, a.id))?.body === "from A");
  check("B cannot read A's row", (await getPing(workspaceB, db, a.id)) === null);

  const b = await insertPing(workspaceB, db, "from B");
  check("B's write lands in B", b.workspaceId === workspaceB);
  check("A cannot read B's row", (await getPing(workspaceA, db, b.id)) === null);
  check("unknown id returns null", (await getPing(workspaceA, db, uuidv7())) === null);
} finally {
  await client.end();
}

process.exit(failed ? 1 : 0);
