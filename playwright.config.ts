import { defineConfig, devices } from "@playwright/test";

// Builds each app and serves it with `vite preview` (workerd) on its fixed port. Dev-only
// routes (/dashboard until Phase 2, /dev/*) are 404 in a build, so the app's dev server
// (:5173, reused if `pnpm dev` is already running) serves the tests that need them.
export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  use: { trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    {
      command: "pnpm --filter @papertwig/app build && pnpm --filter @papertwig/app start",
      url: "http://localhost:4301",
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
    {
      command: "pnpm --filter @papertwig/pages build && pnpm --filter @papertwig/pages start",
      url: "http://localhost:4302",
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
    {
      command: "pnpm --filter @papertwig/app dev",
      url: "http://localhost:5173",
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
  ],
});
