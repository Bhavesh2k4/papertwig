import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

const QUEUE_NAME = "papertwig-spike-outbox";

// Queue consumer and cron sweeper for the outbox. No fetch handler and no workers.dev URL.
export default defineConfig({
  worker: defineWorker({
    name: "papertwig-spike-jobs",
    entrypoint: "./src/index.ts",
    compatibilityDate: "2026-12-02",
    compatibilityFlags: ["nodejs_compat"],
    workersDev: false,
    // Workers Logs, so consumer and sweeper log lines can be read with `cf observability tail`.
    observability: { enabled: true },
    env: {
      // Same Hyperdrive config as spikes/01-hello-workers (caching disabled).
      HYPERDRIVE: bindings.hyperdrive({
        id: "3d26f033d9dc4498933a5bcc002cfeee",
        dev: { connectionString: "postgres://postgres:postgres@localhost:5433/papertwig_spike" },
      }),
      QUEUE: bindings.queue({ name: QUEUE_NAME }),
      OUTBOX_KEY: bindings.secret(),
      RESEND_API_KEY: bindings.secret(),
      // "1" makes the first attempt of each spike.effect job fail after its effect.
      SPIKE_FAIL_AFTER_EFFECT: bindings.secret(),
      // Slice 5: published snapshots, same namespace as spikes/01-hello-workers.
      SNAPSHOTS: bindings.kv({ id: "0294cfc958c1443588363260beff45a7" }),
    },
    triggers: [
      triggers.queue({
        name: QUEUE_NAME,
        deadLetterQueue: `${QUEUE_NAME}-dlq`,
        maxRetries: 5,
        maxBatchSize: 10,
        retryDelay: 30,
      }),
      triggers.scheduled({ schedule: "* * * * *" }),
    ],
  }),
});
