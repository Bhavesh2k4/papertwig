import { hyperdriveId, LOCAL_DATABASE_URL, snapshotsKvId } from "@papertwig/platform/resources";
import { workerName } from "@papertwig/platform/worker-name";
import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker(({ mode }) => ({
    name: workerName("papertwig-pages", mode),
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-03",
    compatibilityFlags: ["nodejs_compat"],
    // Until custom domains (Phase 2 and 3), the workers.dev URL is how each environment is reached.
    workersDev: true,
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
      // Where published pages live, with {project} for the project's slug (core
      // pages-url.ts): the host of each request is read against it. Not secret; set like
      // the app's BETTER_AUTH_URL because the local build and production share a build
      // mode: secrets/.env locally, cf for deployed Workers.
      PAGES_URL:
        mode === "development"
          ? bindings.text("http://{project}.localhost:5174")
          : bindings.secret(),
      // vinext prints every request error's message and stack unless this is set. Built
      // Workers keep it on so only logRequestError's redacted line reaches Workers Logs;
      // `vite dev` leaves it off to keep full stack traces locally.
      ...(mode === "development" ? {} : { VINEXT_QUIET: bindings.text("1") }),
    },
  })),
});
