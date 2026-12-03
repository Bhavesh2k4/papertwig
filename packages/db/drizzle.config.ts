import { defineConfig } from "drizzle-kit";

// Used only for `drizzle-kit generate`, which needs no database connection.
// Migrations are applied by scripts/migrate.ts.
export default defineConfig({
  dialect: "postgresql",
  schema: "./src/schema/auth.ts",
  out: "./drizzle",
});
