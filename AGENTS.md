# Rules for AI agents working on Papertwig

Read this file, `docs/PROGRESS.md` and the current file in `docs/phases/` before doing anything.

## Project

A micro-SaaS suite of three tools, each named after a plant: Pitcher Forms (waitlist is a
form template), Acorn Feedback (ideas, roadmap and a changelog tab) and Dandelion
Testimonials. Use the plant names in the dashboard's top bar and page titles, on
landing pages and in copy; the dashboard sidebar uses plain names (Forms, Feedback,
Testimonials). Use plain function words in code, tables and routes (`form`,
`waitlist`, `idea`, `changelog_post`, `testimonial`).
Next.js + TypeScript on Cloudflare Workers, Postgres. Details: `docs/ARCHITECTURE.md`.

## How to work

1. Plan first. No code until the owner approves the plan.
2. Do one slice at a time, only what the phase file asks for.
3. Prefer the smallest solution. No speculative abstractions, no extra features.
4. If a doc is wrong or two docs conflict, stop and say so.
5. Report honestly. Never say something works unless you ran it. Mark untested items.
6. After two failed attempts at the same problem, stop, explain and propose options.

## Commands

Needs Node 24.22+ (`.nvmrc`), pnpm 12.25.1 (`packageManager`) and Docker. Full list with
setup and database commands: `docs/COMMANDS.md`. From the repo root:

```sh
pnpm install                              # once, and after pulling dependency changes
pnpm exec playwright install chromium     # once, for pnpm e2e
# once: copy secrets/.env.example to secrets/.env and fill in (see docs/COMMANDS.md)
pnpm dev        # app :5173, pages :5174, jobs :5175, docs :5176, mcp :5177
pnpm check      # Biome lint and format check (pnpm exec biome check --write . fixes)
pnpm typecheck  # generates Worker and route types, then tsc in every package
pnpm test       # Vitest unit tests (*.test.ts next to the code)
pnpm e2e        # stop pnpm dev first (its jobs Worker eats the tests' emails); builds app
                # pages and mcp, serves them on :4301-:4303, plus app dev on :5173, runs Playwright
pnpm e2e:quick <spec files>  # during a slice: the main flows plus the specs it touches;
                # the full pnpm e2e runs once before a PR and at each phase's exit gate
pnpm db:up      # local Postgres 18 in Docker on :5434
pnpm db:migrate # apply migrations (local only); pnpm db:generate after a schema change
pnpm db:seed    # two seed users and workspaces (local only)
pnpm test:db    # database tests; needs pnpm db:up
pnpm build      # builds every app
```

`spikes/` is Phase 0 reference code with its own installs; root commands ignore it.

## Your knowledge is probably out of date

This stack includes recent releases: vinext 1.x, the Cloudflare `cloudflare.config.ts`
format, shadcn/ui on Base UI, Better Auth 1.7, Zod 4, Tailwind 4.

- Before using an API, read the installed package (types, README) or official docs.
- Never invent a package, option or CLI flag. Check `npm view <name>`.
- Do not "fix" errors by downgrading versions or switching frameworks.
- vinext reimplements the Next.js API; the `next` package is not installed, so there
  is no Next.js version to pin. Stay on vinext 1.2.0 or later, `@vitejs/plugin-rsc`
  0.5.37 or later and `@vinext/cloudflare` 1.1.1 or later (security fixes). Check
  vinext's GitHub security advisories at the start of each phase.
- Keep TypeScript on 6.x. Version 7.0 has no stable programmatic API for tooling.

## Reuse before building

1. Check `docs/REUSE.md`.
2. Check the shadcn registry and the registries listed there.
3. Check for a maintained library.
4. Only then write it yourself, and say why.

- Ask before adding any dependency. State licence, size, last release and why.
- Allowed licences: MIT, Apache-2.0, BSD, ISC, MPL-2.0, OFL (fonts), Unlicense, CC0-1.0
  (artwork only, such as avatar styles).
- Never copy code from AGPL, GPL, FSL, BSL or "source available" projects.
  Read them for product ideas only. Never paste their code into this repo.
- Never copy another site's logo, illustrations, text or testimonials. One exception
  (owner, 2026-12-22; DECISIONS): platforms' marks on a social post's card, linking to the
  post, drawn unaltered from Simple Icons (CC0), and never LinkedIn's.

## Architecture invariants (never break these)

- Every tenant table has `workspace_id`. Every query goes through a repository
  function whose first argument is `workspaceId`. Public routes derive it from
  the resolved host and resource, never from request input.
- Each new tenant table gets a test proving workspace A cannot read or write B.
- Raw page views never go into Postgres. Use Analytics Engine and daily rollups.
- Side effects (email, webhooks, snapshot rebuilds) go through the outbox table
  and a queue. Consumers are idempotent.
- Incoming webhooks: verify the signature on the raw body, then process once per
  event ID inside one transaction.
- Customer content is served only from `papertwig.link` (the pages domain) or a customer domain.
  The app's session cookies never reach those hosts.
- Cloudflare bindings are accessed only through `packages/platform`.
- Do not use Cache Components, `"use cache"` or Partial Prerendering.
- Plan limits come from `packages/core/src/plans.ts`. No hard-coded limits elsewhere.
- Billing code goes through the `BillingProvider` interface.

## Code standards

- TypeScript strict. No `any`, no non-null assertions to silence errors.
- Validate every external input with Zod at the boundary.
- Server Components by default. Add `"use client"` only for interactivity.
- Authorise inside every Server Action and route handler. UI hiding is not security.
- Business logic lives in `packages/core`, free of framework imports.
- Errors: typed results for expected failures; log unexpected ones with a request ID.
- Never log emails, form answers, tokens or secrets.
- Files over about 300 lines or functions over about 50 lines need a reason.
- Database changes only through Drizzle migrations. Never edit an applied migration.

## UI standards

- Follow `docs/DESIGN.md`. Use theme tokens, never raw hex values in components.
- Every screen has loading, empty, error and success states.
- Keyboard accessible, visible focus, labelled inputs, contrast at least 4.5:1.
- Check at 390px and 1440px.

## Definition of done

- [ ] Acceptance criteria met, each with evidence
- [ ] `pnpm check && pnpm typecheck && pnpm test && pnpm build` pass
- [ ] Tests added for logic, authorisation and failure paths
- [ ] No new secrets, warnings or unused code
- [ ] `docs/PROGRESS.md` updated; decisions recorded in `docs/DECISIONS.md`

## Ask before

Adding dependencies, changing the schema beyond the plan, deleting data or files,
touching production, deploying, pushing, spending money, or contacting anyone.

## Never

Commit secrets, disable or skip tests to get green, weaken a security check,
invent customers, numbers or testimonials in the UI, or run destructive database
commands against anything except the local development database.
