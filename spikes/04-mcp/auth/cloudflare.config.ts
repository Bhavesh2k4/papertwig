import { bindings, defineConfig, defineWorker } from "cf/config";

// Spike only, never deployed (phase 8b slice 0). Runs locally behind a quick tunnel.
export default defineConfig({
  worker: defineWorker({
    name: "papertwig-spike-mcp-auth",
    entrypoint: "./src/index.ts",
    compatibilityDate: "2026-12-03",
    compatibilityFlags: ["nodejs_compat"],
    workersDev: false,
    env: {
      SPIKE_MCP_DATABASE_URL: bindings.secret(),
      SPIKE_MCP_AUTH_SECRET: bindings.secret(),
      SPIKE_MCP_AUTH_URL: bindings.secret(),
      SPIKE_MCP_SERVER_URL: bindings.secret(),
      // "1" turns on Dynamic Client Registration, for clients without CIMD.
      SPIKE_MCP_ALLOW_DCR: bindings.text("0"),
    },
  }),
});
