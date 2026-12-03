import { defineConfig, devices } from "@playwright/test";

// Builds each app and serves it with `vite preview` (workerd) on its fixed port.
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
  ],
});
