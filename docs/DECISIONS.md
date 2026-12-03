# Decisions

Newest first. Format: date, decision, why, what would make us change it.

## 2026-12-03: Phase 0 slice 7 (billing probe)

- Dodo stays the processor; apply to Creem as the second. Why: Dodo pays out to India,
  takes UPI and signs with Standard Webhooks; Creem is about 1 to 2 points cheaper on
  international subscriptions (vendor pages, not re-checked). Stripe is invite-only in
  India. Change if: Dodo rejects the application or fees matter more than UPI.
- Probe now, full billing in Phase 6. Slice 7 proves only raw-body verification and
  once-only processing on vinext/Workers; plans, portal and enforcement wait.
- `standardwebhooks` pinned to 1.3.0, not 1.4.x. Why: 1.4.0 and 1.4.1 were a day old and
  pnpm wanted a `minimumReleaseAgeExclude` entry; we keep the policy instead. The
  verify path is the same (1.4.x only made the ed25519 import lazy). Change if: needed.
- The workspace travels as `metadata.workspace_id` on the checkout and is trusted only
  after the signature is verified and the workspace exists; otherwise the event is stored
  and acknowledged (`unknown_workspace`) and nothing else changes.
- Order: a subscription change applies only if the event's `timestamp` is newer than the
  last applied one (same timestamp counts as stale). Status values are Dodo's enum; an
  unknown status is a 400 so it shows up rather than being guessed.

## 2026-12-03: Phase 0 slice 6 (host routing)

- Domains: `papertwig.com` is `{APP_DOMAIN}`; `papertwig.link` is `{PAGES_DOMAIN}`. Both
  bought by the owner on Cloudflare Registrar. Supersedes "Domains bought later" (slice 0
  entry): slice 6 can now be tested deployed. Name check: owner found only "papertwigs",
  a floral shop on Etsy; no formal trademark search done.
- A subdomain resolves to its project through Postgres (`spike_project.slug`, globally
  unique), not a KV host map. Owner's choice. Why: matches the `project` table in
  ARCHITECTURE.md; costs one query per page view. Change if: slice 8 shows the public page
  budget cannot take it; then cache the host lookup in KV.
- Pages hosts are one label deep (`<project>.papertwig.link`). Why: Cloudflare's free
  certificate covers one level; deeper names need a paid certificate.
- Reserved subdomains: www, app, api, admin, mail, docs, blog, status; `xn--` labels are
  refused (lookalikes). The spike serves both hosts from one Worker; `proxy.ts` keeps the
  app's routes off pages hosts and public pages off the app host. In apps/, the separate
  `apps/pages` Worker replaces that gate.

## 2026-12-02: Phase 0 slice 5 (edge pieces)

- The spike proves the KV snapshot path only; no Postgres fallback on a KV miss. Why: no
  `form_version` table yet, and a plain Postgres read was proven in slice 2. Change if:
  Phase 3 publish, where the fallback is built as `ARCHITECTURE.md` describes.
- Turnstile widget rendered explicitly from a React effect, not by class name. Why:
  implicit rendering raced hydration when deployed. Phase 3 may use
  `@marsidev/react-turnstile`, which renders the same way.
- Analytics Engine queried from the owner's machine with a read-only token for the spike.
  Change if: the `analytics-sql` Worker binding works for the Phase 1 rollup job.

## 2026-12-02: Phase 0 slice 4 (async)

- Outbox payloads are sealed with AES-256-GCM (WebCrypto) under `OUTBOX_KEY`, with the row
  id as additional data, and set to null once processed. Why: the sign-in payload holds a
  live magic link, and tokens are otherwise stored hashed. Owner chose this over keeping
  the email in the request. Not done: key rotation (one key; rotating it strands unsent
  rows). Change if: we need rotation; then store a key id per row.
- `outbox.workspace_id` is nullable only for system topics (`auth.*`), enforced by a check
  constraint. Owner approved. Why: a sign-in email has no workspace. Update
  ARCHITECTURE.md's data model note when the real schema is written (Phase 1).
