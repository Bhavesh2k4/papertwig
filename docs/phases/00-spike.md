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

- [ ] A written table: each item PASS or FAIL, with numbers.
- [ ] `DECISIONS.md`: stay on vinext or switch; database host; exact versions.
- [ ] `ARCHITECTURE.md` updated where reality differed.
- [ ] Owner approves. If vinext fails any of slices 1 to 3 or 6, try the fallback
      before Phase 1.

**Not now:** design, UI polish, product features.
