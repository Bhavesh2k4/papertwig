# Architecture

## Stack (versions seen on npm, 2 December 2026)

| Layer | Choice | Version |
|---|---|---|
| Language | TypeScript, strict (7.0.2 exists; stay on 6.x) | 6.0.3 |
| Runtime (local) | Node.js (`cf` needs 22.23+ or 24.22+) | 24.23.0 |
| Framework | Next.js App Router API, implemented by vinext (no `next` package) | |
| UI runtime | React | 19.3.1 |
| Build and Workers runtime | vinext and `@vinext/cloudflare` on Vite, `@vitejs/plugin-rsc`, `@cloudflare/vite-plugin` | 1.4.7, 1.5.0, 8.3.0, 0.5.41, 2.0.0-rc.8 |
| Hosting | Cloudflare Workers | Paid plan for production |
| Styling | Tailwind CSS | 4.3.5 |
| Components | shadcn/ui on Base UI | CLI 4.23.1, Base UI 1.9.0 |
| Auth | Better Auth + organization plugin | 1.7.29 |
| Database | Neon PostgreSQL via Cloudflare Hyperdrive (region chosen in Phase 1) | 18 |
| ORM | Drizzle ORM with `pg` (node-postgres) | 0.45.4, 8.23.1 |
| Validation | Zod | 4.6.7 |
| Forms in React | react-hook-form | 7.92.0 |
| Payments | `dodopayments` SDK behind our own interface; `standardwebhooks` | 2.66.0, 1.3.0 |
| Email | Resend + react-email | 6.41.0, 6.11.18 |
| Tests | Vitest, Playwright | 5.1.2, 1.65.1 |
| Lint and format | Biome | 2.6.9 |
| Packages | pnpm workspaces | 12.25.1 |
| Cloudflare CLI | `cf` with `cloudflare.config.ts` (release candidate) | 1.0.0-rc.7 |

Exact versions proven in Phase 0 are in `DECISIONS.md` (2026-12-03, Phase 0 exit).

`create-vinext-app` installs `typescript@latest` (7.x). Pin 6.0.3 right after
scaffolding. `cloudflare.config.ts` has no environment blocks: preview and
production differ through a config function that receives `isPreview` and `mode`.
If `cf` blocks us, use `--legacy-wrangler-cloudflare-init` and record it.

### Why vinext, and the way out

Cloudflare recommends vinext over OpenNext for new Next.js apps on Workers. It
reached 1.0 recently; Cache Components and Partial Prerendering are incomplete.
Phase 0 proves it with our real needs. To keep an exit:

- use only standard Next.js APIs;
- keep Cloudflare bindings inside `packages/platform`;
- if a blocker appears, switch to the OpenNext adapter or a Node host, and record it.

## Deployables

```
               papertwig.com                    *.papertwig.link and customer domains
                     |                                      |
              apps/app (Next.js)                     apps/pages (Next.js)
        marketing, dashboard, auth,          hosted forms, waitlist, board, wall,
          billing webhook                      public submit and vote routes
                     |                                      |
                     +------------ Hyperdrive --------------+
                                       |
                                   PostgreSQL
                     outbox -> Queue -> apps/jobs (Worker: queue + cron)
                                         email, webhooks, KV snapshots, rollups
   KV: published snapshots   R2: uploads, avatars   Analytics Engine: views, form funnel
```

