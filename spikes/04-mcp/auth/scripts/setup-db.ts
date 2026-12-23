// Creates Better Auth's tables in the spike's own database (:5435) and two users.
// node --env-file=../../../secrets/.env scripts/setup-db.ts
import { getMigrations } from "better-auth/db/migration";
import { Pool } from "pg";
import { createAuth } from "../src/auth.ts";

const databaseUrl = process.env.SPIKE_MCP_DATABASE_URL ?? "";
if (!databaseUrl.includes("127.0.0.1:5435/spike_mcp")) {
  throw new Error("Refusing: SPIKE_MCP_DATABASE_URL is not the spike's local database");
}
const pool = new Pool({ connectionString: databaseUrl });
const auth = createAuth(pool, {
  authUrl: process.env.SPIKE_MCP_AUTH_URL ?? "http://localhost:5181",
  mcpUrl: process.env.SPIKE_MCP_SERVER_URL ?? "http://localhost:5182",
  secret: process.env.SPIKE_MCP_AUTH_SECRET ?? "",
  allowDcr: false,
});
const { toBeCreated, toBeAdded, runMigrations } = await getMigrations(auth.options);
console.log("tables to create:", toBeCreated.map((t) => t.table).join(", ") || "none");
console.log("tables to alter:", toBeAdded.map((t) => t.table).join(", ") || "none");
await runMigrations();
for (const email of ["alice@spike.test", "bob@spike.test"]) {
  const { rowCount } = await pool.query(`select 1 from "user" where email = $1`, [email]);
  if (rowCount) continue;
  // Local throwaway password, spike only.
  await auth.api.signUpEmail({ body: { email, password: "spike-password-1", name: email } });
  console.log("created user", email.split("@")[0]);
}
await pool.end();
