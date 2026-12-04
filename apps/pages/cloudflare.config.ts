import { workerName } from "@papertwig/platform/worker-name";
import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker(({ mode }) => ({
    name: workerName("papertwig-pages", mode),
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-03",
    compatibilityFlags: ["nodejs_compat"],
    // Until custom domains (Phase 2 and 3), the workers.dev URL is how each environment is reached.
    workersDev: true,
    observability: { enabled: true },
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      // vinext prints every request error's message and stack unless this is set. Built
      // Workers keep it on so only logRequestError's redacted line reaches Workers Logs;
      // `vite dev` leaves it off to keep full stack traces locally.
      ...(mode === "development" ? {} : { VINEXT_QUIET: bindings.text("1") }),
    },
  })),
});
