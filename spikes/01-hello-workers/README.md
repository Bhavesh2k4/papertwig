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
- `SPIKE_TOKEN=... node smoke-db.mjs <base-url>` checks `/api/ping`.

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
