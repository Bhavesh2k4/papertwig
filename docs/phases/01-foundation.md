# Phase 1: foundation

**Goal:** a clean monorepo any later slice can build on.

## Slices

1. **Workspace.** Layout from `ARCHITECTURE.md`; strict TypeScript; Biome; scripts
   `dev`, `check`, `typecheck`, `test`, `e2e`, `build`.
   - [x] A fresh clone runs with documented commands. Add them to `AGENTS.md`.
2. **Local data.** Docker Postgres, migrations, seed script, `.env.example`,
   env validation.
3. **Design system.** Tokens, fonts, shadcn components, Lucide icons, the bird
   sketches from `assets/illustrations` through the image component, a `/dev/ui` page (not in production) showing
   every component and state.
   - [x] Contrast checked; matches `DESIGN.md` at 390px and 1440px.
4. **App shell.** Sidebar layout, page header, empty state, error and not-found pages.
5. **CI and environments.** GitHub Actions runs all checks; preview and production
   are separate, with separate databases and secrets.
   - [x] A failing test blocks the pipeline.
6. **Observability.** Request IDs, structured logs, health route.

## Exit gate

- [x] CI green, preview deployed, rollback tried once.

**Not now:** auth screens, product tables, landing page.
