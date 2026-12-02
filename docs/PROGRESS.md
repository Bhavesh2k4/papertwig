# Progress

Keep this short. Replace old detail with the current state.

**Current phase:** 00-spike
**Current slice:** 3 done (Auth); next slice 4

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

## Next

Phase 0, slice 4 (Async): plan first.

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
- Magic-link email is sent inside the request; move it to the outbox in slice 4.
- An older `vite preview` of this spike (started 19:25 on 2026-12-02) still holds local
  port 4173, so the local auth URL uses 4180. Stop it by hand if not needed.
- `/api/ping` stays deployed behind `SPIKE_TOKEN`. Remove it or the Hyperdrive config
  when Phase 0 closes.

- Two domains not bought; name and trademark not checked.
- Papertwig logo and favicon not made (see `assets/README.md`).
- Payment processor applications not confirmed.

## Waiting on the owner

- Accounts and test keys listed in `START-HERE.md`.
