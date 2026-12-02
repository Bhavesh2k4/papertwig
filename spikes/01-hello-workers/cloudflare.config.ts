import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker({
    name: "papertwig-spike-01",
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-02",
    compatibilityFlags: ["nodejs_compat"],
    // Workers Logs, so log lines can be read with `cf observability tail`.
    observability: { enabled: true },
    assets: {
      htmlHandling: "none",
      notFoundHandling: "none",
      runWorkerFirst: ["/*", "!/_next/static/*", "!/*/_next/static/*"],
    },
    env: {
      ASSETS: bindings.assets(),
      // Created with caching disabled; see README.md.
      HYPERDRIVE: bindings.hyperdrive({
        id: "3d26f033d9dc4498933a5bcc002cfeee",
        dev: { connectionString: "postgres://postgres:postgres@localhost:5433/papertwig_spike" },
      }),
      SPIKE_TOKEN: bindings.secret(),
      BETTER_AUTH_URL: bindings.secret(),
      BETTER_AUTH_SECRET: bindings.secret(),
      // Producer only; spikes/02-jobs consumes. RESEND_API_KEY moved to the jobs Worker.
      QUEUE: bindings.queue({ name: "papertwig-spike-outbox" }),
      OUTBOX_KEY: bindings.secret(),
      // Slice 5. Same KV namespace as spikes/02-jobs, which writes it; this Worker reads.
      SNAPSHOTS: bindings.kv({ id: "0294cfc958c1443588363260beff45a7" }),
      VIEWS: bindings.analyticsEngineDataset({ name: "papertwig_spike_views" }),
      // Cloudflare's public test keys (always pass); test secrets reply with "example.com".
      TURNSTILE_SITE_KEY: bindings.text("1x00000000000000000000AA"),
      TURNSTILE_HOSTNAME: bindings.text("example.com"),
      TURNSTILE_SECRET_KEY: bindings.secret(),
    },
  }),
});
