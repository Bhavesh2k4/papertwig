# Progress

Keep this short. Replace old detail with the current state.

**Current phase:** 00-spike
**Current slice:** 5 done (Edge pieces), pending owner review; next slice 6

## Done

- Slice 0: git repo, `.gitignore`, doc fixes from the Phase 0 review.
- Slice 1: `spikes/01-hello-workers` deployed to
  https://papertwig-spike-01.bhavesh-oct2k4.workers.dev. Server Component, route
  handler and Server Action (Zod validation, valid/empty/over-length) PASS deployed
  and locally in workerd. Typecheck and build pass. Installed: vinext 1.4.7,
  @vinext/cloudflare 1.5.0, Vite 8.3.0, React 19.3.1, TypeScript 6.0.3, Zod 4.6.7,
  cf 1.0.0-rc.7, @cloudflare/vite-plugin 2.0.0-rc.8. Server bundle 100 KB gzipped
  (method not recorded).
- Slice 2: same spike, `/api/ping` through Hyperdrive (caching disabled, confirmed
  with `cf hyperdrive get`) to Neon (Postgres 18.7, ap-southeast-1). Migration
  `0000_spike_ping` ran locally (Docker Postgres 17) and on Neon; a second run applied
  nothing (one row in `__drizzle_migrations` on each). Insert then immediate read PASS
  locally and deployed; 20/20 read-after-write fresh deployed, two runs. Validation,
  401 and 404 checks PASS. `db/checks.ts`: tenant isolation and input checks, 14/14
  PASS locally. Added drizzle-orm 0.45.4, pg 8.23.1, uuidv7 1.2.1, drizzle-kit 0.31.11,
  @types/pg 8.23.1. Server JS gzipped (all bundle `.js`, `gzip -9`): 326 KB at slice 1,
  373 KB now (+47 KB).
- Slice 3: Better Auth 1.7.29 magic link + organization, Resend 6.41.0. Migration
  `0001_auth` ran locally and on Neon; a second run applied nothing (two rows in
  `__drizzle_migrations` each). `db/auth-checks.ts` 41/41 PASS locally: input, link host
  from `BETTER_AUTH_URL`, hashed token, single use, expiry, email case, cookie flags,
  rate limit (6th request 429), B cannot read, list, activate, rename or delete A's
  workspace, sign-out. `db/checks.ts` still 14/14. Deployed preview with curl: dashboard
  redirects to sign-in, invalid link shows the error, 6th link request in a minute is 429
  (requests 1.0-1.5 s each including Resend). Bundle JS (same method): 608 KB (+235 KB).
  Owner's manual pass on the preview, 2026-12-02: sign up, create workspace, sign out,
  sign in again, reused link rejected. PASS.

- Slice 4: outbox (`0002_outbox`, sealed payloads), queue consumer
  and cron sweeper in `spikes/02-jobs`; sign-in email moved to the outbox.
  `db/outbox-checks.ts` 40/40 PASS locally, including forced failure after the effect
  (retry, one effect) and two consumers at once (one effect); removing the row lock makes
  the concurrency checks fail. `checks.ts` 14/14, `auth-checks.ts` 41/41. Typecheck and
  build pass for both spikes. Local `vite dev` of the jobs Worker: sweep -> consume ->
  forced failure -> queue retry after 30 s -> done, 1 effect, 2 attempts, payload cleared.
  A real sign-in request wrote a sealed `auth.magic_link` row (no plaintext email or
  token); the local jobs Worker decrypted it, Resend rejected the dummy key (401) and
  the job was marked `permanent:validation_error` without retries. Jobs bundle 147 KB
  gzipped (Vite report).

  Deployed 2026-12-02: queues `papertwig-spike-outbox` and `-dlq` created; consumer
  confirmed with DLQ, 5 retries, 30 s delay, batch 10. `0002_outbox` on Neon (a second
  run applied nothing). Jobs Worker `papertwig-spike-jobs` (Workers Logs on, no
  workers.dev URL); secrets confirmed `secret_text`. Forced failure deployed, second
  run: first attempt at +46 s (cron), retry at +76 s, done, 1 effect, 2 attempts,
  payload cleared; logs show `outbox.sweep` and `outbox.consume` retry then done. Magic
  link deployed to `delivered@resend.dev`: request 200 in 2.0 s, processed 5.7 s after
  the row was written, 1 attempt, no error, payload cleared. Owner signed in on the
  preview with a real inbox, 2026-12-02: link arrived via the queue and worked. PASS.

