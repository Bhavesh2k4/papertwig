import { defineConfig, defineWorker } from "cf/config";

// Queue consumer and scheduled tasks. Bindings and triggers arrive with the outbox.
export default defineConfig({
  worker: defineWorker({
    name: "papertwig-jobs",
    entrypoint: "./src/index.ts",
    compatibilityDate: "2026-12-03",
    compatibilityFlags: ["nodejs_compat"],
    workersDev: false,
    observability: { enabled: true },
  }),
});
