import {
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
    // production's on <project>.papertwig.link (Phase 4 slice 7). Cloudflare runs the most
    // specific matching route, so preview hosts stay with the preview Worker. A local build
    // (production mode) is never deployed, so its route list does nothing.
    triggers:
      mode === "preview"
        ? [triggers.fetch({ pattern: "*--preview.papertwig.link/*", zone: "papertwig.link" })]
        : mode === "production"
          ? [triggers.fetch({ pattern: "*.papertwig.link/*", zone: "papertwig.link" })]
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
