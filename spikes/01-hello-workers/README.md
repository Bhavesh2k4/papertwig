# Spike 01: Hello Workers

Throwaway. Proves a Server Component, a route handler and a Server Action work on
Cloudflare Workers through vinext.

Created with:

```sh
pnpm create vinext-app@1.1.0 01-hello-workers --platform cloudflare \
  --name papertwig-spike-01 --data-cache none --cdn-cache none \
  --image-optimization none --no-prerender --no-warm-cache --use-pnpm --disable-git --yes
pnpm approve-builds workerd && pnpm install
```

## Commands

- `pnpm typecheck`, `pnpm build`
- `pnpm start --port 4173` runs the built Worker locally in workerd
- `node smoke.mjs <base-url>` checks the page and `/api/hello`
- `pnpm exec vinext-cloudflare deploy --preview` deploys (needs `pnpm exec cf login`)

Deployed: https://papertwig-spike-01.bhavesh-oct2k4.workers.dev
(`--preview` sets the config mode; it deploys to the Worker's normal URL.)

## Slice 2: database

Proves Drizzle + `pg` through Hyperdrive (caching disabled) with read-after-write.

- `docker compose up -d` starts local Postgres on port 5433. `.env` (from `.env.example`)
  and `.dev.vars` hold `DATABASE_URL` and `SPIKE_TOKEN` for local runs.
- `pnpm exec drizzle-kit generate` writes migrations to `drizzle/`;
  `pnpm exec drizzle-kit migrate` applies them to `DATABASE_URL`. For Neon, export the
  direct (non-pooler) URL first: `set -a; . ./.env.neon; set +a`.
- `node --env-file=.env db/checks.ts` checks input validation and tenant isolation
  against local Postgres.
- `/api/ping` and `smoke-db.mjs` were removed when Phase 0 closed (`app/api/ping/input.ts`
  stays for `db/checks.ts`).

Hyperdrive config `papertwig-spike-01` (id in `cloudflare.config.ts`). `cf hyperdrive
create` has no caching option; caching was turned off afterwards with
`cf hyperdrive edit <id> --caching-disabled true` and confirmed with `cf hyperdrive get`.
The Worker secret was set with `cf workers secrets update SPIKE_TOKEN --worker
papertwig-spike-01 --type secret_text --text <value>`.

## Slice 3: auth

Better Auth magic link + organization plugin (a workspace is an organization).

- `lib/auth.ts`: `createAuth(db, config)`, input schemas, `slugify`, `createWorkspace`.
  `lib/session.ts` builds it per request from Worker secrets; `lib/email.ts` sends via Resend.
- Routes: `/api/auth/*` (Better Auth), `/sign-in`, `/dashboard` (workspaces, sign out).
- Secrets: `BETTER_AUTH_URL`, `BETTER_AUTH_SECRET`, `RESEND_API_KEY` (Worker secrets, and
  `.env` / `.dev.vars` locally; `.dev.vars` currently uses port 4180).
- `db/auth-schema.ts` was generated with
  `pnpm dlx auth@1.7.29 generate --config <file exporting auth> --output db/auth-schema.ts`.
  Migration `0001_auth`.
- `node --env-file=.env db/auth-checks.ts` checks input, magic link, cookies, rate limit,
  workspace isolation and sign-out against local Postgres.
- Resend's onboarding sender only delivers to the account owner's address or to
  Resend's test addresses such as `delivered@resend.dev`.

## Slice 4: async (outbox)

Outbox row -> Queue `papertwig-spike-outbox` -> consumer in `spikes/02-jobs`, plus a cron
sweeper there. The sign-in email now goes this way.

- `db/outbox.ts`: `insertOutbox`, `processOutboxMessage`, `findStale`. `lib/outbox-crypto.ts`
  seals payloads with `OUTBOX_KEY`. `lib/email.ts` is called by the jobs Worker.
- Migration `0002_outbox` (`outbox`, spike-only `spike_effect`).
- `node --env-file=.env db/outbox-checks.ts`: crypto, transactions, isolation, forced
  failure, concurrency, permanent errors, sweeper. Deletes the rows it creates.
- `node --env-file=<env> db/outbox-effect.ts add [--stale]` adds a `spike.effect` job;
  `... status <id>` prints its attempts, error code and effect count.
- New secret `OUTBOX_KEY` (same value on both Workers). `RESEND_API_KEY` is now only
  needed by the jobs Worker.

## Slice 5: edge pieces

KV snapshot, Turnstile check, Analytics Engine write and query.

- `POST /api/publish` (needs `x-spike-token`, body `{ "slug", "title" }`) writes a
  `spike.snapshot` outbox row; the jobs Worker writes `snap:v1:<host>:<slug>` to KV
  (`lib/snapshot.ts`; same version is a no-op, an older one never replaces a newer one).
- `/p/<slug>` reads the snapshot from KV only (404 and a `snapshot.miss` log on a miss; no
  Postgres fallback in this spike), writes one Analytics Engine data point
  (`lib/views.ts`, IDs only) and shows a Turnstile widget. Host fixed to `demo.spike.test`
  until slice 6.
- The form's Server Action checks the token with `lib/turnstile.ts` (fails closed, 5 s
  timeout, hostname check). Test keys: site key `1x00000000000000000000AA` (text binding);
  secret `1x…AA` passes, `2x…AA` fails, `3x…AA` answers "timeout-or-duplicate". Test
  secrets reply with hostname `example.com`, hence `TURNSTILE_HOSTNAME`.