- `outbox.workspace_id` is `text`, to match Better Auth's `organization.id`.
- Delivery is at least once. The consumer processes a row under `SELECT ... FOR UPDATE`, so
  two deliveries never run a job at the same time, and handlers are idempotent by job id
  (Resend `idempotencyKey`, kept 24 hours by Resend). The row lock is held during the
  side effect (about 1 s for an email). Change if: lock waits show up under load; then
  claim with a lease column instead.
- Email 4xx other than 429 is permanent: the job is marked processed with
  `permanent:<code>` and not retried. This includes a wrong Resend key, so a bad deploy
  drops sign-in emails rather than retrying them (links expire in 10 minutes anyway).
- Queue: up to 5 retries 30 s apart, then the dead-letter queue. The cron sweeper (every
  minute) re-enqueues unprocessed rows older than 2 minutes with fewer than 6 attempts,
  50 per run. Duplicate messages are harmless.
- The jobs Worker is `spikes/02-jobs` (no fetch handler, no workers.dev URL), built with
  the Cloudflare Vite plugin, which is how `cf` builds a plain Worker. It imports spike
  01's modules by relative path; `withDb` moved to `db/connect.ts` so both Workers can
  use it. In `apps/` this becomes `apps/jobs` on `packages/core` and `packages/platform`.
- `spike_effect` is a spike-only table that stands in for an external side effect in the
  forced-failure test. Drop it when Phase 0 closes.

## 2026-12-02: Phase 0 slice 3 (auth)

- Better Auth 1.7.29 (magic link + organization) and resend 6.41.0 added; owner approved.
- Magic-link email is sent inside the request in Phase 0 only. This breaks the outbox
  rule on purpose; owner approved. It moves to the outbox in slice 4.
- Better Auth is built per request (`createAuth(db, config)`), because the `pg` client
  lives for one request. Config is passed in so checks run outside workerd.
- Rate limits are stored in Postgres (`rate_limit` table). Why: the default memory store
  is per isolate, so it does little on Workers. Change if: Postgres load matters; then
  use the Workers Rate Limiting binding as a custom store.
- The sign-in Server Action calls `auth.handler`, not `auth.api`. Why: Better Auth applies
  rate limits and origin checks only in the HTTP handler.
- Magic-link tokens stored hashed; links expire in 10 minutes; cookies always `Secure`;
  client IP from `cf-connecting-ip`; telemetry off.
- IDs: uuidv7 strings in `text` columns, as the Better Auth CLI (`auth@1.7.29`, run once
  with `pnpm dlx`, owner approved) generated them. The CLI writes timestamps without
  time zone. Revisit both in Phase 1 slice 2 when the real schema is written.
- Better Auth UI and react-email are deferred to Phase 2. A plain form is enough to
  prove the flow.

## 2026-12-02: Phase 0 slice 2 (database)

- Slice 2 extends `spikes/01-hello-workers` instead of a new spike folder. Why: owner
  asked; avoids duplicate scaffold. Worker name kept, so the URL did not change.
- Hyperdrive caching is turned off after creation with `cf hyperdrive edit
  --caching-disabled true`; `cf hyperdrive create` (cf 1.0.0-rc.7) has no caching
  option. Change if: `cf` adds the option at create time.
- Hyperdrive and migrations use Neon's direct host, not the `-pooler` host. Why:
  Hyperdrive pools itself; migrations need a session connection.
- Worker reads bindings with `import { env, waitUntil } from "cloudflare:workers"`;
  one `pg` client per request, closed with `waitUntil(client.end())`.
- Tenant isolation is shown by `db/checks.ts` (a plain Node script, per the spike
  waiver) rather than Vitest.

## 2026-12-02: Phase 0 spike checks

- Spikes in `spikes/` need `typecheck`, `build` and a smoke script, not
  `pnpm check` (Biome) or `pnpm test` (Vitest). Why: throwaway code; adding the
  tooling there is wasted. Change if: spike code is moved into `apps/` (then the
  full definition of done applies).
