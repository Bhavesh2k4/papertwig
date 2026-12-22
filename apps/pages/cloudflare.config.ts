import {
  customHostnamesZone,
  eventsRateLimitNamespace,
  formEventsDataset,
  hyperdriveId,
  LOCAL_DATABASE_URL,
  outboxQueue,
  snapshotsKvId,
  submitRateLimitNamespace,
  uploadRateLimitNamespace,
  uploadsBucket,
} from "@papertwig/platform/resources";
import { workerName } from "@papertwig/platform/worker-name";
import { bindings, defineConfig, defineWorker, triggers } from "cf/config";

export default defineConfig({
  worker: defineWorker(({ mode }) => ({
    name: workerName("papertwig-pages", mode),
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-03",
    compatibilityFlags: ["nodejs_compat"],
    // Until custom domains (Phase 2 and 3), the workers.dev URL is how each environment is reached.
    workersDev: true,
    // Preview forms live on <project>--preview.papertwig.link (DECISIONS, slice 5), and
    // production's on <project>.papertwig.link (Phase 4 slice 7) and on customers' own
    // domains (Phase 6 slice 6): Cloudflare for SaaS sends those through the papertwig.link
    // zone, where only `*/*` matches them (Cloudflare's "Workers as your fallback origin").
    // Cloudflare runs the most specific matching route, so preview hosts stay with the
    // preview Worker. Preview's customers' domains come through its own zone
    // (platform resources.ts customHostnamesZone), with the same `*/*`.
    // The local runtime also turns these routes into local ones, and `*/*` matches
    // localhost: requests then skip the static files, and every page loses its scripts. So
    // the e2e build (playwright.config.ts) sets PAPERTWIG_E2E_BUILD and gets no routes;
    // deploys never set it.
    triggers:
      process.env.PAPERTWIG_E2E_BUILD === "1"
        ? []
        : mode === "preview"
          ? [
              triggers.fetch({ pattern: "*--preview.papertwig.link/*", zone: "papertwig.link" }),
              triggers.fetch({ pattern: "*/*", zone: customHostnamesZone(mode) }),
            ]
          : mode === "production"
            ? [triggers.fetch({ pattern: "*/*", zone: customHostnamesZone(mode) })]
            : [],
    observability: { enabled: true },
    // Next to the database, like app and jobs: every form view asks Postgres which version
    // is live (DECISIONS.md, 2026-12-08, slice 5).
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
      // Copies of published form versions, written by the jobs Worker.
      SNAPSHOTS: bindings.kv({ id: snapshotsKvId(mode) }),
      // Visitors' files and picture-choice images (Phase 3 slice 6).
      UPLOADS: bindings.r2({ name: uploadsBucket(mode) }),
      // Uploads per visitor address: 20 a minute (owner, DECISIONS slice 6). Counted at the
      // edge only; the address is never stored.
      UPLOAD_LIMIT: bindings.rateLimit({
        namespace: uploadRateLimitNamespace(mode),
        simple: { limit: 20, period: 60 },
      }),
      // Responses per visitor address: 10 a minute (owner, DECISIONS slice 7). Counted at
      // the edge only; the address is never stored.
      SUBMIT_LIMIT: bindings.rateLimit({
        namespace: submitRateLimitNamespace(mode),
        simple: { limit: 10, period: 60 },
      }),
      // Form analytics events per visitor address: 120 a minute (Phase 5 slice 7). Counted at
      // the edge only; the address is never stored.
      EVENT_LIMIT: bindings.rateLimit({
        namespace: eventsRateLimitNamespace(mode),
        simple: { limit: 120, period: 60 },
      }),
      // Form analytics (Phase 5 slice 7): one data point per event, IDs only. The jobs
      // Worker rolls them up into stats_daily. `vite dev` and local builds write nowhere.
      FORM_EVENTS: bindings.analyticsEngineDataset({ name: formEventsDataset(mode) }),
      // Checks the app's "open the live page" links and sets the cookie that keeps the
      // owner's own visits out of analytics (core self-visit.ts). Same value as the app's:
      // secrets/.env locally, cf for deployed Workers. Missing, visits are counted as usual.
      SELF_VISIT_KEY: bindings.secret(),
      // Turnstile (Phase 3 slice 7). The site key is public (the page sends it to the
      // browser) but differs per environment, so it is set like PAGES_URL. In dev both are
      // Cloudflare's always-pass test keys; elsewhere secrets/.env locally, cf deployed.
      TURNSTILE_SITE_KEY:
        mode === "development" ? bindings.text("1x00000000000000000000AA") : bindings.secret(),
      TURNSTILE_SECRET_KEY:
        mode === "development"
          ? bindings.text("1x0000000000000000000000000000000AA")
          : bindings.secret(),
      // Waitlist confirmation emails (Phase 4 slice 2): a join writes a sealed outbox row
      // and wakes the jobs Worker through this queue. OUTBOX_KEY seals the row; same value
      // as the app's and jobs': secrets/.env locally, cf for deployed Workers.
      QUEUE: bindings.queue({ name: outboxQueue(mode).name }),
      OUTBOX_KEY: bindings.secret(),
      // Feedback votes (Phase 7 slice 1b). VOTER_KEY signs the cookie that remembers a
      // voter who opened their emailed link (core vote.ts), and checks the unsubscribe links
      // the jobs Worker signs with the same value (slice 7). Changing it forgets those
      // browsers and ends older unsubscribe links: secrets/.env locally, cf for deployed
      // Workers. VOTE_REBUILD_SECONDS is how long a vote's board rebuild waits, so a burst
      // of votes is one KV write (0 to 480); not secret.
      VOTER_KEY: bindings.secret(),
      VOTE_REBUILD_SECONDS: bindings.text("300"),
      // Checks the app's short-lived links to visitors' files (core file-link.ts). Same
      // value as the app's: secrets/.env locally, cf for deployed Workers.
      FILE_LINK_KEY: bindings.secret(),
      // Where published pages live, with {project} for the project's slug (core
      // pages-url.ts): the host of each request is read against it. Not secret; set like
      // the app's BETTER_AUTH_URL because the local build and production share a build
      // mode: secrets/.env locally, cf for deployed Workers.
      PAGES_URL:
        mode === "development"
          ? bindings.text("http://{project}.localhost:5174")
          : bindings.secret(),
      // The app's origin, for the "Made with Papertwig" badge's link (Phase 5 slice 2). Not
      // secret; pnpm dev's app is always on :5173; the local build reads secrets/.env and
      // deployed Workers get it with cf, like PAGES_URL. Same value as the jobs Worker's.
      APP_URL: mode === "development" ? bindings.text("http://localhost:5173") : bindings.secret(),
      // vinext prints every request error's message and stack unless this is set. Built
      // Workers keep it on so only logRequestError's redacted line reaches Workers Logs;
      // `vite dev` leaves it off to keep full stack traces locally.
      ...(mode === "development" ? {} : { VINEXT_QUIET: bindings.text("1") }),
    },
  })),
});
