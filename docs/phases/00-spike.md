# Phase 0: prove the stack

**Goal:** show the risky parts work together on a deployed preview before building
features. Spike code lives in `spikes/` and may be thrown away.

**Owner provides:** Cloudflare account (logged in with `cf`), Neon free-tier
Postgres, Resend free account (magic links), Dodo test-mode keys, a Cloudflare API
token for the Analytics Engine query. Turnstile uses Cloudflare's public test keys.
Domains (bought 2026-12-03): `papertwig.com` is the app domain, `papertwig.link`
the pages domain. Slice 6 is tested locally with `Host` headers and deployed on
`*.papertwig.link`.

## Slices

1. **Hello Workers.** `pnpm create vinext-app@latest`; deploy a preview.
   - [ ] A Server Component, a route handler and a Server Action work when deployed.
2. **Database.** Drizzle and `pg` through Hyperdrive with caching disabled.
   - [ ] One migration runs locally and on the test database.
   - [ ] Insert then immediate read returns the new row.
3. **Auth.** Better Auth magic link and organization plugin.
   - [x] Sign up, sign in, sign out, create a workspace on the preview.
4. **Async.** Outbox row, Queue, consumer Worker, scheduled sweeper.
   - [x] A forced consumer failure retries and does not repeat the side effect.
5. **Edge pieces.** KV snapshot, Turnstile check, one Analytics Engine write and query.
6. **Host routing.** Resolve a project from a wildcard subdomain.
   - [x] `<project>.papertwig.link` serves only that project; app routes and cookies
         stay off pages hosts (local and deployed).
7. **Billing probe.** Dodo test checkout; verify a webhook on the Worker.
   - [x] A tampered body is rejected; a replayed event changes nothing.
8. **Budgets.** Measure Worker bundle size, CPU time, JavaScript sent and LCP for
   a sample public form.

## Exit gate

- [x] A written table: each item PASS or FAIL, with numbers.

| Slice | Result | Numbers (details in PROGRESS.md) |
|---|---|---|
| 1. Hello Workers | PASS | Server Component, route handler, Server Action deployed and in local workerd |
| 2. Database | PASS | Migration local and Neon, second run no-op; read-after-write 20/20 deployed; `/api/ping` 355 ms median (see slice 8) |
| 3. Auth | PASS | 41/41 checks; owner signed up, created a workspace, signed out and in on the preview |
| 4. Async | PASS | Forced failure retried once, one side effect; 40/40 checks; magic link delivered via the queue |
| 5. Edge pieces | PASS | KV page served 58 s after publish; Turnstile pass and fail deployed; AE 21/21 views counted |
| 6. Host routing | PASS | 63/63 checks; live: only the project's page on its host, app routes 404, no `Set-Cookie` |
| 7. Billing probe | PASS | Tampered, re-serialised, unsigned 401; replay stores nothing; 10/10 real Dodo test events |
| 8. Budgets | PASS | LCP 966 ms (< 2.5 s); submit p95 722 ms (< 800 ms); JS 144.2 KiB (no limit); bundle 608.57 KiB; CPU p50 15-18 ms |

Carried into Phase 1, not failures: each Neon query is ~150 ms from Workers serving India
(Marseille to Singapore), so submit p95 has only 78 ms spare; Workers plan unconfirmed
(Free caps CPU at 10 ms); not tested: JavaScript off for sign-in, dead-letter queue on
Cloudflare, a true cold start.

- [x] `DECISIONS.md`: stay on vinext or switch; database host; exact versions.
- [x] `ARCHITECTURE.md` updated where reality differed.
- [x] Owner approves (2026-12-03). If vinext fails any of slices 1 to 3 or 6, try the fallback
      before Phase 1.

**Not now:** design, UI polish, product features.
