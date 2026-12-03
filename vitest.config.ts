import { configDefaults, defineConfig } from "vitest/config";

// Unit tests live next to the code as *.test.ts. Browser tests are in e2e/ (Playwright).
// Database tests (*.db.test.ts) need Docker and run with pnpm test:db instead.
export default defineConfig({
  test: {
    include: ["apps/*/src/**/*.test.ts", "packages/*/src/**/*.test.ts"],
    exclude: [...configDefaults.exclude, "**/*.db.test.ts"],
  },
});