`apps/widget` is a tiny vanilla TypeScript loader. It injects iframes that point
at `apps/pages` (`/embed/<form>`), so the same React pages serve both hosted and embedded
views and customer sites never run our UI code in their own origin. The pages Worker
builds it (a Vite plugin in its config) and serves it on each project's host. The same
loader puts the feedback launcher (Phase 7 slice 9) on a site: a "What's new" button in a
shadow root, which asks `/embed/feedback/latest` (the newest post's date, from the
changelog's KV copy, CORS `*`, cached five minutes; 404 while the board is closed) and
opens `/embed/feedback` in a drawer. Its one stored value is the date the visitor last
opened it, in the customer site's localStorage. It also puts the board's Roadmap or Changelog in
a page of the site (`data-papertwig-board`, Phase 10), an iframe sized by its messages.

`apps/docs` is the customer docs on `docs.papertwig.com`: static pages built by Starlight
(Astro) and served by an assets-only Worker with no bindings or secrets. It shares only the
colour tokens (`packages/ui/tokens.css`) and fonts with the other apps. The dashboard links
to it through `packages/core/src/docs-links.ts`.

## Repository

```
apps/
  app/        Next.js: marketing, dashboard, auth, billing
  pages/      Next.js: public pages and public routes
  jobs/       Worker: queue consumer and scheduled tasks
  widget/     embed loader, built with Vite
  docs/       Starlight (Astro): customer docs, static, docs.papertwig.com
packages/
  core/       pure domain logic: schemas, rules, positions, plans, billing interface
  db/         Drizzle schema, migrations, repositories
  ui/         shadcn components, theme tokens, public form renderer
  email/      react-email templates
  platform/   typed wrappers for bindings, env validation
  config/     tsconfig and shared settings
```

Dependency direction: `apps -> packages`; `core` imports no other internal package.

## Data model

IDs are UUIDv7, generated in the app. All tables have `created_at`; mutable ones
have `updated_at`. Every table below carries `workspace_id` except `billing_event`
(resolved after verification), `billing_customer` and `subscription` (a person's), and
`abuse_report` (filed by the public). Better Auth owns `user`, `session`, `account`, `verification`,
`organization` (our **workspace**), `member`, `invitation`.

| Table | Key columns and rules |
|---|---|
| `project` | workspace_id, name, slug (globally unique, used as subdomain, fixed once created), testimonials_open (Phase 8 slice 1: the collection form takes testimonials; default off), collect_page and collect_logo (Phase 10: the collection form's words, questions, theme and logo; null for the usual ones) |
| `custom_domain` | workspace_id, project_id (unique: one per project; cascade), hostname (unique per workspace, and among rows past `pending`: the first to prove a name keeps it), token (the TXT ownership value), status (pending, connecting, active, paused), provider_id (Cloudflare's custom hostname id), detail (a short code from the last check), checked_at, connected_at |
| `form` | workspace_id, project_id, kind (form, waitlist; one waitlist per project, a partial unique index), name, slug, status (draft, published), draft_schema, draft_revision, published_version_id (one of its own versions), password_hash, qr_style (the Share tab's QR code design, jsonb, not versioned; null for the plain code) |
| `form_version` | workspace_id, form_id, number (1, 2, 3 per form), schema; immutable (trigger) |
| `form_theme` | workspace_id, name (1 to 40 characters), look (jsonb: colours, fonts and shapes; never the logo or a picture); at most 30 a workspace |
| `email_code` | workspace_id, form_id or project_id (its testimonial page; exactly one, a check; cascade), email, code_hash, tries (up to 5), sent_at, confirmed_at; deleted a day after it was sent |
| `submission` | primary key (workspace_id, created_at, id); form_id, version_id (the version the visitor answered), answers and hidden (jsonb), variables (jsonb: what the form's variables came to, worked out by the server; empty on responses from before migration 0056), email (null until the waitlist), status (accepted, over_quota, spam), counted (added to the monthly usage; only spam may be false), alerted_at (taken by the owners' daily summary; set at insert for spam and over_quota, cleared when a hidden one is shown), join_ref (only while hidden: the friend's code a waitlist signup came with) |
| `upload` | workspace_id, form_id, purpose (answer, picture), question_id (answers only), name, size, content type (from the bytes), submission_id and submission_created_at (null until submitted; together a foreign key to `submission`'s key, no cascade); R2 key `w/<workspace>/f/<form>/<id>`; storage used is the sum of `size` |
| `submission_key` | workspace_id; primary key (form_id, idempotency_key); points at its submission; stops duplicates, survives later partitioning |
| `waitlist_entry` | workspace_id; unique (form_id, email_normalised: trimmed, lower case); form_id and the submission it came from (foreign keys within the workspace, cascade); verified_at; verify_token_hash (SHA-256 of the emailed token, unique; kept after confirming, as the status link) and verify_sent_at (the link's start, cleared on confirming); verify_held_at (an unlocked signup whose email hasn't gone yet; What a limit held back). Referrals (slice 3): ref_code (unique), referred_by (an entry of the same form; cleared if it goes), email_canonical (the inbox, for counting), referral_counted_at (unique per form and email_canonical while set). Positions (slice 4): join_seq (unique per form, from its `waitlist` row, which must exist), position (confirmed entries only) |
| `waitlist` | one per waitlist form (made by its first join; cascades with the form); workspace_id, form_id (primary key), next_seq (the last join_seq given out), referral_boost (who gets in first: 0 whoever joined first, anything else, 5 by default, whoever brought the most friends; the 0 to 100 is from before 2026-12-25), positions_version and positions_queued_version, positions_queued_at |
| `board` | Acorn Feedback (Phase 7): one per project, made when the owner opens it; workspace_id, project_id (unique; cascade), enabled (off: its page is not found), allow_new_ideas, snapshot_queued_at (a rebuild waiting, so bursts make one); changelog_due (slice 6: the changelog's KV copy needs writing); from slice 8: digests_on (the weekly email; paid plans), digest_week (the Monday of the week last queued), digest_cursor (the last person emailed that week), digest_sent; digest_stopped_at (unused since 2026-12-24, to drop); page (Phase 10: the blocks around the board and the type of each picture kept for them; JSON, checked by core `board-page.ts`; null when none) |
| `idea_category` | workspace_id, board_id (cascade), name (unique per board, whatever the case), position; at most 20 a board |
| `voter` | workspace_id, project_id (cascade), email_normalised, email_canonical (unique per project: one voter per inbox), name (optional, shown publicly; the last one given), confirmed_at; from slice 1b: token_hash and sent_at (the emailed link, as the waitlist's), unsubscribed_at (slice 7: set by the unsubscribe link; no more update emails from that project, verification emails still go). A voter the owner added for a customer (slice 3) is an unconfirmed voter like any other: nothing emails them, so no column marks them |
| `idea` | workspace_id, board_id (cascade), category_id (set null, that column only), author_voter_id (set null, that column only), title, details, status (pending, open, planned, in_progress, shipped, declined); from slice 3: merged_into_id (an idea of the same workspace, set null when it goes; only on a declined idea, a check; its page's link redirects there, slice 4), official_reply and replied_at (both or neither, a check); from slice 4: comments_due (its comments' KV copy needs writing); from slice 5: status_changed_at (when the owner last set its status, null before; its created_at stands in); no vote or comment counter (counts come from `vote` and `comment`) |
| `comment` | Slice 4: workspace_id, idea_id and voter_id (both within the workspace, cascade), body (plain text, at most 1,000 characters), confirmed_at (shown once set: at once from a remembered browser, else when the emailed link is opened), hidden_at and report_count (the owner's tools, slice 4b), created_at, updated_at |
| `vote` | workspace_id, idea_id and voter_id (both cascade); primary key (idea_id, voter_id); confirmed_at (counted once set: at once from a remembered browser, else when that request's emailed link is opened), created_at |
| `changelog_post` | Slice 6: workspace_id, board_id (within the workspace, cascade), slug (unique per board; fixed once first published), title, body_md (Markdown, at most 20,000 characters), tags (any of new, improved, fixed), status (draft, published), published_at (the first publish, kept through unpublishing; set whenever published, a check), created_at, updated_at; no plan limit; from slice 7: notify_after (no email before it: 10 minutes after going from draft to published), notice_stopped_at (unused since 2026-12-24, to drop) and unique (workspace_id, id) for the two tables below |
| `changelog_post_idea` | Slice 7: workspace_id, post_id and idea_id (both within the workspace, cascade); primary key (post_id, idea_id); at most 20 a post (core); only the post's board's public ideas are saved |
| `changelog_notice` | Slice 7: workspace_id, post_id and voter_id (both within the workspace, cascade), sent_at; primary key (post_id, voter_id): a voter is emailed once per post |
| `testimonial` | Phase 8 slice 1: workspace_id, project_id (within the workspace, cascade), rating (1 to 5), text (1 to 2,000 characters), author_name (1 to 80), author_role (optional, up to 100), avatar_type (PNG, JPEG or WebP) and avatar_size (both or neither; up to 1 MB; not counted in file storage), status (pending, approved, rejected, or over_quota: a visitor's, hidden past the plan's until there is room; only approved ones are ever public, slice 7; slice 3's queue sets approved and rejected, either way), consent_at (required, a check), submit_key (unique per project: a retried submit is stored once); avatar in R2 at `w/<workspace>/t/<project>/<id>`; every row counts toward the plan's testimonials. Slice 2: source (form, manual, import), consent_by (the user who ticked the owner's permission box; set exactly when the source is not the form, a check; no foreign key, so it outlives the member). Slice 4: tags (text array, at most 10, a check; cleaned and checked by core `testimonial-organise.ts`; never public). Slice 5b: source `response` (a form response the person gave permission in; consent_by null like the form's, consent_at the response's time, submit_key the response's id). Slice 6: source `social` (a post added by hand): rating always null for these, optional for `response` (Phase 10) and required for the rest (a check), platform (x, linkedin, reddit, bluesky, threads, producthunt), post_url (on that platform's own host, up to 500 characters, unique per project), posted_on (a date) and author_handle (optional, up to 60), all set only for a post (checks). Slice 8: video_provider (youtube, loom) and video_id (11 of `A–Z a–z 0–9 _ -` for YouTube, 32 lower-case hex for Loom), both or neither (checks); never the link given. Phase 10: post_version (a read post's fingerprint on its platform, Bluesky's `cid`; set makes it Verified), post_checked_at (its last look; both or neither, a check) post_gone (deleted, changed or hidden since: on no wall) and post_card_height (LinkedIn's own card as its owner set it, 180 to 900, LinkedIn only, a check; null shows ours). "Verified purchase" (Phase 10): author_email (the form's only, lower case; confirmed by code, never public), purchase (paid, refunded, none; null until asked), purchase_id (the payment found) and purchase_checked_at |
| `testimonial_invite` | Phase 10: a customer asked by email for a testimonial: workspace_id, project_id (cascade), email (lower case, a check; unique per project), message (the owner's, 1 to 1,000 characters), created_at, queued_at (when an email to them was last given to the queue: what the daily limits count), sent_at, reminded_at, replied_at, unsubscribed_at (kept, so they are never asked again), failed_at (the address refused it) |
| `payment_connection` | Phase 10: workspace_id, project_id (unique, cascade), provider (stripe, dodo), secret (the owner's read-only key, sealed with `WEBHOOK_ENCRYPTION_KEY`, bound to the row's id), key_end (its last four letters), refused_at (since when the provider refuses it), retry_at |
| `testimonial_wall` | Phase 8 slice 7: workspace_id, project_id (within the workspace, cascade), name (1 to 60), slug (unique per project; lower-case letters, numbers and hyphens, up to 40), layout (masonry, carousel, rows, spotlight, list, single; a new one needs a migration for the check, last 0069), pick (all, filter, hand), tags (any of these, at most 10) and min_rating (1 to 5) for `filter`, picked (testimonial ids, at most 100) for `hand`, theme (plain or one of the form themes; a new theme needs a migration for the check, last 0060), sites (who may frame its embed, at most 20; none means any site), snapshot_queued_at (a rebuild waiting, as the board's), created_at, updated_at; at most 20 a project (core `WALLS_PER_PROJECT`, counted under the project's lock); no plan limit |
| `webhook_endpoint` | workspace_id, url, secret (sealed with `WEBHOOK_ENCRYPTION_KEY`, bound to the endpoint id), active, events (text[], at least one of core `WEBHOOK_EVENTS`; new endpoints all five, those made before Phase 7 slice 10 `form.response.created` only) |
| `webhook_delivery` | workspace_id, endpoint_id (cascade), event, submission_id and submission_created_at for a response, or subject_id and subject_at (the idea, comment or post, and when the event happened) and detail (a status change's from and to) for a feedback event, one pair or the other (check `webhook_delivery_subject`; no foreign keys: a deleted row leaves its log line), status (pending, delivered, failed, gone, skipped), attempts, next_attempt_at (set only while pending), last_status_code, last_error (a short code), delivered_at; unique (endpoint_id, submission_id, event) and (endpoint_id, event, subject_id, subject_at); its id is the `webhook-id` header |
| `outbox` | workspace_id, topic, payload, attempts, processed_at |
| `billing_customer` | user_id (primary key; the account pays, not the workspace), provider, provider_customer_id (unique per provider), checked_at (the billing check's last look for its subscription); made just before the person's first checkout, so the portal can open |
| `subscription` | user_id (primary key), provider, provider_customer_id, provider_subscription_id (unique per provider), plan_key (starter, pro), status (pending, active, past_due, on_hold, paused, cancelled, failed, expired), interval (monthly, yearly), current_period_end, cancel_at_period_end, scheduled_plan_key, scheduled_interval and scheduled_at (a switch waiting for the period's end: all three or none), status_since, payment_failed_at (first failure since last paid), pending_plan_key, pending_interval, pending_payment_id and pending_since (an upgrade waiting for its payment: all four or none), upgrade_failed_plan_key and upgrade_failed_at, checked_at (the billing check's last comparison with the provider), extra_domains (Pro's extra custom domains paid for, 0 to 1000) and scheduled_extra_domains (what a waiting change leaves; set exactly when scheduled_plan_key is); a workspace's plan is decided by core `planOf` from these and the time now (see Billing) |
| `billing_event` | primary key (provider, event_id: the `webhook-id` of a delivery), type, created_at; one row per webhook event handled, no body (it names the customer) |
| `usage_counter` | primary key (workspace_id, metric, period); metric responses or views (older rows: emails); period `YYYY-MM` (UTC) |
| `account_usage` | primary key (user_id, metric, period); the owner's months across all their workspaces (Phase 6b): metric responses (older rows: emails), added beside `usage_counter`; plan limits compare with it; kept when a workspace is deleted |
| `stats_daily` | unique (workspace_id, resource_type, resource_id, day); resource_type `form` (views, starts, completions, questions) or `wall` (views only; Phase 8 exit gate) |
| `abuse_report` | target, reason, reporter, status |

Every index on a tenant table starts with `workspace_id`, except uniqueness rules
shown above and global lookups (host, slug, ref code). Create each table in the phase that needs it.

**Tenant guard** (Phase 2 slice 3). Three checks, so a new table or query cannot skip the
rule unnoticed:

- Type: `WorkspaceId` (`packages/db/src/tenant.ts`) is a branded string. Only
  `workspace.ts` makes one, from the signed-in user's membership; `withWorkspace`
  (`apps/app/lib/server.ts`) hands it to pages and actions. Tenant repository functions
  take it first, so an id from request input does not type-check.
- Test: `packages/db/src/tenant.test.ts` fails if a table not on its global list lacks a
  non-null `workspace_id` referencing `organization` with cascade delete, or has a
  non-unique index not led by it; if a repository module's exported function does not
  take `workspaceId: WorkspaceId` first; or if app or package code outside `workspace.ts`
  casts to `WorkspaceId` (tests may). Tables and modules are tenant unless listed.
- Lint: Biome refuses `drizzle-orm`, `pg` and `@papertwig/db` (the schema) in `apps/`,
  except Better Auth's adapter (`apps/app/lib/auth.ts`) and database tests.

Each tenant table still needs its own A-cannot-reach-B database test.

Roles inside a workspace (Phase 6b slice 3a): `owner` and `member`. Core
`canManageWorkspace` is the one rule for what only the owner may do: billing and the plan,
exports, deleting anything, renaming the workspace, people, custom domains and webhooks.
`apps/app/app/dashboard/owner-only.test.ts` names every Server Action and route handler as
owner-only, billing (checked in `lib/billing`), open to members, or public; a new one fails
until it is named, and an owner-only one fails unless its own body calls
`canManageWorkspace`. Screens hide what a member cannot use as well.

Invites (Phase 6b slice 3b) use Better Auth's `invitation` table plus our `token_hash`
(SHA-256 of the emailed token, unique) and `sent_at` (migration 0030). The owner invites
from Settings › People under the account lock: a pending invite takes a seat, and seats
count distinct addresses across the owner's workspaces (members plus live invites, db
`seatsTaken`). The link `/invite/<token>` travels sealed in a `workspace.invite` outbox
row; the jobs Worker sends it without touching the month's emails. Caps: 20 invite emails
per account a day (Better Auth's `rate_limit` table) and a resend at most hourly; a resend
makes a new token, so the old link stops working. The invite page finds the workspace from
the token (db `invite-accept.ts`, a global module): signed out, it emails a sign-in link to
the invited address only (never one from the form); signed in as that address, Join marks
the invite accepted, adds a `member` and opens the workspace; anyone else is told so. Until
launch, a new person must also be on `SIGNUP_EMAILS` in production.

## Key flows

**Publish.** Dashboard writes an immutable `form_version` (a trigger refuses updates)
and an outbox row. The job copies the version to KV, keyed by version id
(`form-version/<id>`). Each view asks Postgres, in one query from host and slug, which
version is live, then reads that version from KV, falling back to Postgres on a miss.
So a publish, unpublish or delete shows at once, and a KV copy is never stale (KV can
take 60 seconds or more to update elsewhere). Deleting a form, project or workspace adds
a job that deletes its versions' copies. `PAGES_URL` (`https://{project}.papertwig.link`;
preview `https://{project}--preview.papertwig.link`) says where pages live.

**Submit.** The page posts JSON to `/submit?form=<slug>` on its own host with the
version it showed, an idempotency key made once per fill, the Turnstile token and the
honeypot. The pages Worker checks the Origin, rate limits by address, loads that version
if it belongs to the published form on that host, builds the Zod validator from it and
walks the logic path on the server (the same `core` walker the renderer uses; never trust
which questions the client says it showed). A key already stored answers success before
Turnstile (tokens work once, so a retry must not need a new one). Then Turnstile, then
the honeypot (filled: stored as spam, not counted, visitor sees success). One
transaction adds to the usage counter (past the plan's cap the response is stored as
`over_quota`, locked until there is room, and once the account has as many locked as its plan
keeps the response is refused: What a limit held back), inserts the submission
and its key (a key already there rolls it all back and answers success), and attaches the response's uploads (only this form's unattached
files for those questions, within the plan's bytes per response). An accepted response
waits for the daily summary (`alerted_at` null). At 08:00 UTC the jobs Worker
writes one `workspace.response_digest` outbox row per workspace with waiting responses and
enqueues them; each job takes that workspace's waiting responses (marking `alerted_at`,
inside a savepoint) and emails its owner and members with a verified address once. A failed email puts the responses
back for the retry or the next day. A form can also email its owners on every response
and thank the responder (both paid plans, off by default): `response.notify` and
`response.thank_you` outbox rows. The first is not written past the plan's responses for the
account's month (`storeSubmission`, `notifyLimit`).
The thank-you is the owner's: `settings.thankYou` holds the sender's name, who gets replies (a
user id, resolved by db `replyAddress` when it is sent), the subject and the text, as lines of
runs with `{{form}}`, `{{answers}}` and `{{q:id}}` in them. core `thank-you.ts` fills them in from
the response and breaks up web addresses in answers. The public page gets the definition without
any of it (core `withoutEmails`).

**Logic.** A form's logic is part of its versioned schema: rules with conditions,
forward jumps, variables and calculations, scores and endings. Jumps only point
forward and conditions only look back, so every path ends. Expressions are JSON trees
from the builder, evaluated by our own code over a fixed set of operators, never `eval`
or `Function`.

**Upload.** The visitor's browser sends a file to `/uploads?form=<slug>&question=<id>` on
the form's pages host. The pages Worker refuses requests from another origin, rate limits
by address, checks the live form has that file or signature question, then reads the body
up to the size the question and plan allow (25 MB at most, held in memory), decides the
type from the file's first bytes (core `file-sniff.ts`: images, PDF, Word, OpenDocument
text, RTF, plain text; never SVG, HTML or XML; a signature is a PNG), stores it in R2
through the binding (wrapper in `packages/platform`) under `w/<workspace>/f/<form>/<id>`,
and records an `upload` row with no submission, within the workspace's storage limit (a
per-workspace advisory lock makes uploads take turns). If the row cannot be recorded, the
file is removed. Submit attaches it. The jobs Worker deletes answer files never attached
after a day (every ten minutes, in batches); deleting a form, project or workspace adds a
`files.delete` job that removes its forms' prefixes. Files are private: the app Worker,
after checking the signed-in owner, signs a five-minute link (HMAC with `FILE_LINK_KEY`)
and redirects to the pages Worker, which checks it and serves the file with
`Content-Disposition: attachment`, `nosniff` and a sandboxing CSP. The app's session never
reaches the pages domain, and the app never serves files. Picture-choice images are
uploaded by the owner through the app (`/api/forms/<id>/images`, same checks, images up to
2 MB) and served publicly, inline, from their own project's pages host; publish refuses a
picture that is not one of the form's own. Pictures (never visitors' files) carry
`Access-Control-Allow-Origin: <APP_URL>` so the builder can draw a QR code's logo into a
PNG (Phase 5 slice 5). Through the binding no R2 access keys are needed; direct
browser-to-R2 uploads would add them.

**Waitlist join and verify** (Phase 4 slice 2). A waitlist publishes only with a required
email question that is always shown and that no jump can skip. On submit, a response that
is not spam carries the email (trimmed, lower case) and a new 32-byte token; only its hash
is stored. In the submit transaction, after the usage counter, the entry for that email is
locked. A new email inserts the submission, the entry and a sealed
`waitlist.verify_email` outbox row (the link travels sealed, never in the clear); a
repeat stores no submission and counts nothing, keeps its idempotency key pointing at the
first submission, and queues a new link only when the entry is unconfirmed and the last
was sent 10 minutes ago or more. Both answer 201 alike, so the reply never says whether
an email was listed. Two joins at once with one email: the unique index refuses the
second, which reruns as a repeat. Spam gets no entry; a hidden (`over_quota`) signup gets
one when it is shown. The jobs Worker sends the email with the job ID as idempotency key; no
plan limits how many. The link goes to `/verify?token=<token>` on the project's own pages host
(the name `token`, so Cloudflare's invocation logs blank it) and confirms for 7 days. Opening it in
a browser confirms: the page posts its own form to `/verify/confirm` once its script runs
(owner, 2026-12-13); a fetch that does not run the page, as most mail scanners make,
confirms nothing. It shows no button (owner, 2026-12-24) except without JavaScript or after a
failed or refused try. The route
(same Origin, rate limited) confirms an unconfirmed entry of that host's project with that
hash; a failed try comes back marked `failed`, so the page waits for the button. The token stays: from then on the same link
is the person's status page (below). Expired, replaced and unknown links read the same.

**Waitlist referrals** (Phase 4 slice 3). Every entry gets a ref code at join: 10
characters of Crockford base32 in lower case (core `newRefCode`), unique across all
waitlists. The form page reads `?ref=` (any case), and the submit body carries it; the
store looks the code up on the same form only, so a code from another form or workspace,
an unknown one or a bad one is ignored and the reply is the same. A repeat join never
changes who referred someone. Nothing counts at join. When an invitee confirms, in the
same transaction, the referral counts (`referral_counted_at`) unless core
`referralOutcome` refuses it: the invitee's inbox (`email_canonical`: no `+tag`, no Gmail
dots, googlemail as gmail) is the referrer's, or the domain is on mailchecker's
disposable and alias list (`core/disposable-email.ts`, imported only by the pages confirm
route, ~320 KB gzipped). One inbox counts once per waitlist: a partial unique index, inside
a savepoint, so variants confirming at once still confirm. A referrer need not be
confirmed. Deleting a referrer clears `referred_by` only (`ON DELETE SET NULL
(referred_by)`, written by hand in migration 0012); deleting an invitee takes their count
with them, as counts are never stored (slice 4 works them out).

**Waitlist position** (Phase 4 slice 4). A new entry takes `join_seq` from its waitlist's
`next_seq`, in the submit transaction (an upsert of the `waitlist` row, whose lock makes
joins to one waitlist take turns; a rolled-back join gives its number back). Only
confirmed entries have a position: most counted referrals first, then `join_seq`; or
`join_seq` alone when the owner picked "First come" (core `rankEntries`; db
`waitlist-order.ts`, which adds one to `positions_version` when the order changes). Referrals
count for a referrer even before the referrer confirms. A confirm adds one to the waitlist's
`positions_version`, in its transaction; so does deleting confirmed entries (a statement
trigger, so cascades from a response or form count too). A join does not, as an
unconfirmed entry moves no one. The confirm, the member's leave and the owner's remove
then send a positions nudge to the queue, a minute late; for it (and in each check run, see
Jobs schedule) the jobs Worker claims up to 50 waitlists
whose version is ahead of `positions_queued_version` and whose last job was queued a
minute ago or more (`for update skip locked`), writes a `waitlist.positions` outbox row
for each and enqueues it. The job reads the waitlist's entries, ranks them in core and
writes only the positions that changed, in one update joined on the primary key; runs for
one waitlist take turns on an advisory lock. Versions, not times: a change that commits
after its waitlist was queued is always ahead, so it is never missed. Never count rows on
each page view.

**Waitlist status** (Phase 4 slice 5). The confirmation email's link is also the person's
status link, with no expiry once confirmed (core `waitlist-status.ts`; db `findEntryLink`,
looked up by hash on the host's project only). It shows their position (or "working out
your place" until the job has run), their own link (the form's address plus `?ref=`), share
links (X, LinkedIn, Facebook, WhatsApp, email; plain links, no network scripts) and the
phone's own share sheet, and their referrals: counted, still to confirm, and, unless the
order is "First come", that most friends gets in first. The two counts come from one query on the referrer index, for this entry
only; the page shows no total of the list. An unpublished form keeps the position and drops
the link to share. The page is `no-store`, noindex and sends only its origin as referrer.
Entries confirmed before migration 0014 had their token cleared and have no status link.

**Waitlist owner view** (Phase 4 slice 6). A Waitlist tab on waitlist forms (core and db
`waitlist-owner.ts`): counts, and everyone in the order they get in (placed by place, then by
join number), 25 a page (the database reads only that page), or only those with some text in
their email. AI apps page with a join-number cursor instead. Each row has who invited them and the first 20 people they invited. Remove deletes the
response the entry came from (files detached as for any deleted response); the cascade and the
delete trigger do the rest. With `friendsUpTo` (a join number) it also deletes the people who
joined through their link up to that one, in the same transaction, so nobody who joined after
the owner opened the page goes unseen. Export is a GET (`/dashboard/forms/<id>/waitlist/export`), streamed in joining
order like the responses export below. Every query is scoped by
workspace, form and kind `waitlist`. None joins `waitlist_entry` to itself: friends are
counted on the referrer index and matched to referrers in code, so a table with no
statistics yet cannot turn them into nested loops.

**CSV exports** (Phase 5 slice 3). Responses (`/dashboard/forms/<id>/responses/export`,
the Inbox only, oldest first) and the waitlist (above) stream in batches of 500
(`EXPORT_BATCH_SIZE`): `lib/csv-download.ts` sends the byte order mark and the header,
then each batch as the browser reads it, on a database connection of its own
(platform `streamFromDb`) that closes at the end, when the browser goes away or on a
failure. A failure errors the download, so a cut-off file is never taken for a whole one.
Cells go through core `csv.ts` (papaparse, formula escaping). Response columns: time,
id, the live version's questions, questions only older versions asked ("(removed)"),
hidden fields, variables; each cell is the whole answer as the response's page shows it, with
file names, never links. The responses cursor carries the time as Postgres prints it
(microseconds) plus the id. CPU: about 1.7 s per 100,000 responses (24 MB) measured
locally, so large exports need Workers Paid (Free allows 10 ms a request).

**Leaving a waitlist and privacy links** (Phase 4 slice 7). The person's link (confirm page
or status page) has a "Leave the waitlist" (or "Remove this email") link to `?leave=1`,
which only asks; its button posts the token to `POST /verify/leave`, behind the confirm
route's checks (this host's project, same Origin, token in a 1 KB body, the submit rate
limit keyed `leave:`). db `leaveWaitlist` takes a live or confirmed link on the host's
project, locks the entry, detaches the response's files and deletes the response; the
cascade and the delete trigger do the rest, as for the owner's Remove. Any form can carry
an https "Privacy notice link" (`settings.privacyUrl`), in the form's bottom row, in a
new tab with no opener or referrer. Papertwig's own privacy policy is the app's `/privacy`.

**Views and form funnel** (Phase 5 slice 7). Write one Analytics Engine data point per
view, form start, question seen, question passed and completion (core `form-events.ts`;
IDs only). A testimonial wall's page sends a view too (Phase 8 exit gate; `{ wall, kind:
"view" }`): the pages Worker finds the open wall from the host and its KV copy, never from
the body and never in Postgres. Blobs are workspace, form or wall, kind, question and,
fifth, the resource type (`form` or `wall`; empty in older points, read as `form`); the
rollup writes a wall's views as `stats_daily` rows of type `wall`, only for a wall that
exists in that workspace. The page sends the first four to the pages host's `POST /api/events`; the
submit route writes the completion. The jobs Worker's minute task, at minute 7 of each
hour (the check runs' minute), reads yesterday and today through the `analyticsSql` binding and replaces those
days' rows in `stats_daily`. The builder's preview sends nothing, and a browser holding
the pages host's `pt_self` cookie (set from the dashboard's "Open the form" or "Open the
wall" link, signed with `SELF_VISIT_KEY`) is not counted. Form › Analytics shows 7, 30 or 90 days, and
a project's Overview adds up its forms (db and core `overview.ts`). Counts are
approximate. Monthly views for the plan's allowance are the sum of the month's rows, walls
included (no
second count in `usage_counter`; DECISIONS 2026-12-17), and never block a page: past 80%
and 100% the dashboard shows a banner and the owners get one email each month. At three
times the plan's (core `VIEWS_ALERT_TIMES`) `ALERT_EMAIL` gets one email a month about the
account (`usage.views_alert`: a workspace id, the plan and the numbers); its pages stay up.

**Outgoing webhooks** (Phase 5 slice 4). Sign with the Standard Webhooks scheme
(`standardwebhooks`; secrets `whsec_` and 32 random bytes). HTTPS only, no redirects,
reject private, loopback and link-local targets, 10-second timeout, exponential backoff,
dead-letter after the last attempt. Settings › Webhooks (`/dashboard/settings/webhooks`,
owner only): add (within `plans.ts` `webhooks`), turn off or on, new
secret (shown once, replaces the old at once), delete, and each endpoint's last 50
deliveries with "Send again" for a finished one (same `webhook-id`). Each endpoint
takes the events ticked in "Choose events" (`webhook_endpoint.events`, Phase 7 slice 10).
`form.response.created`: an accepted response to a form or waitlist (not spam, not a
waitlist rejoin; one over the cap once it is shown). The submit transaction writes a
`webhook.fanout` outbox row only when an endpoint that takes responses and receives the form is on; its job
adds one pending `webhook_delivery` per active endpoint within the plan (the oldest) that
receives the response's form. An endpoint receives all forms (`all_forms`, the default) or
only those in `webhook_endpoint_form` (Phase 5b): chosen on Settings › Webhooks ("Choose
events", with Form responses ticked) or switched per form in the form's Settings ›
Webhooks, which lists only endpoints that take responses. Acorn Feedback's four events
(slice 10): `feedback.idea.created` (a visitor's idea, waiting for approval, or one the
owner adds), `feedback.idea.status_changed` (every change, with from and
to: approve, decline, merge, roadmap moves, shipped by a post; setting the same status
sends nothing), `feedback.comment.created` (when it shows: at once from a known browser,
or when the email link is opened) and `feedback.post.published` (the first publish only:
the update returns `published_at = now()`, true only when this publish set the date). The
transaction that made the change writes a `webhook.feedback` outbox row (up to 25 events
each) when an active endpoint takes one of them (db `feedback-webhook.ts`); the pages
Worker enqueues it at once, not with the board's delayed rebuild. Its job adds one pending
delivery per event and active endpoint within the plan that takes it, once (unique on
endpoint, event, subject and time). Once the fan-out job has
saved a response's deliveries it queues a `webhooks.send` task; that run (and each check
run, and a wake-up queued for each retry's time) claims up to 8 due deliveries (`for
update skip locked`, held two minutes; a full run queues another),
reads each endpoint and the response or feedback row as it is now (a response deleted
or moved to Spam, an idea deleted, a comment hidden or deleted, a post deleted or back to
a draft: `gone`, "Deleted before sending", never sent; nothing already sent is recalled),
sends them together and records each outcome; it waits 1, 5, 30 min, 2 h,
8 h, so six tries, then `failed`. Before each send the host is resolved over DNS over
HTTPS (`cloudflare-dns.com`) and every A and AAAA address must be public
(core `isPublicAddress`); the URL rule (core `webhookUrl`) is checked on save and again
before each send. The body: form id and name, response id and time, every question of
the version it answered (`value` as stored, `text` as the dashboard shows it), hidden
fields and file names (never links). A feedback body (core `feedback-webhook.ts`) names
the project and carries the idea (title, details, status, category, confirmed votes, its
board link on the pages host or null while not public, author's name and email), the
comment (body, author) or the post (title, link, tags, Markdown body, shipped idea ids);
never a list of voters. Logs carry the delivery id, try, status and code;
never the URL, body or reply. Finished deliveries older than 30 days are deleted at
minute 30 of each hour.

**QR codes** (Phase 5 slice 5). The Share tab of a published form or waitlist shows a QR
code for its link, drawn in the browser as SVG by core `renderQrSvg` (`qr-rules.ts`; the
grid from `qrcode`'s encoder, `lib/core/qrcode.js` only, so no Node renderers are
bundled), and downloads it as SVG or as a 1024 or 2048 px PNG drawn from that SVG. The
code holds only the form's link as the server works it out. Every plan may design it
(owner, 2026-12-23): presets, dot and corner shapes, colours, a caption band and a
logo, saved in `form.qr_style` at once (Server Action, core `checkQrSave`, db
`saveQrStyle`). Every accepted design scans: dark on light at 7:1 or more, a four-module
quiet zone, timing and alignment modules always square, and a logo forces error correction
H and covers at most 22% of the width (the dots under it are left out). The logo is one of
the form's own pictures (checked on save); the browser reads it from the pages host (CORS,
above), redraws it as PNG and embeds it in the SVG, so the download stands alone. Without a
saved design it is the plain black-on-white code. With `logoFill` the logo is the whole code
(`qr-picture.ts`): the browser also reads its colours, 96 by 96, and each module is a dot over the
picture, dark ones at 7:1 or more, with the corners, timing and alignment modules whole. Designs
saved before it have no `logoFill` and read as false.

**Themes** (Phase 5 slice 6). A form's `settings.theme` (in the definition, so it is
versioned and goes live at the next publish) holds optional colours (background, the gradient's
other end, button, button text, question, answer; `#rrggbb`), two fonts from a fixed list, sizes and
shapes, a picture behind the form and a logo (both the form's own pictures, checked at publish like
the others). The logo is a paid feature, the rest is on every plan. A workspace's saved themes are
rows of `form_theme`; picking one copies its look into the draft, so deleting one changes no form.
Core `themeColours` (`form-theme.ts`, no Zod) works out every colour left alone: text is ink, white or black, whichever reads; quiet
text, edges, fills and the error red step towards the text colour until they meet 4.5:1
(edges 3:1); a button colour whose text would fall under 4.5:1 at rest or on hover moves just
enough, and the builder says so. Nothing is refused. ui `themeStyle` writes them as theme.css's
custom properties plus the font in an inline style on the form, its page's `<main>` and the
builder's preview frame; select lists and the date picker take it from context, because they
open in a portal. Fonts are `@fontsource-variable` packages declared in `form-fonts.css`; a
browser downloads only the font the page's text uses. No theme keeps theme.css's look. Under
a picture `leastFade` is how much of the background colour must lie over it for text to reach 4.5:1
on any picture.

**Loading screen.** `form-loading.tsx` (pages) is server-drawn paper over the form, hosted and
embedded, lifted by a small script once the form is ready, or by CSS alone after 5 seconds.
`withPlan` drops the owner's own logo on Free.

**Verify email** (paid; core `email-code.ts`, pages `lib/email-code.ts`). `POST /verify/code?form=`
checks the origin, rate limit, version, form password, plan and Turnstile, then writes an
`email_code` row (the code only as a hash) and a sealed `form.email_code` outbox row in one
transaction. `POST /verify/code/check` takes a guess; five, or 10 minutes, end a code. The submit
route looks up the confirmed row again. Rows are deleted a day later.

**Continue with Google, for visitors** (core `google-email.ts`; Verify email and Collect on paid
plans, feedback's votes and comments on every plan). Google returns only to registered addresses,
never to a customer's domain, so a small window goes from the page's host (`GET /verify/google`,
pages `lib/google-window.ts`) to the app (`/visitor/google`), to Google and back to the app
(`/visitor/google/callback`, app `lib/visitor-google.ts`). The app posts a ticket with
`postMessage`, to that page's origin only, and closes. The page sends it to its own host:
`POST /verify/google`, `/testimonial/google` or `/feedback/google`. The first two write an
`email_code` row that is confirmed already, so the submit routes check it as any other.

- The ticket is sealed with `OUTBOX_KEY` (which both Workers hold) under a name of its own, lives 2
  minutes, and works only on the host that asked and with the random number the page made for that
  press. A replay by the same page only proves the same email again.
- The browser that starts must be the one that comes back: `state` and the PKCE verifier are in a
  sealed cookie on the app's host (`pt_visitor_google`, 10 minutes, that path only). Better Auth, its
  session and its cookies take no part.
- Only Gmail and Google Workspace (`hd`) addresses count. For any other, Google checked the inbox
  once, when the account was made. Those visitors are sent back to the code or link.
- We ask Google for the email only (`openid email`), and its tokens are dropped once it is read.
- It can't answer where the page around an embed isolates its windows
  (`Cross-Origin-Opener-Policy: same-origin`), nor in an app's built-in browser, which Google
  refuses. The code or link always stays beside it.

**Unfinished answers** (paid) stay in the visitor's `localStorage` for a week, for that version of
the form, and are never sent to us before Submit.

**Billing.** `BillingProvider` (core `billing.ts`) offers createCustomer, createCheckout,
createPortal, verifyWebhook, getSubscription, subscriptionOfPayment, previewChange,
changePlan, cancelScheduledChange, resume, paymentOutcome, subscriptionsOf and
webhookEndpoint; the Dodo adapter, webhook handling and the billing check are
`packages/billing` (the app and jobs Workers both use it), the Plan page's flows
`apps/app/lib/billing`.
The account (person) pays, not the workspace (owner, 2026-12-16): `subscription` and
`billing_customer` are keyed by user, a workspace's plan is its owner's, and plan limits
cover all of a person's workspaces together (Phase 6b slice 1; db `account.ts`): a
workspace's account is its owner and every workspace they own. Responses and emails are
added to `account_usage` as well as the workspace's `usage_counter`, and the limit is the
account's; projects, webhooks, custom domains and stored bytes are counted across the
account under a per-account advisory lock; views are summed across it. Locked projects and
sending webhooks rank across the account (oldest first). A member's work counts against
the owner of the workspace it is in. The workspace limit counts the workspaces a person
owns, against their own plan, under a per-user advisory lock (Phase 6b slice 2; db
`workspace.ts` `createWorkspace`). The open workspace is per login:
`session.active_organization_id`, set only to a workspace the person belongs to and read
by `withWorkspace`; a deleted or left one falls back to their oldest membership.
The Plan page's form sends only a plan and an interval; the person, the workspace and its
plan come from the session, the product id from the app's config. Only the workspace's
owner buys from its Plan page. Checkout and portal links are followed only if they are
https on `dodopayments.com`. A person with a subscription that can still charge gets no
second checkout. Deleting a workspace leaves its owner's subscription. Checkout sessions set
`require_terms_acceptance`: Dodo shows a required tick box linking the policy URLs set on the
Dodo brand, and refuses the session if the brand has none.

**Switching** (Phase 6 slice 4): a subscriber switches plan or interval on the Plan page, not
through a second checkout (`lib/billing/manage.ts`; rules in core `changeKind` and
`switchRefusal`). Up a plan, or monthly to yearly on the same plan, applies now: Dodo charges
the prorated difference (`prorated_immediately`) and refuses the change if the payment fails
(`prevent_change`). Down a plan, or yearly to monthly, waits for the period's end
(`next_billing_date` with `full_immediately`, the only mode Dodo accepts there: nothing is
charged now and the change's payment replaces the renewal's); the plan decides before the interval. The dialog shows Dodo's price
preview, or the date, before anything changes. A switch is refused while a payment is due,
on hold, or the plan is set to end. Keep undoes a cancel set for the period's end (`resume`)
or drops a waiting switch (`cancelScheduledChange`). After each change the subscription is
read again from Dodo and saved under the webhook's lock (`syncSubscription`), so the page
shows it at once; the webhook that follows changes nothing new.

**Plans while payments wait** (owner, 2026-12-16): Indian-card and UPI payments after
checkout wait about two days at the bank. Core `planOf` decides a workspace's plan from the
owner's row and the time now: active, its plan, or an upgrade waiting for its payment (up to
4 days); a first checkout still `pending`, its plan for 3 days; after a failed payment, the
plan for 7 days from the first failure whatever the status; otherwise Free, nothing deleted.
A switch up records its payment id with the upgrade (`markPendingUpgrade`, under the
subscription's lock, before reading Dodo again). Every save under that lock settles it (core
`settleUpgrade`): Dodo on the new plan, done; payment failed or cancelled, dropped and noted;
otherwise kept. Payment events (`payment.*`) re-read their subscription like refunds, so the
order events arrive in never matters. A switch down uses `apply_change`, so a failed payment
retries at the lower price. Checkout registers Indian-card mandates at ₹25,000.

**Public pages and policies** (Phase 6 slice 3): the app's `(site)` route group serves `/`,
`/pricing`, `/terms`, `/privacy`, `/refunds`, `/acceptable-use` and `/subprocessors` on
papertwig.com, static server components with one footer (`site-footer.tsx`) linking them all,
support email and the merchant-of-record line. The sign-in card links Terms and Privacy,
and the dashboard's account menu Terms, Privacy and Refunds; the Plan page says who processes payments and what
an upgrade agrees to. `/pricing` and the Plan page share `lib/plan-compare.ts` and
`plan-lines.tsx`, so both read plans.ts. The seller and governing law are one constant
(`(site)/legal.tsx`). The policies are drafts until the Phase 12 review.

**Billing webhooks** (Phase 6 slice 2): `POST /api/billing/dodo` on the app Worker, no
session or origin check. Bodies over 64 KB are refused unread; the Standard Webhooks
signature is checked on the raw body (core `webhook-verify.ts`, 5-minute window) before
anything is parsed or the database opened. Subscription events name their subscription;
refunds and disputes name a payment, whose subscription is looked up; every other event is
answered 200 and dropped. Then one transaction: insert the `webhook-id` (`msg_...`, not
Dodo's dashboard `evt_...` id) into `billing_event` (already there: 200, done), take an
advisory lock on the subscription, read the subscription again from Dodo and save it for
the person whose `billing_customer` it is. Reading it again under the lock, for every event,
means the order events arrive in never matters (owner, 2026-12-16; this replaces comparing
timestamps). A failure rolls the event back and answers 500, so Dodo sends it again. A
product or customer that is not ours is recorded and dropped. An ended subscription never
replaces a different one that can still charge. Entitlements are read from our database,
never live from Dodo. Once a changed plan is committed, here, on the Plan page or in the
billing check, a queue message shows what the old plan's limits hid (What a limit held back).

**Billing check** (Phase 6 slice 5): Dodo retries a failing webhook 8 times over about 38
hours, then stops and tells nobody; a disabled endpoint goes quiet. So in each check run
(hourly by default; Jobs schedule) the jobs Worker's minute task queues one `billing.check`
message (its own run, so its Dodo requests don't share the minute task's budget), and the consumer (`packages/billing`
`reconcile.ts`) reads up to 5 subscriptions again with the webhook's own lock-read-save:
upgrades waiting for their payment first, then those checked longest ago, every one that
can still charge and ended ones for a week. Up to 2 customers whose checkout began 15
minutes to a week ago with no subscription saved are looked up too (a checkout whose
webhook never came). Once an hour it checks our endpoint at Dodo: there, enabled, sending
the events the adapter needs (`packages/billing` `dodo-events.ts`). A save that changed our row (db
`saveSubscription` answers "unchanged" otherwise), an endpoint problem, or a run whose every
read failed emails `ALERT_EMAIL` (`opsAlertEmail`), at most one of each kind a day
(Resend's idempotency key). Ids only in the email and logs.

**Custom domains** (Phase 6 slice 6; core `custom-domain.ts`, db `custom-domain.ts`; explained
from the basics in `CUSTOM-DOMAINS.md`). A
project on Starter (1) or Pro (5, then extras) can use one subdomain the customer owns,
such as `forms.example.com`; apex domains are refused (Enterprise-only at Cloudflare). The
customer adds two records: `TXT _papertwig.<host>` = `papertwig-verify=<token>` (proves the
name is theirs; nothing is made at Cloudflare before it) and `CNAME <host>` →
`customers.papertwig.link` (preview: `customers.papertwigstg.page`, its own zone, so preview
never shares production's custom hostnames; app `CUSTOM_DOMAIN_TARGET`). Only the jobs Worker holds the Cloudflare token: adding, Check
now (at most every 30 s) and Reconnect queue a `domain.check` outbox job, which writes
the next one 5 minutes later while the domain is not live, for an hour; the regular check
runs in each check run for domains not live and daily for live ones, 8 at a time
(db `custom-domain-check.ts`). The check reads the TXT through DNS over HTTPS, creates or
re-validates the custom hostname (HTTP DV certificate, TLS 1.2+), and once Cloudflare says
it is live writes `custom-host/<host>` → project slug to the SNAPSHOTS KV, which the pages
Worker reads (60 s cache) to serve that project; `<project>.papertwig.link` keeps working.
A domain past the plan's allowance, oldest kept, or on a locked project is paused: KV
entry and Cloudflare hostname removed, row kept, Reconnect brings it back. Claims never
proven expire after 3 days. Removal, and deleting a project or workspace, queue
`domain.remove` for Cloudflare's side. Turnstile's widget only runs on `papertwig.link`, so
on a custom domain the form frames `/api/challenge?parent=<host>` from the project's pages
host and gets the token by `postMessage` (origin checked both ways); submit verifies the
token's hostname against the pages host.

**Extra custom domains** (owner, 2026-12-16): $3 a month or $25 a year each, a Dodo add-on
on the same Pro subscription in its interval (`BillingProvider` setExtras and
previewExtras, kind `domains`). At most 15 (core `maxExtraDomains`: Pro's projects minus its included
domains, since a domain needs a project). The Plan page has a counter: the person picks how
many they want, and Save shows what that does before one change sets it (owner,
2026-12-17). More now: monthly free until the renewal (`do_not_bill`), yearly the prorated
rest of the year, counted once paid. Fewer waits for the renewal (`full_immediately`, as for
a switch down), replacing fewer already waiting; today's number again keeps them all. A
switch between intervals carries the extras to the other add-on; a switch to Starter
drops them. The count comes back on the subscription (webhook or sync) as
`extra_domains`; the daily check pauses the newest domains past the new allowance.

**Extra seats** (Phase 6b slice 4; owner, 2026-12-17): $3 a month or $25 a year each, a
second pair of Dodo add-ons, sold on Starter and Pro, at most 20 (`MAX_EXTRA_SEATS`). The
same counter, rules and code as extra domains (kind `seats`), except that more seats are
charged for the rest of the period now on monthly too (`prorated_immediately`), counted
once paid. A switch between Starter and Pro keeps them; each change carries both kinds, so
fewer of one at the renewal keeps fewer of the other already set. Stored as
`subscription.extra_seats` (migration 0031); seats are the plan's invites plus these (core
`seatAllowance`), checked when inviting, resending and joining. Fewer seats remove nobody.

**Changing the payment provider** (Phase 6 exit gate, 2026-12-17). Not planned: Dodo stays.
This is how it would go, so a change is a new adapter and a move of customers, not a rewrite.

- What is Dodo's, all to replace: `packages/billing` `dodo.ts` (the adapter: API calls, the
  checkout and portal link check on `dodopayments.com`, how changes are charged),
  `dodo-events.ts` (the webhook events plans need), the `dodopayments` package, the `DODO_*`
  variables (app and jobs Workers), the two lines that make the adapter (app
  `lib/server.ts` `billing()`, jobs `index.ts`), the route `/api/billing/dodo` and the
  check's endpoint URL, the alert wording in `reconcile.ts`, the processor's name (app
  `lib/billing/processor.ts`), the policy links set on Dodo's brand, and the legal pages
  (merchant of record, refunds, subprocessors).
- What stays: core `billing.ts` (plans from our own rows, grace, waiting upgrades, the
  `BillingProvider` interface), the webhook's verify, once-per-event and re-read flow
  (`packages/billing` `webhook.ts`; core `webhook-verify.ts` is the Standard Webhooks scheme,
  which other providers may not use), the billing check, the Plan page, and the tables.
- A new adapter implements every `BillingProvider` method and maps the provider's states
  to ours: subscription statuses to core's list (for example Stripe's `canceled` to
  `cancelled`, `incomplete` to `pending`), its "change now, pay the difference" and "change
  at renewal" to `changePlan`, and extras to quantities or add-ons. Interval switches,
  proration and Indian-card mandates differ most between providers: test them first.
- The tables hold no Dodo names: `billing_customer` and `subscription` keep `provider`
  (the adapter's `name`) beside the provider's ids, and `billing_event` is keyed by
  provider and event id. A person has one customer row and one subscription row, so a
  person is with one provider at a time.
- Moving customers, one at a time, no migration of card details (we never hold them):
  1. The new adapter ships beside Dodo's, with its own webhook route and variables. The app
     picks the adapter by each row's `provider` for existing subscribers, and the new one
     for new checkouts (the one code change then: `billing()` takes a provider name).
  2. New checkouts go to the new provider. Existing Dodo subscriptions run on, renew,
     switch and cancel at Dodo, with Dodo's webhook and check still running.
  3. To move someone: they cancel at Dodo for the period's end and check out at the new
     provider, or are offered that at their renewal. Their rows are replaced on the new
     checkout's webhook; the plan never drops, since both end and start come from our rows.
  4. Once no row says `dodo` and a last renewal cycle has passed (a refund or dispute can
     still arrive), remove the Dodo adapter, route and variables.
  Rollback: send new checkouts back to Dodo; the moved customers stay where they are.

**Feedback board** (Phase 7; slices 1a to 6 built). Built to keep Neon's compute hours low:
reading the board, an idea, the roadmap, the changelog or its feed reads the project's
snapshot in KV, not Postgres (unlike a form view, which asks Postgres for the live
version). Only when there is no snapshot (never built, or KV not caught up) does the pages
Worker read the board from Postgres, once, and queue a rebuild (`apps/pages/lib/board.ts`);
a project with no board reads Postgres on each visit to `/feedback`, as an unknown form
slug does. Each change sets the board's `snapshot_queued_at` and adds one `board.snapshot`
outbox row if none is waiting (one waiting longer than 10 minutes counts as lost); the
jobs Worker clears the mark, then rebuilds the snapshot (`board/<project slug>` in the
SNAPSHOTS KV, since the host gives the slug without a query: state open, off or locked,
the project's name, the badge, categories, and up to 2,000 newest approved ideas with the
author's name or none, never an email, their confirmed vote counts and, for Trending, each
idea's votes per day for the last 7 days (UTC), the official reply with its date and the
number of comments shown, and each merged idea's target; later slices add statuses and
posts) and writes it before its transaction commits (`packages/db/src/board-build.ts`).
The owner's and members' changes add a job even while one waits and are enqueued at once;
a vote's job is sent with a delay of `VOTE_REBUILD_SECONDS` (pages Worker setting, 300:
Cloudflare's free KV takes 1,000 writes a day; set it to 60 on Workers Paid; at most 480,
below the 10-minute lost mark), so a burst of votes is one rebuild. A new idea waits as `pending` and changes nothing public, so it queues nothing.
Deleting a project or workspace queues `board.delete` for its snapshots. What locks a
project or changes the badge rebuilds every board of the account: a project or workspace
deleted, and a plan saved by a billing webhook or the regular check (those jobs wait for
the outbox sweep, so up to a check run). A plan that changes only with time (a grace week
ending with no event) shows on the board at its next rebuild; the submit route checks the
lock in Postgres every time. Writes go to Postgres from the
pages Worker (`packages/db/src/public-vote.ts`): one row per vote, keyed on
`(idea_id, voter_id)` so a double click or a race keeps one, no shared counter. The page
sends the state wanted (vote or not), never a toggle. A browser this host remembers (the
`pt_voter` cookie: the voter's id signed with `VOTER_KEY`, host-only, HttpOnly, a year;
the route still checks the voter is confirmed and of this project) votes and takes back in
one click. Any other browser gives an email (Turnstile, honeypot): the vote waits, and a
link (the waitlist's token helpers; at most one every 10 minutes, live 7 days, and good as
often as it is opened until then or until a newer one replaces it; owner, 2026-12-24)
is emailed through the outbox (`board.verify_email`). Opening it posts
from the page (`/feedback/verify`, as the waitlist's), confirms the voter and all their
waiting votes, sets the cookie and returns to the board. Each request from a browser not
remembered waits for a new link, even for an address confirmed before (anyone could type
it). **Continue with Google** (above) in place of the email confirms the voter and sets the
cookie at once (`lib/voter-google.ts`); the page then sends the vote or comment again. What waits
under that address stays waiting, because anyone could have typed it. Which ideas this browser voted for is kept in its localStorage, so the page makes no
query. The jobs Worker's hourly check run deletes votes still waiting after 30 days (later
while their voter's latest link works), and voters never
confirmed in that time with no idea and no vote left. Rotating `VOTER_KEY`
only forgets browsers and breaks unsubscribe links already sent (slice 7): votes are rows,
not derived from it; it must change on the pages and jobs Workers together. The board's count comes
from the snapshot, so the page adds the visitor's own press itself. Sorting (top, new, trending) and
tags run in the visitor's browser over the snapshot's ideas, and are kept in the address (`?sort=`,
`?category=`), which the server draws first: Trending drops the days that have passed since it was built, which
is exact because any vote rebuilds it, so no daily job runs. Search and similar ideas run
in the visitor's browser over the ideas on the page (MiniSearch, core `idea-search.ts`),
never a query per key press; the dashboard's approval queue uses the same code for likely
duplicates. The owner's tools (slice 3, `packages/db/src/idea-owner.ts`, owner and members):
one official reply per idea; merging, in one transaction that locks both ideas in id order,
moves the source's votes to the target (`on conflict (idea_id, voter_id)`, keeping a
confirmed one), declines the source with `merged_into_id` and re-points ideas merged into
it, so merges never chain and two at once count each voter once; a visitor's vote locks
its idea for key share, so it waits for a merge and then finds the idea closed. An idea
the owner adds is their own: open at once, no author and no vote, so the board shows the
project's name (a null `author_voter_id` means just that: a visitor's row stays while their
idea does). Nobody can add a vote for someone else. Who voted is listed 10 a page with a
search over names and emails (`listIdeaVoters`), only in the dashboard.

The dashboard's board (Phase 10; db `idea-board.ts`, core `idea-board.ts`) is four columns, one per
public status: `listIdeaColumns` reads at most 200 of each (most votes first, Shipped by
`status_changed_at`) and counts them all; `listIdeaPage` reads the waiting or declined ideas 25 at a
time. Search and tag are in the address and run in Postgres. A move shows at once and is saved by the
same action as the idea's page. A **tag** on screen is an `idea_category` everywhere else (table, the
public address's `?category=`, webhooks, MCP). A likely duplicate is only ever a hint.
Each idea has a page (slice 4a, `/feedback/<idea id>`): the official reply on top, then its
comments oldest first, then a comment box; the board links each title there with its
comment count. A merged idea's id is in the snapshot's `merged` map, so its old link
redirects (308) to the idea it joined; any other id not on the board is not found. The
comments come from a second KV copy per idea (`comments/<project slug>/<idea id>`: the
newest 500 shown, author's name or none, never an email), read only when the board says
the idea has comments; a missing copy is read from Postgres once and queues a rebuild
(`apps/pages/lib/idea-comments.ts`). A change marks its idea `comments_due` and queues the
board's rebuild like a vote's; the `board.snapshot` job clears the marks and writes those
copies, or deletes one whose idea has none shown or left the board, and `board.delete`
deletes them by prefix. A comment is posted like a vote (`packages/db/src/public-comment.ts`):
a remembered browser posts at once; any other gives an email and Turnstile, and the
comment waits for the same emailed link (its email says comment; opening it confirms the
voter, their votes and their comments, and returns to that idea's page). The limit per
address is the idea and vote one. Others see a comment from the next rebuild (about 5
minutes); this browser shows its own at once from localStorage. A merge moves the
source's comments to the target. The hourly check deletes comments still waiting as it
does votes, keeping voters who have one.
The owner's comment tools (slice 4b, `packages/db/src/comment-owner.ts`, owner and members)
list an idea's comments with each address, and hide, show or delete one; each marks the
idea's copy due and queues the board's rebuild at once, so a hidden comment leaves the page
within about a minute. A visitor's Report (`/feedback/comment/report`, no email, the submit
limit keyed apart) adds one to `report_count` on a comment the board shows, and changes
nothing public, so it queues nothing; the dashboard's list shows "N comments reported" on
each idea until those comments are hidden or deleted.
Statuses (slice 5): the owner moves an idea on the board between open, planned, in
progress and shipped (`setIdeaStatus`, rebuilt at once). The Roadmap tab (`/roadmap`)
reads the same snapshot and shows Planned and In progress by votes and Shipped newest
shipped first (core `roadmap()`, from each shipped idea's `shippedAt`), so it needs no
query and no KV write of its own. Shipped ideas leave the Ideas tab but stay in the
snapshot, so similar ideas still find them; they take no votes (`votableIdea` with
`VOTABLE_IDEA_STATUSES`) and keep taking comments.
The changelog (slice 6, `packages/db/src/changelog.ts`, owner and members): posts written
in Markdown in the dashboard (a plain textarea; core `post-text.ts` is what its format buttons
do, and Preview renders on the server), listed 25 a page (db `changelog-dashboard.ts`), saved as drafts and published; a draft is never public. Markdown is rendered to
HTML once, when the copy is built (core `markdown.ts`: unified with GFM, raw HTML dropped,
then an allow-list sanitizer; links get `rel="nofollow noopener noreferrer"`, images only
from https, headings moved down a level), never per view. The copy is a third KV key per
board (`changelog/<project slug>`: the newest 200 published posts, rendered), written only
when the owner publishes, edits a published post, unpublishes or deletes one: those mark
the board `changelog_due` and queue its rebuild at once, and the `board.snapshot` job
clears the mark and writes the copy, so a vote's rebuild never rewrites it. `/changelog`
(20 posts a page, filtered by tag), `/changelog/<slug>` and `/changelog/rss.xml` (the
newest 20, `feed`, links on the host asked) read that copy; a missing one is read from
Postgres once and marks the board due (`apps/pages/lib/changelog.ts`). Older posts stay in
the dashboard only. Nothing is sent to webhooks on publishing yet (slice 10).
Closing the loop (slice 7; db `changelog-ideas.ts` and `changelog-notice.ts`, core
`changelog-notice.ts`): the post editor's "Ideas" links up to 20 of the board's
public ideas, found with a search on the server (`findIdeasToShip`: the first 20 matches, what is
in progress and planned first), as a board can hold thousands. Publishing (and saving a published post) marks linked open, planned and in
progress ideas shipped and, on a paid plan (`shippedEmails`), writes a `changelog.notify`
outbox row with the post and the project's pages origin (built from `PAGES_URL` and the
post's own project). The jobs Worker's handler locks the post's row, does nothing while it
is a draft again (unpublished in the wait) and requeues itself until `notify_after`; then
takes up to 100 voters who are confirmed, not unsubscribed, have no `changelog_notice` row
for the post, and confirmed a vote on (or wrote) a linked idea, sends them in one Resend
batch call (idempotency key from the job
id), records them, and requeues itself while a batch was full. Each
email links the post and a page that asks before unsubscribing (`/feedback/unsubscribe`,
GET changes nothing, so mail scanners can't unsubscribe anyone); its button and mail
clients' one-click (`List-Unsubscribe` and `List-Unsubscribe-Post`, RFC 8058) post to
`/feedback/unsubscribe/confirm`. The link's token is `VOTER_KEY`'s HMAC of
`unsubscribe/<voter id>`, a purpose of its own (the vote cookie signs `voter-cookie/<id>`),
so the jobs Worker has `VOTER_KEY` too. The board's snapshot gives each idea `shippedIn`
(its newest published post) and the changelog copy gives each post its `ideas`, so the
public pages link both ways with no query of their own.
The weekly email (slice 8; core and db `feedback-digest.ts`, jobs `feedback-digest.ts`), on
paid plans (`feedbackDigest`) when the owner or a member switches it on in Feedback ›
Settings. On Mondays the 08:00 UTC trigger that queues the owners' response summaries also
calls `queueBoardDigests`: each switched-on, open board not yet queued for that week gets
its week set (cursor and count reset) and one `board.digest` outbox row, so a second run
writes nothing. The job locks the board's row, does nothing if it was switched off,
closed or queued for a later week, and reads the seven days before that Monday
(00:00 UTC): posts first published then, and the board's ideas moved to Planned, In
progress or Shipped then. With neither, nobody is emailed. Otherwise it takes up to 100
people after `digest_cursor` (in id order) who are confirmed, not unsubscribed, and follow
one of the board's public ideas (wrote it, or confirmed a vote or a comment on it); with
no new post, only those following a moved idea. One Resend batch (idempotency key from
the job id) sends them, the cursor moves
past them and the count goes up, and a full batch queues the next job. Links come from the jobs
Worker's `PAGES_URL` and the board's project; the unsubscribe link is slice 7's, which
stops both kinds of update email.
The launcher (slice 9; core `launcher.ts`, widget `launcher.ts`, pages `embed/feedback`):
`/embed/feedback` renders the latest 3 posts of the changelog copy (a plain-text excerpt
of each) and the top 5 open, planned or in-progress ideas of the board snapshot, so
opening it queries no database; `/embed/feedback/latest` answers the newest post's date.
Both are not found while the board is closed or locked. `/embed/roadmap` and `/embed/changelog`
(Phase 10; pages `embed/board-embed.tsx`) draw the same columns and posts as the board's own tabs,
the newest 10 posts, from the same copies. They are for reading: every link opens the board in a new
tab, since browsers block in a frame the cookies that voting needs. While the board is closed or
locked they are empty, so the loader's frame takes no height.
The blocks around the board (Phase 10; core and db `board-page.ts`, ui `board-page.tsx`): the Page tab
saves them whole into `board.page` and queues the snapshot, which holds what the plan shows
(`shownBoardPage`: no logo or banners on Free, though the row keeps them). Text is plain and a link is
`http`, `https` or `mailto` only; there is no way to add HTML or a script. A picture is posted to
`/api/projects/<id>/feedback/image` (checked and stored as Collect's logo is, up to 12 kept), then used
by its id; saving deletes the ones no longer used. They are public at `/files/board/<id>` on the
project's host.

**Testimonial collection** (Phase 8 slice 1; core `testimonial.ts`, pages `testimonial/`,
lib `testimonial-submit.ts`, db `public-testimonial.ts`). The form is at `/testimonial` on
the project's host once the owner turns it on (one query per view). It posts multipart
form data, the optional avatar with it (1 MB plus 32 KB at most, read with a cap), to
`/testimonial/submit`. In order: host, same origin, rate limit (the submit namespace),
body, fields (consent must be "yes"), the avatar's type from its bytes (core `file-sniff`;
PNG, JPEG or WebP only) and its metadata removed (core `image-metadata.ts`: EXIF, XMP,
IPTC, text chunks and comments; a JPEG keeps only its Orientation), Turnstile, honeypot,
the form on and the project not locked. The avatar goes to R2 under the new
testimonial's id, then the row is saved in one transaction under the account's
`testimonials` lock, within core `can("testimonial.create")`. Past that the form still says
thank you and the row is kept hidden (`over_quota`; What a limit held back), up to 1,000 an
account; a row not saved (closed, more than those, a repeat of the page's key, an error)
removes the avatar. The owner opens an avatar
through `/dashboard/avatars/<id>`, which signs a five-minute link (`FILE_LINK_KEY`) to
`/files/avatar/<id>` on the pages host: inline, `nosniff`, a sandboxing CSP, never cached.
Deleting a project or workspace locks its projects and adds a `files.delete` job with
their ids (`projectIds`), which removes their avatar prefixes.

Its look (Phase 10; core `testimonial-collect.ts`, db `testimonial-collect.ts`, `packages/ui`
`collect-page.tsx`): words, which optional questions it asks and a theme, saved by
`saveCollectPageAction`; the public page and the dashboard's preview draw the same parts. The
logo goes through `/api/projects/<id>/testimonials/logo` (app `lib/collect-logo.ts`: same
origin, paid plan, type by its bytes, metadata removed) to the project's avatar prefix, the
old one deleted, and is public at `/files/logo/<id>` on the project's host. The page shows it
only while the plan has the `logo` feature.

**Invites** (Phase 10, paid; core `testimonial-invite.ts`, db `testimonial-invite.ts`,
`testimonial-invite-send.ts` and `public-invite.ts`, jobs `testimonial-invite.ts`). The dashboard only adds
rows. `invites.check` (hourly, and right after an add) takes what is due under one lock: at most
`INVITE_EMAILS_PER_DAY` in 24 hours for everyone and 20 for a workspace, those who sent the fewest first,
only where the page is on and the plan has invites. It sets `queued_at` and writes a `testimonial.invite`
outbox row each; that job reads the invite again, sends, and sets `sent_at` or `reminded_at`. An invite
whose job failed for good is due again a day later. Links carry the invite's id and `VOTER_KEY`'s signature
of it (core `signed-id.ts`), one purpose for the page and another for unsubscribing. On submit the
signature is checked again: the invite's own address then needs no code, and it is marked replied (also by
the same address confirmed with a code).

**Verified purchase** (Phase 10, paid; core `purchase.ts`, `stripe-purchase.ts` and `dodo-purchase.ts`). The
owner pastes a Stripe restricted key or a Dodo Payments API key on Collect (`collect/payment-actions.ts`, app `lib/connect-payments.ts`). It is tried
with the provider before it is kept, sealed; it only ever comes out in the jobs Worker. A Stripe secret key is
refused unsent; Dodo's `GET /me` lists what a key may do, and one with any write, or bound to IP addresses, is
refused. So is a test key outside localhost. While connected, on a paid plan and open, the page asks for the
email the customer paid with: `POST /testimonial/code` and `/testimonial/code/check` (pages
`lib/testimonial-code.ts`) work as Verify email does, with `/testimonial/google` beside them, and `/testimonial/submit` looks the confirmed row up again.
A `purchases.check` message (jobs `purchase-check.ts`, db `purchase-check.ts`; hourly, after such a
testimonial and after a connect) takes four testimonials, waiting or approved, up to
ten requests each: each email once, then those with a payment daily. A
payment counts when it succeeded, was captured, is over zero, and is neither refunded in full nor disputed;
one found is asked for by its id from then on. Customers are listed by email, then paid Checkout sessions
(guests), because Stripe's search isn't offered in India; in Dodo every payment has a customer. Both match an
email's capitals exactly, so it is asked as typed and with a capital first letter. A change rebuilds the project's walls. No answer
changes nothing and is tried again in an hour. A refused key sets `refused_at`, emails the owners once
(`testimonial.payments_refused`) and is tried daily; after 7 days the marks go. Disconnecting takes the
marks off and keeps the emails.

**The owner's own testimonials** (Phase 8 slice 2; app `lib/testimonial-add.ts`, routes
`/api/projects/<id>/testimonials` and `…/import`, core `testimonial-import.ts`, db
`testimonial.ts` `addTestimonials`). Route handlers, not Server Actions (capped at 1 MB),
inside `withWorkspace`: the workspace and user come from the session, the project from
the address within it. In order: same origin, body (1 MB plus 32 KB for an add, 2 MB
plus 16 KB for an import, read with a cap), fields and the permission tick, then the
photo (as the form's) or the CSV: strict UTF-8, papaparse without header mode (cells
stay text, rows keep their numbers), every row through the same Zod rules, a rating of
exactly `1` to `5`; 1,000 rows at most; all or none. One transaction: the project found
in the workspace and not locked, the account's `testimonials` lock, a repeat check, then
core `can` for the whole set (`used + n - 1`), and one insert as `pending` with `source`,
`consent_at` and `consent_by`. Row `i` gets the key `md5(<key>:<i>)` (unique per
project), the key made once per add or import by the page, so a retry is stored once. A
photo not stored with a row is removed. Only the app Worker imports `testimonial-import.ts`.

**The approval queue** (Phase 8 slice 3; db `testimonial-decide.ts`, the testimonials
page's `decideTestimonialsAction`). Approve and reject are one `update` of the project's
rows among the ids (up to 100), in the session's workspace, whose status differs; the
count says how many changed. Delete (the owner's, `canManageWorkspace`) locks those rows,
adds one `files.delete` job naming the photos (`avatars`: project and testimonial ids) in
the same transaction, deletes them and shows as many hidden ones as now fit; the jobs Worker
removes those exact keys under the outbox row's workspace. A hidden one reads as not found.
An approved one's photo is public from slice 7 (Walls, below).

**Organising testimonials** (Phase 8 slice 4; core `testimonial-organise.ts`, db
`testimonialOverview`, `setTestimonialTags` and `addTestimonialTag`). The queue's tab and
filters are the page's query (`?show=&q=&rating=&tag=`), parsed by core: a value not
understood is dropped, and an address that is not already clean (the GET form's empty
fields, a tag in capitals) redirects to the clean one. `q` is one ILIKE over the words,
name and role (db `like.ts` escapes `%`, `_` and `\`), `rating` is that many stars and
up, `tag` is `tags @> array[tag]`; the tab counts use the same condition (`count(*)
filter`), `total` does not. The tag menu offers the project's 100 most used. Adding a tag
to many is one `update` with `array_append`, skipping rows that have it or have 10.
Search runs in Postgres, so it covers every row, not only the 100 shown.

**A response made into a testimonial** (Phase 8 slice 5b; core
`testimonial-from-response.ts`, db `testimonial-from-response.ts`, the response page's
`makeTestimonialAction`). Core `responseFields` lists, for the version answered, the
answers that can be the words (long or short text), name (short text or a contact's
name), role (short text, optional) and rating (a 5-star rating, 1 to 5, optional), its clear guesses, and
whether a Testimonial permission question was ticked. The action takes question ids,
never text. One transaction: the response, its form, version and project found in the
session's workspace; refused if hidden, spam, or not ticked; the picks checked against
the answers again and by the same Zod rules as any testimonial; the project not locked;
the account's `testimonials` lock; a repeat check by `submit_key` (the response's id);
core `can`; one insert as `pending`, source `response`.

**A social post** (Phase 8 slice 6; core `testimonial-post.ts`, the route
`/api/projects/<id>/testimonials/post` with app `lib/testimonial-add.ts` `handleAddPost`,
db `testimonial-post.ts`). As the add by hand: same origin, the body capped, the fields,
the permission tick and the photo. Core `postLink` only parses the link (`URL`): https, a
host in the platform's exact list, no user, password or port, a path; it keeps
`https://<host><path>` without query, fragment or trailing slash.
One transaction: the project in the workspace and not locked, the account's
`testimonials` lock, then the add's key (a repeat is stored before) or the same link in
the project (refused), core `can`, and one insert as `pending` with no rating and the
owner's `consent_by`. The marks are `@papertwig/ui/platform-mark` (Simple Icons paths,
CC0; colours in tokens.css; none for LinkedIn).

**A Bluesky post is read, not typed** (Phase 10; core `bluesky-post.ts`, app
`lib/testimonial-read-post.ts`). `/api/posts/read` shows it before it is added; the add then sends
only the link and the tick (`filled`), and the server reads the post again and stores that. The
public API needs no key: `resolveHandle`, then `getPosts`, on `public.api.bsky.app`, and the author's
128px photo from `cdn.bsky.app`, checked like an uploaded one. No other host is asked, redirects are
not followed, and each request has 8 seconds. The link kept has the account's permanent id, so it
outlives a new handle. An author's `!no-unauthenticated` label is respected.

**So is an X post** (core `x-post.ts`; `read-post.ts` picks the platform), through X's oEmbed address
`publish.x.com/oembed`, which needs no key: the words, name, handle and day are taken out of its markup as
plain text, and markup of another shape reads as "not answering". `post_version` is the post's id.

**A platform's own card on a wall** (core `post-card.ts`, ui `wall/post-frame.tsx`): a lazy iframe from
`platform.twitter.com` (with `dnt`), `www.threads.com`, `embed.reddit.com` or `www.linkedin.com`, sandboxed,
with no referrer and `credentialless`, so that in Chrome it gets none of the visitor's cookies. Only its
messages about its height are heard, checked for their origin and window; the first one puts the frame in our
card's place. None of the platforms' script runs in our pages. LinkedIn's sends none: `post_card_height` is
the height its owner set for a card 347px wide, and the frame takes our card's place when it has loaded.

**A post's link** (core `testimonial-post.ts` `postLink`) is kept without its query, except Product Hunt's
`?review=` and `?comment=`, which say which post it is.

**The daily look** (jobs `post-check.ts`, db `testimonial-check.ts`): each hour a `posts.check` message
takes Verified posts, waiting or approved, not looked at for a day: up to 100 from Bluesky, 25 to a
request, and up to 20 from X, a request each, five at once. A full run starts another. X's "not found" and
"forbidden" count only while X finds another of the posts, or its oldest. One missing, with another `cid` or newly labelled gets `post_gone`; found as it was,
it loses it. Either way an approved one's walls are rebuilt, and one that went is in a
`testimonial.posts_gone` email to the owners, one for each project, which names no author and quotes
nothing. No answer changes nothing.

**Walls** (Phase 8 slice 7; core `testimonial-wall.ts`, db `testimonial-wall.ts` and
`wall-build.ts`, the drawing in `packages/ui` `wall/`, shared with the dashboard's preview, pages
`app/testimonials/`, `lib/wall.ts` and `lib/wall-source.ts`, the
dashboard's `testimonials/walls/`). A wall is a named set of a project's approved
testimonials in one layout: all of them, those with any of its tags and at least its
rating (a post has no rating and a response may have none, so a rating leaves those out), or up to 100 picked by hand;
newest first, at most 100 cards, one for `single`. It is read as the board is: a copy in
the SNAPSHOTS KV at `wall/<project slug>/<wall slug>` (version 2 since the exit gate: the
wall's, workspace's and project's ids, state open or locked, the project's name, the
wall's name, layout, theme, badge and sites, and each card's id, words, rating, name, role,
handle, its photo's type or none, a post's platform, link, date and whether it is Verified, and a video's provider
and id; never tags,
emails, consent or the source), the pages Worker falling back to Postgres once and
queueing a rebuild when there is none. `wall.snapshot` (one waiting per wall, the same
10-minute lost mark) is added by the owner's changes to the wall (at once) and by an
approved testimonial changing: approved or unapproved, deleted, or its tags changed (every
wall of the project; db `testimonial-decide.ts` adds the jobs in the same transaction).
`wall.delete` removes the old key when a wall's slug changes or it is deleted, and every
key under `wall/<project>/` when a project or workspace goes. What locks a project or
changes the badge rebuilds every wall of the account, as for boards. A project rename
rebuilds its walls and its board at once, in its transaction (db `renameProject`; the
board's copy also names the changelog feed). A copy of another version reads as missing,
so a version 1 copy is rebuilt on its next view.
The dashboard's editor saves the settings (core `WallSettings`) as they change, last one wins, and
the address by itself (`moveWallAction`), so a second open tab never moves a wall back. Its preview
picks the cards in the browser (core `wallShows`) from the 200 newest approved testimonials and any
older ones the saved wall shows (db `wallChoices`); a database test holds it, the list's count and
the public copy to the same answer.

The hosted wall is `/testimonials/<wall>` on the project's host, with one `Product`
JSON-LD script (core `wallReviews`: the project's name, the rated cards as `Review`s and
their `AggregateRating`; none when no card is rated; `<` escaped). `/testimonials` alone
is a reserved form slug and is not found. `/embed/testimonials/<wall>` is the same view
without the script, `noindex`, framed by the wall's sites (`frame-ancestors`, from the
copy, read by the proxy and again by the page). The loader `w.js` turns
`<div data-papertwig-wall="<wall>">` into a lazy iframe sized by its messages. A card's
photo is `/files/testimonial/<wall>/<id>` on the pages host (pages `handleWallPhoto`):
served only while that wall's copy is open and has the card with a photo, read from R2
with the copy's ids, so no Postgres query; `public, max-age=300`. An unapproved or deleted
testimonial leaves the copy at its rebuild, so its photo goes from caches within about six
minutes. A wall's page (hosted or embedded) counts one view (Views and form funnel, above);
the walls list and its page show each wall's last 30 days (db
`wall-stats.ts`). Its Open is a signed self-visit link (`walls/[wallId]/open`),
as for forms. A wall's views go with it, its project or its workspace. Board and changelog
views are not counted (Phase 12's checks).

**A testimonial's video** (Phase 8 slice 8; core `testimonial-video.ts`,
`packages/ui` `wall/wall-video.tsx`). The collection form and the owner's add take an
optional link; core `videoLink` only parses it (https, no user, password or port, a
single video on YouTube's own hosts, `youtu.be` included, or Loom's share and embed pages)
and keeps the provider and id. Every address is built from those: the video's page
(`youtube.com/watch?v=`, `loom.com/share/`) for the owner's queue link and the wall's
"Watch on" link, and the player (`www.youtube-nocookie.com/embed/<id>?autoplay=1`,
`www.loom.com/embed/<id>?autoplay=1`). A wall card shows a panel of ours; nothing is
requested from either provider until the visitor presses play, which puts the player in
its place: an iframe with `sandbox` (scripts, same origin, presentation and popups only,
so it cannot navigate the wall), `allow` autoplay, encrypted media, full screen and
picture-in-picture, and `referrerpolicy` strict-origin-when-cross-origin (YouTube refuses
embeds that send no referrer). The loader's wall frame passes those features down. No
thumbnail: it would be a request to Google on every view.

**What a limit held back** (Phase 9 slice 5; core and db `release.ts`, db `held-email.ts` and
`testimonial-release.ts`, jobs `release.ts`). An upgrade gives back what the plan's limits
held back: responses and visitors' testimonials. A `limits.release` queue message starts it:
one in each check run, and one as soon as a changed plan is saved. The message names nobody;
the job reads from Postgres what fits now, under locks, so two at once or a repeat change
nothing more. The limits are the account's, so it goes by owner, each statement within that
owner's workspaces.

- **Locked responses** (`submission.status` `over_quota`), on a plan with a larger one above
  it (core `locksExtra`): oldest first, up to 100 a transaction, each transaction under the
  lock on the account's month that a submit takes too. Core `nextRelease` decides: a month's
  own responses fill the room its count has under the new limit (on Pro, all of them); they
  were counted when they came. They wait for that upgrade however many months pass. Each one
  shown is `accepted`, goes to the webhooks that take its form and waits for the next daily
  summary; its per-response email and thank-you are not sent late. A waitlist signup joins the
  line at that moment, in the order they came, behind everyone already on it, with the friend's
  code it came with if that friend is still on the list; an address already there is not added
  twice.
- **On Pro nothing is locked** (core `lockedPast` is null): the extra ones are stored as
  `accepted`, and the dashboard warns that the month is over, with a link to write to us.
- **At the most a plan takes past its limit** (`extraResponses`) every form and waitlist of the
  account stops: 5,000 locked on Free and 25,000 on Starter, over all months; 50,000 in the
  month on Pro. Nothing stores that: db `extra-responses.ts` counts the locked ones, no further
  than that number, or on Pro reads the month's count, on each form page view, dashboard page
  and submit (there under the lock on the account's month, so two at once can't both take the
  last place). So forms open again by themselves once an upgrade raises the number or unlocks
  some, or on Pro in a new month. Visitors read "This form stopped accepting responses."; the
  dashboard shows published forms as Closed, and why.
- **Emails to the owners** (topic `usage.responses_notice`, db `responses-notice.ts`), looked
  for at minute 7 of each hour: at 80% and at 100% of the month's responses, once a month
  each, and once when the forms stop. Their outbox ids are fixed by account, plan, level and
  month (for "stopped", the month of the newest locked response, or on Pro this month), so none
  goes twice.
- **An unlocked signup's confirmation email.** Unlocking marks the entry (`verify_held_at`).
  The run at minute 7 of each hour sends the longest-marked first, taking turns between
  accounts, up to `HELD_EMAILS_PER_HOUR` for all customers together (2, about 50 a day:
  Resend's free plan allows 100 a day in all; Phase 12 slice 7 raises it). Each gets a fresh 7-day link,
  and the mark comes off in the same transaction, so nobody gets two. Joining again meanwhile
  takes the mark off and queues a link at once. None goes more than 60 days after the signup
  (`HELD_EMAIL_DAYS`): the person stays on the list, unconfirmed.
- **Testimonials** (`testimonial.status` `over_quota`): the oldest become `pending` as soon
  as the plan has room, under the account's testimonials lock: after an upgrade, or in the
  transaction in which the owner deletes others. The owner's own adds are refused past the
  limit, as before.

The Responses, Waitlist and Testimonials pages say how many wait (`held-notice.tsx`), a banner
on the other dashboard pages how many responses the account has past its limit, and the Plan
page both that and the most it takes. A run shows at most 300
responses, then queues the next. CPU measured locally (2026-12-24): 1.5 ms per 100 responses,
7 ms per 100 waitlist signups and 1.2 ms a held email, so hundreds of locked signups at once
need Workers Paid (Free allows 10 ms a run).

**Jobs schedule** (DECISIONS 2026-12-18). Neon's free plan counts every hour the database
is awake (100 a month a project), and it sleeps after 5 minutes without a query. So the
jobs Worker's minute task touches the database only in check runs: every
`CHECK_EVERY_MINUTES` (the jobs Worker's `cloudflare.config.ts`, 60; any whole number of
minutes that divides an hour), always including minute 7, the analytics rollup's
(`apps/jobs/src/schedule.ts`). A check run sweeps outbox rows never enqueued (older than
2 minutes), queues changed waitlists' positions, deletes unattached uploads, queues the
billing and domain checks and a look at what the plans' limits held back (above), and sends
webhook deliveries left waiting; once an hour it also checks the billing endpoint, prunes old
deliveries, queues the owners' emails about their responses and sends a few of the
unlocked signups' confirmation emails. Work people wait for
doesn't wait for a check run: outbox jobs are enqueued when written, webhook sends and positions start
from queue messages (above), and a new custom domain is followed for an hour. With no
traffic the database wakes about once an hour (about 15 to 20 compute hours a month);
lowering the setting buys faster safety nets with more database time.

## Environments

Local (Docker Postgres), preview and production. Production: the app on `papertwig.com`
(a custom domain in the app's config) and forms on `<project>.papertwig.link` and
customers' own subdomains (route `*/*` on the `papertwig.link` zone, so Cloudflare for SaaS
hostnames reach the pages Worker too; preview's `*--preview.papertwig.link/*` is more
specific). Preview's customers' domains come through its own zone, `papertwigstg.page`,
with its own `*/*` route. The local runtime turns routes into local ones and `*/*` matches
localhost, skipping the static files, so the e2e build sets `PAPERTWIG_E2E_BUILD` and has
no routes. Until
launch (Phase 12) only the addresses in the app's `SIGNUP_EMAILS` secret may create a production
account. Email comes from `hello@mail.papertwig.com` (Resend, EU region) on preview and
production; `vite dev` keeps Resend's test sender. Preview and production are separate
Workers (`-preview` suffix, chosen by build mode in `cloudflare.config.ts`), separate Neon
projects in Frankfurt and separate GitHub environments. Preview deploys after CI passes on
`main`; production deploys by hand with the owner's approval. Details: `COMMANDS.md`.

## Observability

Workers Logs is on for every Worker. Each request gets an ID (`cf-ray` on Cloudflare,
else a UUID), returned as `x-request-id`. Server code logs with `log` from
`packages/platform` (one JSON line, no personal data); unhandled request errors go
through `instrumentation.ts` (`onRequestError`) as one `request.error` line with the
digest shown on the error page. `GET /api/health` answers `{"status":"ok"}` on app and
pages. Rules and reasons: `DECISIONS.md` (slice 6).

## Cloudflare notes

- Workers that query Postgres run next to it with targeted placement
  (`placement: { region: "aws:eu-central-1" }`): about 5 ms per query instead of 24-144 ms.

- Hyperdrive **caches read queries by default** (60 seconds). Turn caching off
  (`cf hyperdrive edit <id> --caching-disabled true`; create has no option for it)
  and confirm with `cf hyperdrive get`. Public reads are cached in KV instead.
- Point Hyperdrive at the database's direct host, not a provider pooler.
- Create one `pg` client per request, as Cloudflare's Hyperdrive guide shows.
- Hyperdrive pools in transaction mode. Do not rely on session settings.
- Custom domains use Cloudflare for SaaS. Apex domains need an Enterprise add-on.
- Embed loader: stable `/w.js` (cached five minutes) that loads `/w/<hash>.js` (cached a
  year), so rollback is a pointer change: rolling back the pages Worker.
  Embeds do not work on pages that send `Cross-Origin-Embedder-Policy` (the browser blocks
  the script or the frame); few real sites do.
- Every database query is one round trip from the Worker's location to the database.
  In Phase 0, requests from India ran in Marseille and each Neon (Singapore) query took
  ~150 ms. Keep public routes to one or two round trips (one transaction).
- A KV miss is cached at the edge for about 60 s, so a page read just before publish can
  404 for a minute.
- Analytics Engine must be switched on once per account in the dashboard before its SQL
  API answers. Secret changes take up to about 2 minutes to reach the edge.
- Pages hosts are one label deep: the free certificate covers `*.papertwig.link` only.
- `vite dev` refuses to serve a Worker's `cloudflare.config.ts` and every file it imports
  (the Cloudflare plugin adds them to `server.fs.deny`). A config must not import a module
  its Worker loads, or the dev server fails with "Failed to load url ... Does the file
  exist?". The configs import only `@papertwig/platform/resources` and `worker-name`.

## Security checklist

- Host-only, `HttpOnly`, `Secure` session cookies on the app domain.
- App and pages forbid framing. Only `/embed/<form>` on pages allows it: the form's
  allowed sites, or any site when the owner lists none (`frame-ancestors`, set by the
  pages proxy). Any site may frame the board's read-only embeds: the launcher drawer
  `/embed/feedback`, `/embed/roadmap` and `/embed/changelog` (all reserved form slugs). A wall's `/embed/testimonials/<wall>` is framed
  by its listed sites, or any site when none (`'none'` while locked). `/api/challenge` (Turnstile for a custom domain) may be framed only by the
  project's own listed custom domain, plus the embed's sites when embedded.
- Sanitise rendered markdown; no raw HTML. No SVG uploads.
- Uploads: type checked on the bytes, size and storage limits, served only from the
  pages domain as attachments, never from the app domain. Testimonial avatars (Phase 8):
  images only, metadata removed, served inline only from the pages domain; an approved
  one's photo is public there (slice 7), others only by a five-minute link.
- Testimonial videos (Phase 8 slice 8): only a YouTube or Loom id is stored, every address
  built from it; the player is framed only after a click, sandboxed.
- `postMessage` checks origin and message shape on both sides.
- Escape CSV cells starting with `= + - @`, tab or carriage return.
- Hash IP identifiers with a rotating secret; do not store raw IPs. Voter
  identifiers use a stable secret, or one-vote-per-voter breaks on rotation.
- Rate limit auth, submit, vote, verify and upload routes.
- Secrets only in Cloudflare secrets or untracked local env files.
- Server Actions read the session, workspace and role inside the action, never
  from values captured by an enclosing component (see vinext GHSA-8969-277p-8rrm).

## Performance budgets (measure from Phase 0)

- Loader script under 5 KB gzipped.
- Public form: LCP under 2.5 s on a mid-range phone. No hard JavaScript limit (owner,
  2026-12-03): record the gzipped size on each release; the owner judges whether a form
  feels slow. Load heavy question types (file upload, date picker, signature) only on
  forms that use them. Client components never import modules that build Zod schemas.
- Submit response under 800 ms at the 95th percentile.

If Next.js cannot meet the LCP or submit budget, record it and decide whether
public pages need a lighter renderer.

## Scale later, not now

Partition `submission` near 50 million rows; add a read replica for dashboards and
exports around 10,000 paying users; queue submission inserts only under sustained
bursts; archive old rows to R2. These are estimates: load test first.

## Environment variables

`DATABASE_URL`, `BETTER_AUTH_URL`, `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID`,
`GOOGLE_CLIENT_SECRET`, `RESEND_API_KEY`, `DODO_PAYMENTS_API_KEY` and
`DODO_PAYMENTS_ENVIRONMENT` (app, secret binding; `test_mode` or `live_mode`, fixed to
`test_mode` on preview), `DODO_PRODUCT_STARTER_MONTHLY`, `DODO_PRODUCT_STARTER_YEARLY`,
`DODO_PRODUCT_PRO_MONTHLY`, `DODO_PRODUCT_PRO_YEARLY` (app, not secret, set like
`PAGES_URL`; all six or none), `DODO_ADDON_DOMAIN_MONTHLY` and `DODO_ADDON_DOMAIN_YEARLY`
(app and jobs, not secret; Pro's extra custom domain add-ons, both or neither),
`DODO_ADDON_SEAT_MONTHLY` and `DODO_ADDON_SEAT_YEARLY` (app and jobs, not secret; the
extra seat add-ons on Starter and Pro, both or neither),
`DODO_PAYMENTS_WEBHOOK_KEY` (app, secret; apart from the
six, without it webhooks get 503; a deploy fails while any of them is unset),
`CUSTOM_HOSTNAMES_TOKEN` (jobs, secret; Cloudflare for SaaS) and `CUSTOM_HOSTNAMES_ZONE_ID`
(jobs, not secret; `papertwig.link` in production, `papertwigstg.page` on preview),
`CUSTOM_DOMAIN_TARGET` (app, text in its config, not in `secrets/.env`; where customers'
CNAMEs point), `PAPERTWIG_E2E_BUILD` (set only by the e2e build command; drops the pages
routes),
`IP_HASH_SECRET`, `WEBHOOK_ENCRYPTION_KEY` (app and jobs, secret; seals and unseals
webhook signing secrets and payment keys), `OUTBOX_KEY`, `SIGNUP_EMAILS` (app,
production only; blank locally), `PAGES_URL` (app, pages and jobs,
not secret), `APP_URL` (jobs and pages, not secret; the app's origin for email links and
the form badge's link), `FILE_LINK_KEY` (app and pages, secret), `SELF_VISIT_KEY` (app and
pages, secret; the owner's "open the live page" links and own-visit cookie), `VOTER_KEY`
(pages and jobs, secret, the same value; the feedback board's voter cookie and the
unsubscribe links, and testimonial invites' links), `VOTE_REBUILD_SECONDS` (pages, not
secret; in its config), `CHECK_EVERY_MINUTES`, `HELD_EMAILS_PER_HOUR` and `INVITE_EMAILS_PER_DAY` (jobs, not secret;
in its config), `TURNSTILE_SITE_KEY` (pages, not
secret) and `TURNSTILE_SECRET_KEY` (pages, secret), `CLOUDFLARE_ACCOUNT_ID`,
`CLOUDFLARE_API_TOKEN`. Local values live in one git-ignored file, `secrets/.env`,
read by every app's Vite `envDir` and the database scripts; `secrets/.env.example` is
committed with names only. Each Worker gets only the secrets its config declares.
Deployed Workers get their secrets with `cf` and never read a file; the owner keeps a
copy of preview and production values in `secrets/.env`, which nothing reads. No
`.dev.vars` files.
