# Phase 7b: UI, templates and checks

**Goal:** finish the UI pass, add templates, and close every check left open by earlier
phases.

**Starts after** Phase 7 (launch). The owner made this phase on 2026-12-16: the UI is not
finished, but more changes may come, so the rest of the UI pass and the templates wait
until here. Phase 5b closed with its open items moved here (DECISIONS 2026-12-16).

**Owner provides:** the UI items as they come up; waitlist site templates (Waitlister as
the reference) and the list of form templates.

How the app behaves today (screens, emails, timings): `docs/HOW-IT-WORKS.md`.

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

## Templates

- [ ] **Waitlist site templates** from the owner's references (above).
- [ ] **Form templates** (was Phase 5 slice 8): a small gallery of ready-made forms in
      the New form dialog, in the new styling. The dialog lost its templates in Phase 5b
      (DECISIONS 2026-12-15, item 7); they come back here.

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
      after the hourly roll-up; the owner's own visits do not count.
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

**Plans and limits** (needs billing from Phase 6)

- [ ] Free, Starter and Pro each enforce their own limits (every workspace is on Starter
      until billing, so e2e now checks Starter's).
- [ ] The logo in a QR PNG on a deployed pages host (paid workspaces only).

## Exit gate

- [ ] The owner says the UI pass is done.
- [ ] Both template galleries are live.
- [ ] Every check above is done, or moved on with the owner's agreement.
