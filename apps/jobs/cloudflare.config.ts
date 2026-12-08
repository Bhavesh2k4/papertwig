import {
  hyperdriveId,
  LOCAL_DATABASE_URL,
  outboxQueue,
  snapshotsKvId,
  uploadsBucket,
} from "@papertwig/platform/resources";
import { workerName } from "@papertwig/platform/worker-name";
import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

// Outbox queue consumer, plus a sweeper every minute that re-enqueues rows whose message
// was lost (DECISIONS.md, 2026-12-02: 5 retries 30 s apart, then the dead-letter queue).
export default defineConfig({
  worker: defineWorker(({ mode }) => {
    const queue = outboxQueue(mode);
    return {
      name: workerName("papertwig-jobs", mode),
      entrypoint: "./src/index.ts",
      compatibilityDate: "2026-12-03",
      compatibilityFlags: ["nodejs_compat"],
      workersDev: false,
      observability: { enabled: true },
      // Run next to the Neon database in Frankfurt (DECISIONS.md, 2026-12-04: ~5 ms a query).
      placement: { region: "aws:eu-central-1" },
      env: {
        HYPERDRIVE: bindings.hyperdrive({
          id: hyperdriveId(mode),
          dev: { connectionString: LOCAL_DATABASE_URL },
        }),
        QUEUE: bindings.queue({ name: queue.name }),
        // Copies of published form versions; the pages Worker reads them.
        SNAPSHOTS: bindings.kv({ id: snapshotsKvId(mode) }),
        // Uploaded files: the jobs Worker deletes those of deleted forms and those never
        // attached to a response.
        UPLOADS: bindings.r2({ name: uploadsBucket(mode) }),
        OUTBOX_KEY: bindings.secret(),
        RESEND_API_KEY: bindings.secret(),
        // Resend's shared test sender until a sending domain is verified (Phase 7).
        EMAIL_FROM: bindings.text("Papertwig <onboarding@resend.dev>"),
      },
      triggers: [
        triggers.queue({
          name: queue.name,
          deadLetterQueue: queue.deadLetter,
          maxRetries: 5,
          maxBatchSize: 10,
          retryDelay: 30,
        }),
        triggers.scheduled({ schedule: "* * * * *" }),
      ],
    };
  }),
});
