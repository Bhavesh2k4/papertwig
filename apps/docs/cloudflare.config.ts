import { workerName } from "@papertwig/platform/worker-name";
import { defineConfig, defineWorker } from "cf/config";

// The customer docs (Phase 5 exit gate): static pages only, no entrypoint, bindings or
// secrets. Deployed with `cf deploy dist --mode <mode>` after `astro build`
// (.github/workflows/deploy.yml). Production answers on docs.papertwig.com; preview only on
// its workers.dev address.
export default defineConfig({
  worker: defineWorker(({ mode }) => ({
    name: workerName("papertwig-docs", mode),
    compatibilityDate: "2026-12-03",
    workersDev: true,
    assets: { htmlHandling: "auto-trailing-slash", notFoundHandling: "404-page" },
    domains: mode === "production" ? ["docs.papertwig.com"] : [],
  })),
});
