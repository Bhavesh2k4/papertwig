import { defineConfig } from "vitest/config";

// Unit tests live next to the code as *.test.ts. Browser tests are in e2e/ (Playwright).
export default defineConfig({
  test: {
    include: ["apps/*/src/**/*.test.ts", "packages/*/src/**/*.test.ts"],
  },
});
