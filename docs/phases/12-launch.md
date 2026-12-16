# Phase 12: launch

**Goal:** a calm site that sells all three tools, and a service you can run. The last
phase (owner, 2026-12-16).

## Slices

1. **Home, pricing and tool pages** from `DESIGN.md`: `/forms`, `/waitlist` (an entry page
   for the waitlist template), `/feedback` and `/testimonials`, with our own changelog and
   wall. Real screenshots, the prices from Phase 11, no invented proof.
2. **Legal pages, final.** The Phase 6 drafts, reviewed by the owner's adviser.
3. **Abuse.** Report link, takedown tool, suspension, signup and publish limits.
4. **Operations.** Backups and a tested restore, alerts for errors and dead-letter
   queue, status contact, runbook for a bad deploy.
5. **Quality.** Accessibility pass, SEO metadata, load test of submit and view
   paths against preview, security review.

## Launch gate

- [ ] Restore tested. Rollback tested. No open high findings.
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
