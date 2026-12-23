import { defineConfig, devices } from "@playwright/test";

// Builds each app and serves it with `vite preview` (workerd) on its fixed port. Dev-only
// routes (/dev/*) are 404 in a build, so the app's dev server (:5173) serves the tests that
// need them. Stop `pnpm dev` first: its jobs Worker would send and clear the tests' outbox
// emails before they are read (docs/COMMANDS.md). Sign-in needs the local database
// (pnpm db:up, pnpm db:migrate) and secrets/.env.
export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  // Two, not Playwright's half of the cores: with four, two builds and three servers on an
  // 8-core laptop made random tests time out; two was both steadier and faster (2026-12-16).
  workers: 2,
  retries: process.env.CI ? 1 : 0,
  use: { trace: "retain-on-failure" },
  projects: [
    // Signs in once and saves the session for the dashboard tests (e2e/.auth, git-ignored).
    { name: "setup", testMatch: /auth\.setup\.ts/ },
    { name: "chromium", use: { ...devices["Desktop Chrome"] }, dependencies: ["setup"] },
  ],
  webServer: [
    {
      command: "pnpm --filter @papertwig/app build && pnpm --filter @papertwig/app start",
      url: "http://localhost:4301",
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
    {
      // No routes in this build: `*/*` would send static files to the Worker locally
      // (apps/pages/cloudflare.config.ts).
      command:
        "PAPERTWIG_E2E_BUILD=1 pnpm --filter @papertwig/pages build && pnpm --filter @papertwig/pages start",
      url: "http://localhost:4302",
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
    {
      // The MCP Worker (Phase 8b): AI apps' calls, with tokens from the app build on :4301.
      command: "pnpm --filter @papertwig/mcp build && pnpm --filter @papertwig/mcp start",
      url: "http://localhost:4303/.well-known/oauth-protected-resource/mcp",
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
    {
      command: "pnpm --filter @papertwig/app dev",
      // Wait on a dev route, not /: the dev server compiles a route on its first request,
      // and a cold compile inside a test's 30 s budget made the first renderer test flaky.
      url: "http://localhost:5173/dev/form",
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
  ],
});
