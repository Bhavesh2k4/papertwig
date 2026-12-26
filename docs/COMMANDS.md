# Commands

Every command runs from the repo root unless a section says otherwise. You need Node
24.22+ (`.nvmrc`), pnpm 12.25.1 (`packageManager`) and Docker (for the database).

## First time on a machine

```sh
pnpm install                              # also after pulling dependency changes
pnpm exec playwright install chromium     # browser for pnpm e2e
cp secrets/.env.example secrets/.env   # then fill in, see below
pnpm db:up && pnpm db:migrate && pnpm db:seed
```

All local values live in one git-ignored file, `secrets/.env`. `secrets/.env.example`
(committed, names only, a test enforces it) is the only other file in `secrets/`. Every
app's Vite `envDir` and the database scripts read it. A Worker gets only the secrets its
`cloudflare.config.ts` declares, so the pages Worker sees only `PAGES_URL`, `APP_URL`,
`FILE_LINK_KEY`, `SELF_VISIT_KEY`, `OUTBOX_KEY`, `VOTER_KEY`, `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY`, and the jobs Worker only
`OUTBOX_KEY`, `WEBHOOK_ENCRYPTION_KEY`, `RESEND_API_KEY`, `VOTER_KEY`, `PAGES_URL`, `APP_URL` (`pnpm dev` sets `APP_URL` and `PAGES_URL` itself), the six `DODO_*`
billing values and the four `DODO_ADDON_*` ids (not the webhook key), `ALERT_EMAIL`,
`CUSTOM_HOSTNAMES_TOKEN` and `CUSTOM_HOSTNAMES_ZONE_ID`, and the MCP Worker only `APP_URL`,
`MCP_URL`, `MCP_SWITCH` and `OUTBOX_KEY`. The app Worker gets every `DODO_*` value. Deployed Workers never read it.

Local values (never reused anywhere else):

- `DATABASE_URL=postgres://postgres:postgres@localhost:5434/papertwig` (the Docker dev
  password; not a secret).
