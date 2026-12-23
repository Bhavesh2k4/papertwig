import { defineConfig, defineWorker } from "cf/config";

// Throwaway (phase 8b slice 0): does a deployed Worker get ChatGPT's CIMD documents, which
// chatgpt.com refuses to the local runtime? Deleted right after the check. No bindings.
export default defineConfig({
  worker: defineWorker({
    name: "papertwig-spike-cimd-probe",
    entrypoint: "./src/index.ts",
    compatibilityDate: "2026-12-03",
    workersDev: true,
  }),
});
