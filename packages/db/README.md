# @papertwig/db

Drizzle schema, migrations and repositories. Every tenant repository function takes a
`WorkspaceId` first (`src/tenant.ts`); `src/tenant.test.ts` enforces it. See
`docs/ARCHITECTURE.md`, "Tenant guard".

## Local database

1. `cp secrets/.env.example secrets/.env` and set
   `DATABASE_URL=postgres://postgres:postgres@localhost:5434/papertwig`
   (the Docker dev password; not a secret, but `.env` stays out of git).
2. `pnpm db:up` starts Postgres 18 in Docker on 127.0.0.1:5434.
3. `pnpm db:migrate`, then `pnpm db:seed` (both safe to repeat).

Wipe everything with `docker compose down -v`.

- Schema change: edit `src/schema/`, then `pnpm db:generate` writes the next file in
  `drizzle/`. Commit it. Never edit an applied migration.
- Migrate and seed refuse any host other than localhost, 127.0.0.1 or ::1.
- Seed: two users (`seed-a@example.test`, `seed-b@example.test`), each owning one
  workspace (`seed-a`, `seed-b`), for A-cannot-reach-B tests.
- `pnpm test:db` (from the root) runs `*.db.test.ts` against a throwaway database on
  the same server and drops it afterwards (`createTestDatabase` in `src/test-database.ts`).
- `outbox.ts`: `insertOutbox`, `processOutboxMessage`, `findStaleOutbox`. System
  functions (the row carries the workspace), not tenant repositories.
- `workspace.ts`: `ensureWorkspace` and `findWorkspace`, by user (how a session finds its
  workspace). `ensureWorkspace` creates "My workspace" with the user as owner on first
  use, under a per-user advisory lock.
- `usage.ts`: tenant repository for monthly usage (`getUsage`, `addUsage`, one atomic
  upsert). Metrics and periods come from `@papertwig/core` plans.
- `project.ts`: tenant repository (`listProjects`, `getProject`, `createProject`,
  `renameProject`, `deleteProject`), workspace id first; typed `not_found` and
  `slug_taken` results.
