# Commands

Every command runs from the repo root unless a section says otherwise. You need Node
24.22+ (`.nvmrc`), pnpm 12.25.1 (`packageManager`) and Docker (for the database).

## First time on a machine

```sh
pnpm install                              # also after pulling dependency changes
pnpm exec playwright install chromium     # browser for pnpm e2e
cp secrets/app/.env.example secrets/app/.env
cp secrets/pages/.env.example secrets/pages/.env
cp secrets/jobs/.env.example secrets/jobs/.env
cp secrets/scripts/.env.example secrets/scripts/.env
# then in secrets/scripts/.env set:
# DATABASE_URL=postgres://postgres:postgres@localhost:5434/papertwig
pnpm db:up && pnpm db:migrate && pnpm db:seed
```

Each `secrets/<worker>/.env.example` lists the variable names that Worker needs. It is
committed and never holds values. `.env` holds the values and is git-ignored.

## Daily work

| Command | What it does |
|---|---|
| `pnpm dev` | Runs all apps: app on :5173, pages on :5174, jobs on :5175 |
| `pnpm check` | Biome lint and format check |
| `pnpm exec biome check --write .` | Fixes what Biome can fix |
| `pnpm typecheck` | Generates Worker and route types, then runs `tsc` in every package |
| `pnpm test` | Vitest unit tests (`*.test.ts`); no Docker needed |
| `pnpm test:db` | Database tests (`*.db.test.ts`) on a throwaway database; needs `pnpm db:up` |
| `pnpm e2e` | Builds app and pages, serves them on :4301 and :4302, also starts the app dev server on :5173 (or reuses a running `pnpm dev`) for dev-only routes such as `/dashboard` until Phase 2, runs Playwright |
| `pnpm build` | Builds every app |

Before calling a slice done, run:
`pnpm check && pnpm typecheck && pnpm test && pnpm test:db && pnpm build`.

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

## One app at a time

```sh
pnpm --filter @papertwig/app dev        # or build, start (preview), typecheck
pnpm --filter @papertwig/pages dev      # or build, start (preview), typecheck
pnpm --filter @papertwig/jobs dev       # or build, typecheck
```

## Not yet

Deploy, preview environments, production migrations and CI arrive in Phase 1 slice 5.
`spikes/` is Phase 0 reference code with its own installs; root commands ignore it.
