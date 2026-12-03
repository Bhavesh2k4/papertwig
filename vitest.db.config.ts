import { defineConfig } from "vitest/config";

// Database tests (*.db.test.ts): need the local Docker Postgres (pnpm db:up) and
// secrets/scripts/.env. Run with pnpm test:db.
export default defineConfig({
  test: {
    include: ["packages/*/src/**/*.db.test.ts"],
  },
});