- `node db/edge-checks.ts`: Turnstile, snapshot and data point checks (no database).
- `node --env-file=.env scripts/ae-query.mjs [slug] [minutes]` counts views through the
  Analytics Engine SQL API (`CF_ACCOUNT_ID`, `CF_ANALYTICS_TOKEN` in `.env`).
- Analytics Engine writes do nothing locally; test them deployed only. The account needed
  Analytics Engine switched on once in the dashboard (Workers & Pages -> Analytics Engine)
  before the SQL API stopped answering 403; the dataset is created by the first write.
- The widget uses explicit rendering (`render=explicit`, drawn in an effect). Implicit
  rendering raced React hydration when deployed and the widget vanished.
- Local KV: `cf kv keys put <key> --namespace-id <id> --local --body <json>` seeds the
  web Worker's local KV (only works once the binding has an `id`).
- Secret changes took up to about 2 minutes to reach the edge; wait before testing a new
  value. Workers Logs is on: `pnpm exec cf observability tail --worker papertwig-spike-01`.
- Jobs Worker deploy: `pnpm build && pnpm exec cf deploy` in `spikes/02-jobs`.

## Slice 6: host routing

- `lib/host.ts` sorts a request by its `Host` header: the app host (host of
  `BETTER_AUTH_URL`), `<project>.PAGES_DOMAIN` (`papertwig.link`, one label deep, reserved
  names refused) or unknown. vinext ignores `X-Forwarded-Host` unless
  `VINEXT_TRUSTED_HOSTS` is set; we do not set it.
- `proxy.ts` (vinext runs it before every Worker request): pages hosts serve only `/p/*`;
  the app host serves everything except `/p/*`; unknown hosts get 404.
- `/p/<slug>` resolves the project from the subdomain in Postgres (`db/projects.ts`,
  migration `0003_spike_project`), then reads the KV snapshot under that host and serves it
  only if its workspace matches the project's.
- `POST /api/publish` now takes `{ "project", "slug", "title" }`; workspace and host come
  from the project row (404 for an unknown project).
- `node --env-file=.env db/host-checks.ts`: host parsing, the route gate, lookup and
  isolation (local Postgres).
- Local HTTP checks: Vite's preview refuses unknown hosts, so start it with
  `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS=.papertwig.link,evil.example.com pnpm start --port 4180`
  and use `curl -H 'Host: demo.papertwig.link' http://localhost:4180/p/launch`. Seed a
  project with `insert into spike_project ...` and a snapshot with `cf kv keys put`.
- Deployed: proxied `AAAA *.papertwig.link -> 100::` (placeholder; only the Worker answers)
  and the route `*.papertwig.link/*` in `cloudflare.config.ts`. The workers.dev URL stays
  the app host. Try https://demo.papertwig.link/p/launch.

## Slice 8: budgets

The `/p/<slug>` form is now a sample public form (email, name, topic, message, Turnstile).
Its Server Action validates with Zod, verifies Turnstile, then resolves the project from the
host and inserts into `spike_submission` (migration `0005_spike_submission`) under the
project's workspace. It logs `submit.sample` with step timings only, never field values.

- `lib/submission.ts`: schema and `handleSubmit` (validate, then Turnstile, then store).
  Server only: the client form imports `lib/topics.ts` so Zod stays out of the browser.
- `db/submissions.ts`: `insertSubmission` writes only if the project belongs to the
  workspace (INSERT ... SELECT); `listSubmissions`.
- `node --env-file=.env db/submission-checks.ts`: validation, submit order, isolation.
- `node scripts/budget-submit.mjs <page-url> [count] [gapMs] [hostHeader]` posts the form as
  plain HTML with the Turnstile test token and prints client-side p50/p95. Locally:
  `node scripts/budget-submit.mjs http://localhost:4180/p/launch 20 50 demo.papertwig.link`.
- `node --env-file=.env scripts/budget-cpu.mjs <fromISO> <toISO>` prints Worker CPU and
  wall-time quantiles for a window (GraphQL Analytics, same token as `ae-query.mjs`). It
  cannot split by path, so run page loads and submits in separate windows.
- LCP and JS: `pnpm dlx lighthouse@13.6.0 <url> --only-categories=performance
  --output=json --chrome-flags="--headless=new"` (mobile preset, simulated throttling),
  five runs, median.
- Server step timings: `cf o11y telemetry query --body @q.json` with a `view: "events"`
  query and `parameters.needle.value: "submit.sample"`.
