import {
  formEventsDataset,
  hyperdriveId,
  LOCAL_DATABASE_URL,
  outboxQueue,
  snapshotsKvId,
  uploadsBucket,
} from "@papertwig/platform/resources";
import { workerName } from "@papertwig/platform/worker-name";
import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

// Outbox queue consumer, plus a minute task that runs the regular checks every
// CHECK_EVERY_MINUTES (below; src/schedule.ts), and the daily summary at 08:00 UTC
// (DECISIONS.md, 2026-12-02: 5 retries 30 s apart, then the dead-letter queue).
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
        // How often the regular checks run, in minutes (1, 2, 3, 4, 5, 6, 10, 12, 15, 20, 30
        // or 60). Each run wakes the database, and Neon's free plan counts each hour it is
        // awake, so an hour; lower it once paying for more database time is worth faster
        // safety nets (DECISIONS 2026-12-18). Not secret: change it here and deploy.
        CHECK_EVERY_MINUTES: bindings.text("60"),
        // Confirmation emails held back when a customer's month ran out (Phase 9 slice 5):
        // how many go out an hour once there is room, for all customers together. 2 is about
        // 50 a day, as Resend's free plan allows 100 a day in all, sign-in links included;
        // raise it with the email plan. 0 to 1000. Not secret: change it here and deploy.
        HELD_EMAILS_PER_HOUR: bindings.text("2"),
        // Invites to leave a testimonial (Phase 10): how many go out in 24 hours, for all
        // customers together, reminders included; the rest wait. Raise it with the email plan,
        // as above. 0 to 1000. Not secret: change it here and deploy.
        INVITE_EMAILS_PER_DAY: bindings.text("30"),
        OUTBOX_KEY: bindings.secret(),
        RESEND_API_KEY: bindings.secret(),
        // Unseals webhook signing secrets (Phase 5 slice 4); the app Worker seals them.
        WEBHOOK_ENCRYPTION_KEY: bindings.secret(),
        // Signs the unsubscribe links in a changelog post's emails to voters (Phase 7 slice
        // 7); the pages Worker checks them. The same value as the pages Worker's VOTER_KEY:
        // secrets/.env locally, cf for deployed Workers.
        VOTER_KEY: bindings.secret(),
        // Where published pages live, with {project} for the project's slug (core
        // pages-url.ts), for the links in the boards' weekly emails (Phase 7 slice 8). Not
        // secret; the same value as the app's and the pages Worker's: secrets/.env locally
        // (pnpm dev's pages are on :5174), cf for deployed Workers.
        PAGES_URL:
          mode === "development"
            ? bindings.text("http://{project}.localhost:5174")
            : bindings.secret(),
        // Deployed Workers send from our verified Resend domain, mail.papertwig.com (EU
        // region; DECISIONS 2026-12-13). `vite dev` keeps Resend's shared test sender, which
        // delivers only to the Resend account's owner.
        EMAIL_FROM: bindings.text(
          mode === "development"
            ? "Papertwig <onboarding@resend.dev>"
            : "Papertwig <hello@mail.papertwig.com>",
        ),
        // Form analytics (Phase 5 slice 7): the minute task reads the pages Worker's
        // Analytics Engine dataset once an hour through the Analytics SQL binding (no API
        // token) and rolls it up into stats_daily. Under `vite dev` the binding reaches
        // nothing, so the rollup logs a failure and skips; its logic is unit-tested.
        FORM_EVENTS_SQL: bindings.analyticsSql(),
        FORM_EVENTS_DATASET: bindings.text(formEventsDataset(mode)),
        // The app's origin, for the links in the daily summary (Phase 3 slice 9). Not secret;
        // pnpm dev's app is always on :5173; deployed Workers get it with cf, like PAGES_URL.
        APP_URL:
          mode === "development" ? bindings.text("http://localhost:5173") : bindings.secret(),
        // The billing check (Phase 6 slice 5): in each check run a few subscriptions are read
        // again from Dodo, through the same key, mode and products as the app Worker's
        // (same values; all or none, billing config.ts: with none the check is off). Preview
        // is always test mode.
        DODO_PAYMENTS_API_KEY: bindings.secret(),
        DODO_PAYMENTS_ENVIRONMENT:
          mode === "preview" ? bindings.text("test_mode") : bindings.secret(),
        DODO_PRODUCT_STARTER_MONTHLY: bindings.secret(),
        DODO_PRODUCT_STARTER_YEARLY: bindings.secret(),
        DODO_PRODUCT_PRO_MONTHLY: bindings.secret(),
        DODO_PRODUCT_PRO_YEARLY: bindings.secret(),
        // The extra custom domain and seat add-ons (Phase 6 slice 6, Phase 6b slice 4), as
        // the app Worker's: without them the check would read a subscription's extras as none.
        DODO_ADDON_DOMAIN_MONTHLY: bindings.secret(),
        DODO_ADDON_DOMAIN_YEARLY: bindings.secret(),
        DODO_ADDON_SEAT_MONTHLY: bindings.secret(),
        DODO_ADDON_SEAT_YEARLY: bindings.secret(),
        // Where the check's alerts go: Papertwig's owner, not a customer. Blank locally:
        // alerts are only logged.
        ALERT_EMAIL: bindings.secret(),
        // Custom domains (Phase 6 slice 6): the only Worker that talks to Cloudflare for SaaS.
        // A token with "SSL and Certificates Write" on the zone this environment's custom
        // hostnames live in (papertwig.link in production; preview has its own domain, so
        // preview can never touch production's), and that zone's id (not secret, set the
        // same way). Both or neither: blank, custom domains stay pending and removals wait
        // for them (db custom-domain-check.ts).
        CUSTOM_HOSTNAMES_TOKEN: bindings.secret(),
        CUSTOM_HOSTNAMES_ZONE_ID: bindings.secret(),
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
        // The owners' daily summary of new responses, 08:00 UTC (owner, Phase 3 slice 9).
        // Core's RESPONSE_DIGEST_CRON, written out: the Vite plugin refuses to serve any file
        // this config imports, and the Worker imports core (jobs.test.ts keeps them equal).
        triggers.scheduled({ schedule: "0 8 * * *" }),
      ],
    };
  }),
});
