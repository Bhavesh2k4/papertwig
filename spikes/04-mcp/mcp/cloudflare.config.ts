import { bindings, defineConfig, defineWorker } from "cf/config";

// Spike only, never deployed (phase 8b slice 0). Runs locally behind a quick tunnel.
export default defineConfig({
  worker: defineWorker({
    name: "papertwig-spike-mcp",
    entrypoint: "./src/index.ts",
    compatibilityDate: "2026-12-03",
    compatibilityFlags: ["nodejs_compat"],
    workersDev: false,
    env: {
      // Read-only use: whether the connection's consent still exists (revocation).
      SPIKE_MCP_DATABASE_URL: bindings.secret(),
      SPIKE_MCP_AUTH_URL: bindings.secret(),
      SPIKE_MCP_SERVER_URL: bindings.secret(),
      // "stateless" also serves 2025-era clients; "reject" serves 2026-07-28 only.
      SPIKE_MCP_LEGACY: bindings.text("stateless"),
    },
  }),
});
