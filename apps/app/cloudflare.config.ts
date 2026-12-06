import { hyperdriveId, LOCAL_DATABASE_URL, outboxQueue } from "@papertwig/platform/resources";
import { workerName } from "@papertwig/platform/worker-name";
import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker(({ mode }) => ({
    name: workerName("papertwig-app", mode),
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-03",
    compatibilityFlags: ["nodejs_compat"],
    // Until custom domains (Phase 2 and 3), the workers.dev URL is how each environment is reached.
    workersDev: true,
    observability: { enabled: true },
    // Run next to the Neon database in Frankfurt (DECISIONS.md, 2026-12-04: ~5 ms a query).
    placement: { region: "aws:eu-central-1" },
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      HYPERDRIVE: bindings.hyperdrive({
        id: hyperdriveId(mode),
        dev: { connectionString: LOCAL_DATABASE_URL },
      }),
      // Producer only: the jobs Worker consumes the outbox queue.
      QUEUE: bindings.queue({ name: outboxQueue(mode).name }),
      // `vite dev` is always on :5173. The local build (pnpm e2e, :4301) and deployed
      // Workers take it as a secret: secrets/.env locally, cf for deployed Workers.
      BETTER_AUTH_URL:
        mode === "development" ? bindings.text("http://localhost:5173") : bindings.secret(),
      BETTER_AUTH_SECRET: bindings.secret(),
      GOOGLE_CLIENT_ID: bindings.secret(),
      GOOGLE_CLIENT_SECRET: bindings.secret(),
      OUTBOX_KEY: bindings.secret(),
      // vinext prints every request error's message and stack unless this is set. Built
      // Workers keep it on so only logRequestError's redacted line reaches Workers Logs;
      // `vite dev` leaves it off to keep full stack traces locally.
      ...(mode === "development" ? {} : { VINEXT_QUIET: bindings.text("1") }),
    },
  })),
});