- Slice 5: KV snapshot, Turnstile, Analytics Engine (option A: no Postgres fallback).
  `POST /api/publish` -> outbox `spike.snapshot` -> jobs Worker writes KV
  `snap:v1:<host>:<slug>` (same version no-op, older never replaces newer) -> `/p/<slug>`
  reads KV, writes one AE data point (IDs only), shows Turnstile; Server Action verifies
  (fails closed). KV namespace `papertwig-spike-snapshots` shared by both Workers; AE
  dataset `papertwig_spike_views`. `db/edge-checks.ts` 50/50 (two deliberate breaks
  caught); `checks.ts` 14/14, `auth-checks.ts` 41/41, `outbox-checks.ts` 40/40; typecheck
  and build pass for both. No new dependencies, no migration. Deployed 2026-12-02:
  publish rejects missing/wrong token (401) and bad body (400); job processed 6.2 s after
  the row (1 attempt, payload cleared); page served v1 58.3 s after publish (the earlier
  404 reads cached the miss in KV for about 60 s) and v2 34.0 s after publish. AE: 21 views
  sent, query showed 21/21 (no sampling) within about 45 s of the last view. Turnstile
  deployed in Chrome with Cloudflare test keys: always-pass "Verified." (twice, widget
  reset between), always-fail rejected. Locally the server logged `ok` for two submits.

## Next

Owner reviews slice 5, then Phase 0 slice 6 (Host routing): plan first. Key rotation
(Neon, Resend, AE token) deferred by the owner; do it before Phase 0 closes.

## Open issues and blockers

- Build prints warnings from inside vinext (INEFFECTIVE_DYNAMIC_IMPORT,
  SOURCEMAP_BROKEN). Not from our code; recheck on vinext upgrades.
- The first Server Action call right after the first deploy took tens of seconds;
  every later call, including after reload, took about 200 ms. Not explained.
- Not tested: the Server Action form with JavaScript disabled.
- The spike scaffold uses `"latest"` for react, react-dom, tailwind and types; the
  lockfile pins them. Pin exact versions when moving to `apps/`.
- Deployed `/api/ping` calls take about 355 ms median, 445-835 ms p95 (one connect
  plus one query each); locally 12 ms. The first call after deploy took about 1.1 s.
  Not explained yet: Worker location versus Neon in Singapore, per-request connect.
  Measure again in slice 8 against the 800 ms submit budget.
- Local Docker runs Postgres 17; Neon runs 18.7. Match them in Phase 1 slice 2.
- `drizzle-kit` pulls in esbuild; its install scripts are denied in
  `pnpm-workspace.yaml` (`esbuild: false`). drizzle-kit works without them.
- Neon password was pasted in chat on 2026-12-02: owner to reset it, then update
  `.env.neon` and the Hyperdrive config (`cf hyperdrive edit`).
- Resend API key was also pasted in chat on 2026-12-02: rotate it with the Neon password,
  then update `.env`, `.dev.vars` and the Worker secret.
- Slice 3 not tested: cookie flags on the deployed host (checked locally only);
  JavaScript disabled; 390/1440 px.
- Deployed, a POST to `/api/auth/sign-in/magic-link` with a foreign `Origin` returns
  vinext's 404 page; locally Better Auth returns 403. Both reject; the layer is unconfirmed.
- An older `vite preview` of this spike (started 19:25 on 2026-12-02) still holds local
  port 4173, so the local auth URL uses 4180. Stop it by hand if not needed.
- `/api/ping` stays deployed behind `SPIKE_TOKEN`. Remove it or the Hyperdrive config
  when Phase 0 closes.

- Two domains not bought; name and trademark not checked.
- Papertwig logo and favicon not made (see `assets/README.md`).
- Payment processor applications not confirmed.

- Slice 4: right after the first jobs deploy nothing ran for about 6 minutes (the job
  stayed at 0 attempts); logs were off then, so the cause is unknown. After enabling
  logs and redeploying, every run worked on time. Recheck on the next fresh deploy.
- Slice 4 not tested: the dead-letter queue on Cloudflare, a queue send failing inside
  the sign-in request (the sweeper should pick the row up within about 3 minutes), and
  the Resend idempotency key actually suppressing a duplicate (checked by design only).
- The web Worker still holds an unused `RESEND_API_KEY` secret; remove it with the key
  rotation.
- The Neon connection string, password included, was printed in this session's tool
  output on 2026-12-02 (`.env.neon` value is quoted): one more reason to rotate it.

- Slice 5 not tested deployed: the spent-token Turnstile key (`3x`). The page showed a
  rejection, but secret changes took up to about 95 s to reach the edge and the web Worker
  has Workers Logs off, so it may still have been the always-fail key. Covered by
  `edge-checks.ts`; retest with logs on if needed.
- Slice 5: a KV miss is cached at the edge for about 60 s, so a page that 404'd just
  before publish can stay 404 for a minute. Phase 3 previews read Postgres; keep it in
  mind for the publish UX.
- Slice 5: Analytics Engine had to be switched on once per account in the dashboard;
  until then the SQL API answered 403 to a correctly scoped token. Do it for the
  production account too.
- Slice 5: deployed `SPIKE_TOKEN` did not match local `.env`; with the owner's OK it was
  set to the local value on 2026-12-02 (the old deployed value is gone).
- The AE read token (`papertwig-spike-ae-read`, no expiry) was pasted in chat on
  2026-12-02: roll it with the Neon and Resend keys.
- Not yet tried: the `analytics-sql` Worker binding (query AE without an API token);
  possible fit for the Phase 1 rollup job.

## Waiting on the owner

- Accounts and test keys listed in `START-HERE.md`.
