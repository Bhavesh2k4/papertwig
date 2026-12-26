# Phase 12: launch

**Goal:** a calm site that sells all three tools, and a service you can run. The last
phase (owner, 2026-12-16).

**Starts after** Phase 11, templates (owner, 2026-12-23).

## Slices

1. **Home, pricing and tool pages** from `DESIGN.md`: `/forms`, `/waitlist` (an entry page
   for the waitlist template), `/feedback` and `/testimonials`, with our own changelog and
   wall. Real screenshots, the prices from Phase 9, no invented proof.
2. **Legal pages, final.** The Phase 6 drafts, reviewed by the owner's adviser.
3. **Abuse.** Report link, takedown tool, suspension, signup and publish limits.
4. **Operations.** Backups and a tested restore, alerts for errors and dead-letter
   queue, status contact, runbook for a bad deploy.
5. **Quality.** Accessibility pass, SEO metadata, load test of submit and view
   paths against preview, security review.
6. **Turn on Cloudflare's email** (owner; nothing to build). Cloudflare, not Amazon SES (owner,
   2026-12-23; DECISIONS). Email stays on Resend until slice 7 below.
   - [ ] **Workers Paid**, $5 a month (the list below). Without it Cloudflare sends only to
         addresses verified in our own account. Buy it two or three weeks before launch: the
         daily limit starts low, Cloudflare doesn't say how low, and it grows with use.
   - [ ] **Domain.** Compute › Email Service › Email Sending › Onboard Domain, and choose
         `mail.papertwig.com`. Cloudflare adds the DNS records itself. Resend's stay: no names
         clash (checked 2026-12-24).
   - [ ] **Resend still passes.** One of those records tells inboxes to reject email that fails
         its checks (DMARC). Send yourself a sign-in link afterwards: it arrives, and Gmail's
         "Show original" says DMARC PASS.
   - [ ] **Daily limit.** Manage account › Settings › Limits. Our busiest day at 100 users is
         about 1,000 emails. Below that, choose Request increase.
   - If Cloudflare won't allow about 1,000 a day by launch: Resend at $20 a month.
7. **Send through Cloudflare**. Must be done before launch: Resend's free plan sends 100 a day
   for all customers together, and no plan limits emails now. All sending already goes through
   `packages/email/src/send.ts`. It can be built and tried before slice 6: on the free plan
   Cloudflare sends to addresses verified in our account.
   - [ ] The jobs Worker sends through a `send_email` binding, so there is no API key to keep.
         One variable switches back to Resend, which stays until Cloudflare has run a month.
   - [ ] **One customer's bad email stays that customer's problem.** Cloudflare has no separate
         senders per customer (SES has: tenants). It counts bounces and spam complaints over our
         whole account, wants under 2% and 0.1%, and can pause all our email. So we act first:
         both come back to us through a queue, are kept with the customer's account, and too many
         pause that account's email alone. Sign-in links and everyone else keep going, and the
         owner hears about it.
   - [ ] No email twice: Cloudflare has no protection against repeats (Resend has), so we keep
         our own.
   - [ ] Nothing is lost at the daily limit, or in an outage longer than today's three minutes
         of retries: emails wait and go out later, sign-in links first.
   - [ ] An address on Cloudflare's do-not-send list (it bounced or complained) isn't tried
         again and again.
   - [ ] The changelog's emails go one by one (Resend takes 100 in one call, Cloudflare one).
   - [ ] `HELD_EMAILS_PER_HOUR` (2, for Resend's free plan) goes up to fit Cloudflare's daily
         limit.
   - [ ] `INVITE_EMAILS_PER_DAY` (30) goes up too, and testimonial invites are allowed there: the
         customer didn't ask for them, and Cloudflare's terms rule out marketing (below). If not,
         they stay on Resend.
   - [ ] SPF, DKIM and DMARC pass in Gmail, the sign-in email shows its pictures, and voters'
         emails keep one-click unsubscribe.
   - [ ] The subprocessors page drops Resend when it goes; Cloudflare is already on it.
   - To decide in its plan: the weekly email to voters. Cloudflare's terms allow only email
     about something the person did, no marketing. Sign-in links, confirmations, summaries and
     "your idea shipped" should fit; a weekly round-up may not. Proposed: ask Cloudflare; if not
     allowed, send that one through Resend's free plan or drop it.

## Checks (from the old Phase 9, owner 2026-12-23)

Each is checked by hand on preview (or production where said), with what was seen
written in PROGRESS. A failure becomes a fix in this phase. They are done on the finished
UI (after Phase 10's revamp), except production's Worker secrets, which the next production
deploy needs.

**Paid services and production settings** (owner, 2026-12-23: Workers Paid and Neon's paid
plan at launch)

- [ ] **Cloudflare Workers Paid**, $5 a month (dashboard › Workers & Pages › Plans). Two or
      three weeks before launch: Cloudflare's email to customers needs it, and its daily limit
      takes time to grow (slice 6). Then set `VOTE_REBUILD_SECONDS` to 60 (free KV
      allows 1,000 writes a day) and try a large export.
- [ ] **Neon's Launch plan**, no monthly fee, pay for use (console › the organization ›
      Billing › Change plan). On the same page: Spending limit › Set spending limit, with
      **Only send email alerts**; "Suspend projects" would take every form offline. Cap the
      compute's largest size, then restart it, or the new limits don't apply. Then
      `CHECK_EVERY_MINUTES` may go down to 10 (COMMANDS.md "Jobs schedule").
- [x] **Extra domains and extra people on sale in production:** four live add-ons in Dodo
      (owner), their ids on the app and jobs Workers (2026-12-24). On sale from the next
      production deploy; nobody can pay before Dodo has verified the business.
- [ ] **Customers' own domains in production:** the `papertwig.link` zone and the jobs Worker's
      two `CUSTOM_HOSTNAMES_` values are set (2026-12-24). Left: connect one real domain and
      open a form on it.
- [ ] **AI apps in production:** give the MCP Worker the domain `mcp.papertwig.com` in its
      `cloudflare.config.ts` and set `MCP_SWITCH` to `on` (it starts switched off).

**Emails (real ones, through Cloudflare after slice 7, else Resend)**

- [ ] Sign-in link: arrives, looks right in Gmail, Apple Mail and Outlook (images
      attached), opens and signs in; an expired link (over 10 minutes) says so.
- [ ] Waitlist confirmation: arrives; a mail scanner opening it confirms nothing; the link
      confirms in a browser; it then shows the place, own link and referrals.
- [ ] Daily summary at 08:00 UTC: arrives for a workspace with new responses, with the
      right counts and links; nothing for a workspace with none.
- [ ] `support@papertwig.com` forwards to the owner's inbox.

**Real services**

- [ ] Webhooks: a real delivery to a real receiver; signature verified with the secret;
      a failing receiver gets the retries (1 min, 5 min, 30 min, 2 h, 8 h); Send again.
- [ ] Turnstile with real keys (not test keys) on a live form.
- [ ] Analytics Engine: a live form's views, starts and completions show in Analytics
      after the hourly roll-up; the owner's own visits do not count. The same for a
      testimonial wall's views, hosted and embedded, on its page and the walls list
      (Phase 8 exit gate).
- [x] Production's app, pages and jobs Workers have every secret the next deploy needs (set
      with cf on 2026-12-23, owner asked; PROGRESS lists the blank ones).
