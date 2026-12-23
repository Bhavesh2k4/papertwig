import {
  customDomainTarget,
  hyperdriveId,
  LOCAL_DATABASE_URL,
  outboxQueue,
  uploadsBucket,
} from "@papertwig/platform/resources";
import { workerName } from "@papertwig/platform/worker-name";
import { bindings, defineConfig, defineWorker } from "cf/config";

export default defineConfig({
  worker: defineWorker(({ mode }) => ({
    name: workerName("papertwig-app", mode),
    entrypoint: "vinext/server/fetch-handler",
    compatibilityDate: "2026-12-03",
    compatibilityFlags: ["nodejs_compat"],
    // Preview is reached on its workers.dev URL; production also on papertwig.com, a custom
    // domain cf attaches on deploy (Phase 4 slice 7). The workers.dev URL stays for checks.
    workersDev: true,
    ...(mode === "production" ? { domains: ["papertwig.com"] } : {}),
    observability: { enabled: true },
    // Run next to the Neon database in Frankfurt (DECISIONS.md, 2026-12-04: ~5 ms a query).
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
      // Producer only: the jobs Worker consumes the outbox queue.
      QUEUE: bindings.queue({ name: outboxQueue(mode).name }),
      // `vite dev` is always on :5173. The local build (pnpm e2e, :4301) and deployed
      // Workers take it as a secret: secrets/.env locally, cf for deployed Workers.
      BETTER_AUTH_URL:
        mode === "development" ? bindings.text("http://localhost:5173") : bindings.secret(),
      BETTER_AUTH_SECRET: bindings.secret(),
      // Where published pages live, with {project} for the project's slug (core
      // pages-url.ts). Not secret; set like BETTER_AUTH_URL because the local build and
      // production share a build mode: secrets/.env locally, cf for deployed Workers.
      PAGES_URL:
        mode === "development"
          ? bindings.text("http://{project}.localhost:5174")
          : bindings.secret(),
      // The MCP server's origin (Phase 8b): AI apps' access tokens are issued for its /mcp
      // endpoint and nothing else. Set like BETTER_AUTH_URL: `vite dev` uses the MCP
      // Worker's :5177; secrets/.env locally, cf for deployed Workers.
      MCP_URL: mode === "development" ? bindings.text("http://localhost:5177") : bindings.secret(),
      GOOGLE_CLIENT_ID: bindings.secret(),
      GOOGLE_CLIENT_SECRET: bindings.secret(),
      OUTBOX_KEY: bindings.secret(),
      // Seals webhook signing secrets (Phase 5 slice 4); the jobs Worker unseals them.
      WEBHOOK_ENCRYPTION_KEY: bindings.secret(),
      // Picture-choice images the owner uploads go here (Phase 3 slice 6); visitors' files
      // are written by the pages Worker. The app never serves files itself.
      UPLOADS: bindings.r2({ name: uploadsBucket(mode) }),
      // Signs short-lived links to visitors' files, checked by the pages Worker (core
      // file-link.ts). Same value as the pages Worker's.
      FILE_LINK_KEY: bindings.secret(),
      // Signs the owner's "open the live page" links, which keep their own visits out of
      // form analytics (Phase 5 slice 7; core self-visit.ts). Same value as the pages
      // Worker's.
      SELF_VISIT_KEY: bindings.secret(),
      // Billing (Phase 6): the Dodo API key, its mode and the four products (plan and
      // interval). All or none (billing config.ts): with none billing is off. Product ids
      // are not secret; they are set like PAGES_URL because they differ per environment.
      // Preview is always test mode. A deploy fails while any declared secret is unset, so
      // every deployed app Worker has them (DECISIONS 2026-12-16).
      DODO_PAYMENTS_API_KEY: bindings.secret(),
      DODO_PAYMENTS_ENVIRONMENT:
        mode === "preview" ? bindings.text("test_mode") : bindings.secret(),
      DODO_PRODUCT_STARTER_MONTHLY: bindings.secret(),
      DODO_PRODUCT_STARTER_YEARLY: bindings.secret(),
      DODO_PRODUCT_PRO_MONTHLY: bindings.secret(),
      DODO_PRODUCT_PRO_YEARLY: bindings.secret(),
      // The extra custom domain add-ons on Pro (slice 6; `adn_...`), monthly and yearly. Both
      // or neither: with neither, extra domains are not on sale.
      DODO_ADDON_DOMAIN_MONTHLY: bindings.secret(),
      DODO_ADDON_DOMAIN_YEARLY: bindings.secret(),
      // The extra seat add-ons on Starter and Pro (Phase 6b slice 4; `adn_...`), monthly and
      // yearly. Both or neither: with neither, extra seats are not on sale.
      DODO_ADDON_SEAT_MONTHLY: bindings.secret(),
      DODO_ADDON_SEAT_YEARLY: bindings.secret(),
      // Signs Dodo's webhooks to us (slice 2; `whsec_...`, from the endpoint in Dodo's
      // dashboard). Apart from the six: without it checkout works and webhooks get 503.
      DODO_PAYMENTS_WEBHOOK_KEY: bindings.secret(),
      // Production only: the addresses that may create an account, comma-separated, until
      // terms and abuse handling (Phase 7). Preview and local builds leave it out: anyone.
      ...(mode === "production" ? { SIGNUP_EMAILS: bindings.secret() } : {}),
      // vinext prints every request error's message and stack unless this is set. Built
      // Workers keep it on so only logRequestError's redacted line reaches Workers Logs;
      // `vite dev` leaves it off to keep full stack traces locally.
      // Where a customer's custom domain CNAME points (slice 6): customers.papertwig.link,
      // or preview's own zone (platform resources.ts). Not secret.
      CUSTOM_DOMAIN_TARGET: bindings.text(customDomainTarget(mode)),
      ...(mode === "development" ? {} : { VINEXT_QUIET: bindings.text("1") }),
    },
  })),
});