- Spike 01 scaffolded with `create-vinext-app@1.1.0`, no data cache, CDN cache,
  image optimisation or prerendering. pnpm build scripts allowed for `workerd` only.
- `vinext-cloudflare deploy --preview` sets the config mode only; it deploys to the
  Worker's normal workers.dev URL. Separate preview URLs are still to be worked out.

## 2026-12-02: Version floor for vinext, and Node

- vinext does not install the `next` package, so the old "Next.js 16.4.5 or later"
  rule had nothing to apply to. The floor is now vinext 1.2.0, `@vitejs/plugin-rsc`
  0.5.37 and `@vinext/cloudflare` 1.1.1, from vinext's two published advisories
  (GHSA-8969-277p-8rrm, GHSA-2956-r8mj-w5c4). Not checked: whether vinext has its own
  versions of the Next.js November 2026 issues. Change if: vinext publishes new
  advisories (check each phase).
- Local Node is 24.23.0 (Homebrew `node@24`). Why: `cf@1.0.0-rc.7` needs 24.22 or
  later; staying on the 24 LTS line was the smallest change. Change if: `cf` raises it.

## 2026-12-02: Phase 0 setup

- Package manager stays pnpm, as written. Bun was considered and dropped.
- Cloudflare config uses the `cf` CLI and `cloudflare.config.ts`, the vinext
  default. Why: current Cloudflare path. Change if: the release candidate blocks
  us; then use the legacy Wrangler setup.
- Test database: Neon free tier. Change if: limits or latency hurt; the app only
  sees Hyperdrive, so moving host is a connection-string change.
- Email: Resend free account; onboarding sender is enough for Phase 0.
- Domains bought later. Slice 6 is tested locally only until then.
- Voter hashes use a stable secret; only IP hashes rotate.
- The audit PDF stays out of git (private).

## 2026-12-02: Three tools, three birds

- V1 is three tools: Magpie Forms, Owl Board, Parrot Wall. A waitlist is a template of
  Magpie Forms (form kind `waitlist`). The changelog is a tab of Owl Board. Why: the
  owner asked for three simple tools (like Youform, Canny, Senja); separate waitlist and
  changelog tools added names, pages and phases for no new buyer. Change if: customers
  ask for the waitlist or changelog on its own.
- Referrals stay, as part of the waitlist template (Phase 4). They are the main
  differentiator in the audit. Skipping them is allowed; record it here.
- Heron and Lark dropped. Only Magpie, Owl and Parrot have artwork.
- Waitlist stays a template, not a separate tool, with its own `/waitlist` landing page.
  Why: it shares the form engine (questions, publishing, spam checks, alerts, embed), so a
  separate tool would duplicate a dashboard, plan limits and a name for the same data.
  Only verification, referrals and queue position are waitlist-specific, and they live in
  their own table and phase. The risk is that people search "waitlist", not "form
  builder"; the `/waitlist` page fixes that by opening Magpie Forms with the template
  already chosen. Because it is its own form kind, it can be promoted to a standalone
  tool later without a rebuild. Change if: customers keep asking for the waitlist alone,
  or it brings most signups.

## 2026-12-02: Starting stack

- Next.js on Cloudflare Workers through vinext. Why: Cloudflare recommends it for
  new Next.js apps and hosting cost stays low. Change if: Phase 0 finds a blocker.
- Two Next.js apps (app and public pages). Why: customer content must live on a
  separate domain. Change if: public page budget cannot be met.
- Embeds are iframes from the pages app. Why: one renderer, strong isolation.
  The audit suggested lazy modules in Shadow DOM; iframes replace that for content,
  and Shadow DOM is used only for the launcher button.
  Change if: customers need content indexed on their own site.
- Postgres with Drizzle through Hyperdrive. Local Docker Postgres for development;
  production host (Supabase or Neon) decided in Phase 0.
- Own billing tables and a provider interface. Why: processor risk.
