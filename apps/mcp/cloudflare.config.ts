import {
  hyperdriveId,
  LOCAL_DATABASE_URL,
  mcpRateLimitNamespace,
  outboxQueue,
} from "@papertwig/platform/resources";
import { workerName } from "@papertwig/platform/worker-name";
import { bindings, defineConfig, defineWorker } from "cf/config";

// The MCP server (Phase 8b slice 2): customers' own AI apps call it with an access token
// the app Worker issued. A Worker of its own, so it can be switched off (MCP_SWITCH)
// without touching the app or forms, and the app's cookies never reach it.
export default defineConfig({
  worker: defineWorker(({ mode }) => ({
    name: workerName("papertwig-mcp", mode),
    entrypoint: "./src/index.ts",
    compatibilityDate: "2026-12-03",
    // global_fetch_strictly_public: the token check fetches the app's published keys, and
    // Cloudflare refuses a fetch to another Worker on the same zone without it (error
    // 1042; workers.dev on preview, papertwig.com in production). Seen on preview.
    compatibilityFlags: ["nodejs_compat", "global_fetch_strictly_public"],
    // Preview is reached on its workers.dev URL. Production's mcp.papertwig.com comes
    // with the phase's launch, not this slice.
    workersDev: true,
    observability: { enabled: true },
    // Run next to the Neon database in Frankfurt (DECISIONS.md, 2026-12-04: ~5 ms a query).
    placement: { region: "aws:eu-central-1" },
    env: {
      HYPERDRIVE: bindings.hyperdrive({
        id: hyperdriveId(mode),
        dev: { connectionString: LOCAL_DATABASE_URL },
      }),
      // Tool calls a minute per owning account, as plans.ts mcpCallsPerMinute. A namespace
      // has one fixed limit, so each paid plan has its own. Written out, not imported: the
      // Vite plugin refuses to serve a file this config imports, and the Worker imports
      // core (src/config.test.ts keeps them equal).
      MCP_LIMIT_STARTER: bindings.rateLimit({
        namespace: mcpRateLimitNamespace(mode, "starter"),
        simple: { limit: 30, period: 60 },
      }),
      MCP_LIMIT_PRO: bindings.rateLimit({
        namespace: mcpRateLimitNamespace(mode, "pro"),
        simple: { limit: 60, period: 60 },
      }),
      // The app's origin: tokens must be issued by `${APP_URL}/api/auth` and signed with
      // its published keys. pnpm dev's app is always on :5173; the local build (pnpm e2e)
      // reads secrets/.env, deployed Workers get it with cf.
      APP_URL: mode === "development" ? bindings.text("http://localhost:5173") : bindings.secret(),
      // This Worker's own origin; `${MCP_URL}/mcp` is the only token audience accepted. The
      // same value as the app Worker's MCP_URL. Set like APP_URL (:5177 in dev, :4303 in the
      // local build).
      MCP_URL: mode === "development" ? bindings.text("http://localhost:5177") : bindings.secret(),
      // The off switch: "on" serves MCP, anything else answers 503 to every request. A
      // secret so it changes with cf at once, without a deploy.
      MCP_SWITCH: mode === "development" ? bindings.text("on") : bindings.secret(),
      // The publish tools (Phase 8b slice 5) write sealed outbox rows (a form's snapshot, a
      // board's or walls' rebuild, webhooks) and wake the jobs Worker through this queue.
      // OUTBOX_KEY seals the rows; the same value as the app's, pages' and jobs':
      // secrets/.env locally, cf for deployed Workers.
      QUEUE: bindings.queue({ name: outboxQueue(mode).name }),
      OUTBOX_KEY: bindings.secret(),
    },
  })),
});