- [ ] Waitlist positions filled in by the jobs Worker on preview.
- [ ] Large CSV and JSON exports on Workers (Free plan limits; may need Workers Paid).
- [ ] Rate limits on preview: sign-in links (5 a minute), submits.
- [ ] Security headers, cookies and framing on preview and production.

**Devices and assistive tech**

- [ ] A real phone (iOS Safari, Android Chrome): sign-in, dashboard, builder, live form,
      file upload, signature, waitlist join and status page.
- [ ] Safari and Firefox on desktop (all e2e tests run in Chromium only).
- [ ] Scan a QR code (plain and designed) with a phone camera.
- [ ] Screen reader (VoiceOver): sign-in, dashboard shell, New form (its link line), the
      builder, a live form, the webhook delivery log.
- [ ] JavaScript off: a live form and the waitlist confirm page.

**Criteria left unticked in earlier phases** (verify, then tick there)

- [ ] Phase 4: a short privacy notice and a way to request deletion are live (e2e covers
      both; tick after a look on production).
- [ ] Phase 4 exit gate: five real people joined a waitlist and referred successfully.
- [ ] Phase 5 slice 4: private and local webhook addresses are blocked, including via
      redirects (the code blocks them and never follows redirects; check on preview).
- [ ] Phase 5 slice 6: text contrast at least 4.5:1 for every theme and colour choice.
- [ ] Phase 7: board pages, the changelog and the feedback launcher's drawer count no
      views yet, though PRODUCT "Views" counts them (slice 9, DECISIONS 2026-12-22). Count
      them, or change PRODUCT. Walls are counted since Phase 8's exit gate: a board would
      add a resource type beside `form` and `wall` (the data point's fifth blob).

**Plans and limits** (needs billing from Phase 6)

- [ ] Free, Starter and Pro each enforce their own limits, across all of an account's
      workspaces (Phase 6b).
- [ ] The logo in a QR PNG on a deployed pages host.

### Docs

- [ ] `docs/HOW-IT-WORKS.md` matches what the app does for all three tools.
- [ ] The customer docs site (`docs.papertwig.com`) covers Feedback, Testimonials,
      billing, workspaces and invites.

## Launch gate

- [ ] Restore tested. Rollback tested. No open high findings.
- [ ] Every check above is done, or moved on with the owner's agreement.
- [ ] Support email works. Processor approved (submit Dodo's verification just before
      launch), then one real purchase and refund by the owner (moved from Phase 6).
- [ ] Signups open to everyone (until now only `SIGNUP_EMAILS` may sign up in production).

## After launch

- Talk to users, fix friction, improve onboarding.
- Start new tools only after **monthly churn stays under 6% for three months**. Then:
  announcement bar, feedback widget, short links and bio page (only after link scanning
  works).
- Later if asked: social preview images, help center, widget analytics, status page.
- Defer booking. Skip newsletter. Drop e-signatures.
