# Phase 9: UI, checks and docs

**Goal:** finish the UI pass across all three tools, close every check left open by earlier
phases, and bring the docs up to date.

**Starts after** Phase 8 (owner, 2026-12-16; this was Phase 7b, after launch, until the
owner moved launch last). Templates, once part of this phase, are Phase 10.

**Owner provides:** the UI items as they come up.

## UI

- [ ] Items the owner names (as in Phase 5b, one at a time).
- [ ] **Waitlist as the project's site** (owner, 2026-12-15): one waitlist per project at
      `project.papertwig.link/`, either from our templates or on the customer's own site
      with our embed, with `project.papertwig.link/` pointing there. The server refuses a
      second waitlist in a project (today only the UI does). Waitlists leave the Forms
      list.
- [ ] Pictures on any page of the form (owner, 2026-12-14).
- [ ] Waitlist confirmation email in the same look as the sign-in email (owner, later).
- [ ] Remove `PageHeader` (packages/ui) if still unused (only `/dev/ui` uses it now).
- [ ] A project's bare address (`project.papertwig.link/` or its custom domain) shows the
      generic "Papertwig pages" placeholder; it should show the project's own page (seen on
      preview, 2026-12-17; may be settled by the waitlist-as-site item above).

## Checks

Each is checked by hand on preview (or production where said), with what was seen
written in PROGRESS. A failure becomes a fix in this phase.

**Emails (real ones, through Resend)**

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
- [ ] Production's jobs Worker has `VOTER_KEY`, `PAGES_URL`, `ALERT_EMAIL`, the two
      `CUSTOM_HOSTNAMES_` values and the `DODO_` values (set with cf, owner approving)
      before its next deploy, or `cf deploy` fails as preview's did from #93 to #100
      (Phase 8 exit gate; PROGRESS).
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
- [ ] The logo in a QR PNG on a deployed pages host (paid workspaces only).

## Docs

- [ ] `docs/HOW-IT-WORKS.md` matches what the app does for all three tools.
- [ ] The customer docs site (`docs.papertwig.com`) covers Feedback, Testimonials,
      billing, workspaces and invites.

## Exit gate

- [ ] The owner says the UI pass is done.
- [ ] The docs above are current.
- [ ] Every check above is done, or moved on with the owner's agreement.
