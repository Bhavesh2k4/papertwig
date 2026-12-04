import { workerName } from "@papertwig/platform/worker-name";
import { defineConfig, defineWorker } from "cf/config";

// Queue consumer and scheduled tasks. Bindings and triggers arrive with the outbox.
export default defineConfig({
  worker: defineWorker(({ mode }) => ({
    name: workerName("papertwig-jobs", mode),
    entrypoint: "./src/index.ts",
    compatibilityDate: "2026-12-03",
    compatibilityFlags: ["nodejs_compat"],
    workersDev: false,
    observability: { enabled: true },
  })),
});