- `BETTER_AUTH_URL=http://localhost:4301`: the local build that `pnpm e2e` serves.
  `pnpm dev` always uses `http://localhost:5173` (set in the app's config).
- `MCP_URL=http://localhost:4303`: the MCP server's origin (Phase 8b), whose `/mcp`
  endpoint is the only audience of AI apps' tokens: the MCP Worker's local build that
  `pnpm e2e` serves. App and MCP Workers; `pnpm dev` uses `http://localhost:5177` (set in
  both configs). Not a secret; set with cf on every deployed app and MCP Worker: preview
  `https://papertwig-mcp-preview.bhavesh-oct2k4.workers.dev`, production
  `https://mcp.papertwig.com`.
- `MCP_SWITCH=on`: the MCP Worker's off switch. `on` serves AI apps; any other value
  answers 503 to every request (the app and forms are untouched). `pnpm dev` sets `on`.
  Deployed MCP Workers get it with cf; to stop MCP at once:
  `cf workers secrets update MCP_SWITCH --worker papertwig-mcp --type secret_text --text off`.
- `PAGES_URL=http://{project}.localhost:4302`: where the local build serves published
  forms (app and pages read it). `pnpm dev` uses `http://{project}.localhost:5174`. Not a
  secret; deployed values: `https://{project}--preview.papertwig.link` (preview) and
  `https://{project}.papertwig.link` (production).
- `APP_URL=http://localhost:4301`: the app's origin for the local build, which the pages
  Worker links the form badge to. `pnpm dev` uses `http://localhost:5173`. Not a secret;
  deployed values are the app's `BETTER_AUTH_URL` in that environment.
- `BETTER_AUTH_SECRET=` from `openssl rand -base64 48`; `OUTBOX_KEY=` from
  `openssl rand -base64 32` (the app, pages and jobs Workers share it); `FILE_LINK_KEY=` from
  `openssl rand -base64 32` (the app signs file links with it, the pages Worker checks
  them); `WEBHOOK_ENCRYPTION_KEY=` from `openssl rand -base64 32` (the app seals webhook
  signing secrets with it, the jobs Worker unseals them); `SELF_VISIT_KEY=` from
  `openssl rand -base64 32` (the app signs its "open the live page" links with it, the
  pages Worker checks them and the cookie that keeps the owner's visits out of analytics);
  `VOTER_KEY=` from `openssl rand -base64 32` (the pages Worker signs the cookie that
  remembers a feedback board's confirmed voter with it; it and the jobs Worker sign the
  voters' unsubscribe links).
- `TURNSTILE_SITE_KEY=1x00000000000000000000AA` and
  `TURNSTILE_SECRET_KEY=1x0000000000000000000000000000000AA`: Cloudflare's public
  always-pass test keys, for the local build and e2e (the widget then loads from
  Cloudflare, so e2e needs the network). `pnpm dev` sets them itself.
- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` from a Google OAuth client with the
  redirect URIs `http://localhost:5173/api/auth/callback/google` (sign-in) and
  `http://localhost:5173/visitor/google/callback` (visitors on published pages); any
  placeholder works if you only use emailed links and codes. Each environment's client
  needs both, on that environment's `BETTER_AUTH_URL`.
- `RESEND_API_KEY` (a placeholder makes every email fail as permanent, which is fine
  unless you need a real inbox).
- Billing (optional; leave all six blank and paid plans show as not on sale):
  `DODO_PAYMENTS_API_KEY` (a Dodo **test mode** key, `dodo_test_...`, made under Developer
  › API Keys with Customers and Checkout Sessions set to Write, and Subscriptions and
  Payments and Webhooks to Read, for webhooks and the billing check), `DODO_PAYMENTS_ENVIRONMENT=test_mode`
  and the four test products' ids (`pdt_...`): `DODO_PRODUCT_STARTER_MONTHLY`,
  `DODO_PRODUCT_STARTER_YEARLY`, `DODO_PRODUCT_PRO_MONTHLY`, `DODO_PRODUCT_PRO_YEARLY`
  (subscriptions in USD at the prices in `packages/core/src/plans.ts`). Some but not all
  set turns billing off and logs the missing names. A live key in test mode, or the
  reverse, is refused. With them set, `pnpm e2e` never opens a checkout.
  `DODO_PAYMENTS_WEBHOOK_KEY` (the `whsec_...` signing secret of a Dodo webhook endpoint)
  is apart from the six: without it `/api/billing/dodo` answers 503. Dodo cannot reach
  this machine, so locally it is used only by tests; real webhooks are tried on preview.
  With the six set, `pnpm dev`'s jobs Worker runs the billing check in each check run
  (hourly; see "Jobs schedule" below) against test mode. `ALERT_EMAIL` (optional locally): where its alerts go; blank, they
  are only logged. `DODO_ADDON_DOMAIN_MONTHLY` and `DODO_ADDON_DOMAIN_YEARLY` (optional,
  both or neither): the test-mode ids (`adn_...`) of Pro's extra custom domain add-ons,
  $3 a month and $25 a year, each attached to the Pro product of its interval. Blank,
  extra domains aren't on sale. `DODO_ADDON_SEAT_MONTHLY` and `DODO_ADDON_SEAT_YEARLY`
  (optional, both or neither): the test-mode ids of the extra seat add-ons, $3 a month
  and $25 a year, each attached to the Starter and Pro products of its interval. Blank,
  extra seats aren't on sale (and the e2e test of their counter fails).
- Custom domains: leave `CUSTOM_HOSTNAMES_TOKEN` and `CUSTOM_HOSTNAMES_ZONE_ID` blank. Cloudflare
  cannot reach this machine, so a domain added locally stays "Waiting for DNS".
- The `PREVIEW_*` and `PRODUCTION_*` lines are the owner's copies of remote values.
  Nothing reads them; the deployed Workers get theirs with `cf`.

Local Cloudflare state (R2 files, KV copies, queues) for app, pages and jobs, in dev and in
the local build, is one git-ignored folder: `.cloudflare/state` at the repo root. They share
it as the deployed Workers share the real resources: a picture the dashboard stores is
served by the pages Worker.

Locally no email is needed to sign in: the link is in the outbox row, sealed with
`OUTBOX_KEY`. The e2e tests read it that way (`e2e/sign-in-helpers.ts`).

**Stop `pnpm dev` before `pnpm e2e`.** While `pnpm dev` runs, its jobs Worker (:5175)
consumes the local queue for every local app, the e2e builds on :4301 and :4302 included.
It sends those emails through Resend with your key (Resend refuses the `.test` addresses
the tests use) and clears each row's sealed link within about a second, before the e2e
helpers read it: `waitlist-leave` then always fails with "No waitlist.verify_email link
found", and sign-in tests can fail with "No magic link found". `pnpm e2e` starts the app's
dev server itself (no jobs Worker), so nothing else needs to run.

## Daily work

| Command | What it does |
|---|---|
| `pnpm dev` | Runs all apps: app on :5173, pages on :5174, jobs on :5175, docs on :5176, MCP on :5177 |
| `pnpm check` | Biome lint and format check |
| `pnpm exec biome check --write .` | Fixes what Biome can fix |
| `pnpm typecheck` | Generates Worker and route types, then runs `tsc` in every package |
| `pnpm test` | Vitest unit tests (`*.test.ts`); no Docker needed |
| `pnpm test:db` | Database tests (`*.db.test.ts`) on a throwaway database; needs `pnpm db:up` |
| `pnpm e2e` | Stop `pnpm dev` first (above). Builds app, pages and MCP, serves them on :4301, :4302 and :4303, also starts the app dev server on :5173 for dev-only routes, runs Playwright |
| `pnpm e2e:quick <spec files>` | Like `pnpm e2e`, but runs only `smoke.spec.ts` and `exit-gate.spec.ts` (each app's home page and 404; sign up, create, publish, submit on a phone, read) plus the spec files named |
| `pnpm build` | Builds every app |

Before calling a slice done, run:
`pnpm check && pnpm typecheck && pnpm test && pnpm test:db && pnpm build`.
While a slice is in progress, run `pnpm e2e:quick` with the spec files it touches (for
example `pnpm e2e:quick settings.spec.ts`). Run the full `pnpm e2e` once before opening a
pull request and at each phase's exit gate. Playwright runs 2 workers (`playwright.config.ts`).

## Database (local only)

| Command | What it does |
|---|---|
| `pnpm db:up` | Starts Postgres 18 in Docker on 127.0.0.1:5434 and waits until it is ready |
| `pnpm db:migrate` | Applies pending migrations; safe to repeat |
| `pnpm db:seed` | Adds two seed users and workspaces (`seed-a`, `seed-b`); safe to repeat |
| `pnpm db:generate` | After you edit `packages/db/src/schema/`, writes the next migration to `packages/db/drizzle/` |
| `docker compose stop` | Stops Postgres and keeps the data |
| `docker compose down -v` | Stops Postgres and **deletes all local data** |
| `docker compose exec postgres psql -U postgres -d papertwig` | Opens a SQL shell |

`db:migrate` and `db:seed` refuse any host other than localhost, 127.0.0.1 or ::1.
Never edit a migration that has been applied; generate a new one.

Signups by source (Phase 5 slice 2; read-only, in that environment's SQL shell or the
Neon console): `select signup_source, count(*) from "user" group by 1;`. A null source is
every signup that did not come through the badge, and every account made before 0015.

## One app at a time

```sh
pnpm --filter @papertwig/app dev        # or build, start (preview), typecheck
pnpm --filter @papertwig/pages dev      # or build, start (preview), typecheck
pnpm --filter @papertwig/jobs dev       # or build, typecheck
pnpm --filter @papertwig/docs dev       # or build, start (preview), typecheck
```

The docs (`apps/docs`) are Markdown pages in `src/content/docs`; the sidebar is in
`astro.config.ts`. Code they show lives in `src/snippets` with tests. After changing
`astro.config.ts`, delete `apps/docs/.astro` before a local build: Astro keeps rendered
pages in that cache and does not re-render them for a config change.

## CI (GitHub Actions)

`.github/workflows/ci.yml` runs on every pull request and push to `main`: lint, types, unit
tests and build; database tests (Postgres 18 service); e2e (Postgres 18 service and
throwaway local env values made in the job). No secrets. The `main` ruleset
requires a pull request and all three checks, so a red run blocks the merge.

## Environments and deploys

| | Preview | Production |
|---|---|---|
| Workers | `papertwig-app-preview`, `-pages-preview`, `-jobs-preview`, `-mcp-preview`, `-docs-preview` | `papertwig-app`, `-pages`, `-jobs`, `-mcp`, `-docs` |
| Database | Neon Frankfurt, endpoint `ep-jolly-darkness-bgkt7d7l` | Neon Frankfurt, endpoint `ep-restless-sunset-bhfp72yh` |
| Secrets | GitHub environment `preview` | GitHub environment `production` |
| Deploys | automatically, after CI passes on a push to `main` | by hand, after the owner approves |

`.github/workflows/deploy.yml` builds with `cf build --mode <preview|production>`, migrates
that database (`pnpm db:migrate:remote`), deploys jobs, pages and app with `cf deploy
--prebuilt --mode <same>`, then checks home and `/api/health` 200 and an unknown path 404 on
app and pages. The docs are built with `astro build` and uploaded with `cf deploy dist --mode
<same>` (an assets-only Worker: no bindings, no secrets); the check asks for two pages and
an unknown path there.

- Production: GitHub, Actions, Deploy, Run workflow (branch `main`), then approve.
- Any mode other than `preview` or `production` fails the build (`workerName`), and a build
  made for one mode cannot be deployed with the other.
- `db:migrate:remote` runs only in CI, only with `MIGRATE_TARGET` set, and only against that
  environment's Neon endpoint with `sslmode=verify-full`. Seed never runs remotely.
- Migrations must work with the code already running (add first, remove later): a rollback
  restores Worker code, not the schema.
- Secrets live in the GitHub environments (`CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`,
  `DATABASE_URL`) and on each Worker with
  `cf workers secrets update <name> --worker <worker> --type secret_text` (`--type` is
  required without a terminal; see its `--help`). Never in a file. App Worker: `BETTER_AUTH_URL`, `BETTER_AUTH_SECRET`,
  `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `OUTBOX_KEY`, `WEBHOOK_ENCRYPTION_KEY`, `PAGES_URL`,
  `FILE_LINK_KEY`, `SELF_VISIT_KEY`, `MCP_URL`, and in production `SIGNUP_EMAILS` (comma-separated addresses that may create an
  account; blank in `secrets/.env`, where the local build asks for the name). Billing:
  `cf deploy` fails while any declared secret is unset, so a deployed app Worker needs every
  `DODO_*` value below (eleven; ten on preview, whose mode is fixed). Both have them; billing
  is on wherever they are set. `DODO_PAYMENTS_API_KEY` and the four
  `DODO_PRODUCT_*` ids (test mode on preview, live on production; the owner enters live
  values), and in production `DODO_PAYMENTS_ENVIRONMENT=live_mode` (preview's config fixes
  `test_mode`), `DODO_ADDON_DOMAIN_MONTHLY` and `DODO_ADDON_DOMAIN_YEARLY`: the ids of
  that mode's extra custom domain add-ons, and `DODO_ADDON_SEAT_MONTHLY` and
  `DODO_ADDON_SEAT_YEARLY`: its extra seat add-ons. `DODO_PAYMENTS_WEBHOOK_KEY`: the signing secret of that environment's
  webhook endpoint in Dodo (Developer › Webhooks, URL `<app origin>/api/billing/dodo`,
  events: subscription, payment, refund and dispute, or every event; the hourly billing
  check emails `ALERT_EMAIL` if one is missing). The key needs Webhooks: Read for that
  check.
  Pages Worker: `PAGES_URL`, `FILE_LINK_KEY`, `SELF_VISIT_KEY` and `OUTBOX_KEY` (same values
  as the app's), `VOTER_KEY` (its own, `openssl rand -base64 32`, one per environment),
  `APP_URL` (same value as the jobs Worker's; every form page fails without it),
  `TURNSTILE_SITE_KEY` and `TURNSTILE_SECRET_KEY` (from that environment's Turnstile
  widget, hostname `papertwig.link`, which covers its subdomains). Jobs Worker:
  `OUTBOX_KEY` and `WEBHOOK_ENCRYPTION_KEY` (same values as the app's in that environment),
  `RESEND_API_KEY`, `VOTER_KEY` (the same value as that environment's pages Worker; it signs
  the unsubscribe links in shipped-idea emails), `PAGES_URL` (the same value as that
  environment's app and pages Workers; the links in the boards' weekly emails), `APP_URL`
  (the app's origin, for links in emails; not secret, same value as the app's
  `BETTER_AUTH_URL`), the same `DODO_*` values as the app's except the webhook key (eight;
  seven on preview) for the billing check, `ALERT_EMAIL` (who gets its alerts: the
  owner's address), and for custom domains `CUSTOM_HOSTNAMES_TOKEN` (an API token with
  Zone › SSL and Certificates › Edit on that environment's custom hostnames zone only) and
  `CUSTOM_HOSTNAMES_ZONE_ID` (that zone's id). MCP Worker (Phase 8b): `APP_URL` (the same
  value as the jobs Worker's; it issues the tokens), `MCP_URL` (the same value as that
  environment's app Worker), `MCP_SWITCH` (`on`) and `OUTBOX_KEY` (the same value as that
  environment's app, pages and jobs Workers: the publish tools write outbox rows). Every
  declared secret must be set before `cf deploy` (it checks that each exists, not its value,
  so an optional one may be blank).
- A Worker's first upload: `cf` can't set secrets on a Worker that doesn't exist yet, and the
  deploy workflow sends none, so upload it once by hand from an up-to-date `main` with its
  values in a temporary JSON file (`cf build --mode <mode>`, then `cf deploy --prebuilt --mode
  <mode> --secrets-file <file>`), and delete the file. JSON, not dotenv: there, a value already
  in the shell's environment wins over the file's.
- `papertwig.link` needs a proxied `AAAA` record `*` → `100::`, by hand: it sends every
  project's address, production's and preview's, to the pages Workers. **Never delete it:**
  without it every form, waitlist, board and wall is offline (it was, for a short while, on
  2026-12-24).
- Custom domains (Cloudflare for SaaS; why and how in `docs/CUSTOM-DOMAINS.md`), once per
  environment on its own zone:
  `papertwig.link` for production, `papertwigstg.page` for preview (registered at name.com
  on 2026-12-16 for a year; its nameservers point at Cloudflare, same account as the
  Workers, so routes can be set on it). On that zone: enable Custom Hostnames, add a
  proxied `AAAA` record `fallback` → `100::` and make `fallback.<zone>` the fallback origin,
  and add a proxied `CNAME` `customers` → `fallback.<zone>` (the target customers point
  their subdomain at; `customHostnamesZone` in `packages/platform/src/resources.ts`). The
  pages Worker's `*/*` route on that zone (production; preview has it as well as
  `*--preview.papertwig.link/*`) then serves every custom hostname. Renew
  `papertwigstg.page` before it lapses, or preview's custom domains stop.
- Per environment, the Workers also need a Hyperdrive config (caching off, direct Neon
  host; its ID goes in `HYPERDRIVE_IDS` in `packages/platform/src/resources.ts`) and the
  queues `papertwig-outbox[-preview]` and `papertwig-outbox[-preview]-dlq`, and the KV
  namespace `papertwig-snapshots[-preview]` (its ID in `SNAPSHOTS_KV_IDS`, same file), and
  the R2 bucket `papertwig-uploads[-preview]` (bound by name; R2 must be enabled on the
  account in the dashboard first). Routes are in each Worker's `cloudflare.config.ts`
  (`triggers.fetch`; the production custom domains `papertwig.com` for the app and
  `docs.papertwig.com` for the docs under `domains`)
  and applied by `cf deploy`, or alone with
  `cf workers triggers deploy --prebuilt --mode <mode>` after `cf build`. The upload and submit rate limiters need nothing
  created: their namespace numbers are in `uploadRateLimitNamespace` and
  `submitRateLimitNamespace`, same file.

### Jobs schedule (database time)

The jobs Worker's regular checks run every `CHECK_EVERY_MINUTES`, set in
`apps/jobs/cloudflare.config.ts` (`bindings.text("60")`; 1, 2, 3, 4, 5, 6, 10, 12, 15, 20,
30 or 60). Each run wakes Neon, whose free plan counts the hours it is awake, so it is an
hour. Once paying Neon for more time is worth it, lower it (10 brings back the old
10-minute billing check), commit and deploy; a value not in that list is logged as an
error and read as 60. Nothing in `secrets/` changes. In the same file,
`HELD_EMAILS_PER_HOUR` (`bindings.text("2")`, 0 to 1000) is how many unlocked signups'
confirmation emails go out an hour, for all customers together: 2 is about 50 a day, half of
Resend's free 100. Raise it when our email plan allows more. `INVITE_EMAILS_PER_DAY`
(`bindings.text("30")`, 0 to 1000) is the same for testimonial invites, in 24 hours. To try a run locally with
`pnpm --filter @papertwig/jobs dev`, post to the Local Explorer:

```sh
curl -X POST 'http://localhost:5175/cdn-cgi/local/explorer/api/local/scheduled?worker=papertwig-jobs' \
  -H 'Content-Type: application/json' -d '{"cron":"* * * * *","scheduled_time":<epoch ms at minute 7>}'
```

## Logs

Workers Logs keeps seven days. Dashboard: Workers & Pages, the Worker, Observability. Or
stream with your own `cf` login:

```sh
cf observability tail --all     # --worker <name> received nothing in two tries on 2026-12-04
```

To find an error a person reports, search for the `x-request-id` they quote (the `cf-ray`,
without the `-MRS` suffix the response header shows)
or the digest on their error page; `request.error` lines carry both.

## Roll back

Every deploy is a Worker version tagged `<commit> run <run id>` (`--message`). Rolling back
points a Worker at an earlier version; nothing is rebuilt. One Worker at a time, with your
own `cf` login:

```sh
cf workers deployments list --worker papertwig-app          # newest first; find the version_id
cf workers deployments create --worker papertwig-app --strategy percentage \
  --versions '[{"version_id":"<earlier version_id>","percentage":100}]'
```

Roll forward the same way with the newer `version_id`. Rolling back does not undo
migrations, and the next deploy from `main` replaces the rolled-back version.
