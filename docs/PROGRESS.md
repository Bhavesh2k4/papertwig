# Progress

Keep this short. Replace old detail with the current state.

**Current phase:** 00-spike
**Current slice:** 1 done (Hello Workers); next slice 2

## Done

- Slice 0: git repo, `.gitignore`, doc fixes from the Phase 0 review.
- Slice 1: `spikes/01-hello-workers` deployed to
  https://papertwig-spike-01.bhavesh-oct2k4.workers.dev. Server Component, route
  handler and Server Action (Zod validation, valid/empty/over-length) PASS deployed
  and locally in workerd. Typecheck and build pass. Installed: vinext 1.4.7,
  @vinext/cloudflare 1.5.0, Vite 8.3.0, React 19.3.1, TypeScript 6.0.3, Zod 4.6.7,
  cf 1.0.0-rc.7, @cloudflare/vite-plugin 2.0.0-rc.8. Server bundle 100 KB gzipped.

## Next

Phase 0, slice 2 (Database): plan first.

## Open issues and blockers

- Build prints warnings from inside vinext (INEFFECTIVE_DYNAMIC_IMPORT,
  SOURCEMAP_BROKEN). Not from our code; recheck on vinext upgrades.
- The first Server Action call right after the first deploy took tens of seconds;
  every later call, including after reload, took about 200 ms. Not explained.
- Not tested: the Server Action form with JavaScript disabled.
- The spike scaffold uses `"latest"` for react, react-dom, tailwind and types; the
  lockfile pins them. Pin exact versions when moving to `apps/`.

- Two domains not bought; name and trademark not checked.
- Papertwig logo and favicon not made (see `assets/README.md`).
- Payment processor applications not confirmed.

## Waiting on the owner

- Accounts and test keys listed in `START-HERE.md`.
