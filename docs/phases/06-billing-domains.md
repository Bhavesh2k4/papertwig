# Phase 6: billing and custom domains

**Goal:** take money safely and deliver what was bought.

**Starts after** Phase 5b (UI improvements, `05b-ui-improvements.md`; owner, 2026-12-13).

**Owner provides:** an approved processor account and live products. Live keys are
entered by the owner only. A processor may ask for policy links or demo access
before approving, so the legal pages are drafted in this phase (slice 3), not at launch.

## Slices

1. **Interface and Dodo adapter.** Checkout (annual selected) and customer portal.
2. **Webhooks.** Verified, once-only, order-safe.
   - [x] Tests for new, renewal, upgrade, downgrade, past due, cancel, refund,
         dispute, replay and out-of-order delivery. Take event names from Dodo's
         current event catalog. (`apps/app/lib/billing/webhook.db.test.ts`, 2026-12-16;
         real Dodo deliveries checked on preview after the merge.)
3. **Legal drafts** (owner, 2026-12-16), for the processor's approval: terms, privacy,
   refunds, acceptable use and subprocessors, served on `papertwig.com`. Drafts only, marked
   as drafts: the owner gets them reviewed before launch (Phase 12).
   - [ ] Every page linked from the app's footer and from checkout's policy links. (Footer,
         sign-in, sidebar and Plan page done, 2026-12-16; checkout's links wait for the owner
         to set them on the Dodo brand.)
4. **Enforcement.** Limits, upgrade prompts, badge removal, grace on failed payment.
   Split (owner, 2026-12-16): **4a** a subscriber switches plan or interval (up now,
   prorated; down at the period's end), keeps a plan set to end or drops a waiting switch,
   and sees what is set to happen; on hold is Free at once. **4b** the badge toggle, instant
   response emails, the views meter and notice, the downgrade test.
   - [ ] 4a: switch, keep, notices. (Built with unit, database and e2e tests, 2026-12-16;
         ticked once real switches work in Dodo's test mode on preview.)
   - [ ] Plans while payments wait (owner, 2026-12-16): an upgrade's plan given while its
         payment processes and taken back if it fails; a first checkout's for 3 days; a week's
         grace after a failed payment; downgrades never renew the old plan; ₹25,000 mandate.
         (Built with tests, 2026-12-16; ticked after Dodo test mode on preview: Indian test
         cards for success and failure.)
   Instant response emails for paid plans that switch them on, counted against the email
   allowance (PRODUCT.md "Emails"); every plan keeps the daily summary from Phase 3 slice 9
   (DECISIONS 2026-12-10).
   **4b plan** (owner, 2026-12-17; DECISIONS). Three PRs, no migration:
   - [x] 4b-1 Badge: Settings › Display's "Made with papertwig" switch works on Starter and
         Pro (`settings.badge: false`, on the plan's `badgeRemovable`), live on publish; on
         Free, or after a downgrade, the badge shows again (`withPlan`). (Core and e2e
         tests, 2026-12-17.)
   - [x] 4b-2 Views: the month's views (sum of `stats_daily`) as a meter on the Plan page
         beside responses, and a dashboard banner from 80% (100% says so). After each
         hourly rollup the jobs Worker queues one `usage.views_notice` email per workspace
         and level a month (fixed outbox id); pages are never blocked. (Core, db, jobs and
         e2e tests, 2026-12-17; a real notice on preview still to see.)
   - [x] 4b-3 Emails: Settings › Emails' two switches. "Email me on every response"
         (`response.notify`, to the workspace's owners: form name and a link) and the
         thank-you email (`response.thank_you`: Email question, message, the caps). Queued
         in the response's transaction when the published form has them and the plan has
         the feature; the job checks again, takes one email from the month per email sent,
         and skips past 100 per form per hour or a second to the same address that day.
         An emails meter on the Plan page. Tests: core settings and message rules, the
         store queues them (and not for spam, over-cap or Free), the handlers' caps and
         allowance, workspace isolation, e2e of the builder rows.
   - [x] Downgrade hides extras and deletes nothing. (Owner, 2026-12-16: newer projects past
         the limit are locked, newer custom domains past it paused, nothing deleted.
         Database tests for both, and for webhooks' oldest-first rule.)
5. **Failure watch.** Alert when billing events fail or stop arriving; Dodo's
   dashboard does not email you about failing webhooks. Reconciliation job.
6. **Custom domains.** Cloudflare for SaaS: add, verify, status, remove.
   - [x] A hostname cannot be claimed by a second workspace. Removed or unpaid
         domains are cleaned up. (Built with unit and database tests against fakes of
         Cloudflare and DNS, 2026-12-16. A real subdomain, `forms.bhavesh-budharaju.in`,
         connected on preview 2026-12-17: Live, valid HTTPS, a form loaded and a response
         arrived.)
   - [x] Extra domains on Pro, $3 a month or $25 a year (owner, 2026-12-16). (Built with
         tests; more, fewer and keep worked in Dodo's test mode on preview, 2026-12-17.)

## Exit gate

- [ ] Full test-mode run. (The owner's real purchase and refund need Dodo's approval, which
      waits until just before launch: Phase 12's launch gate; owner, 2026-12-16.)
- [x] Switching provider needs only a new adapter and data migration plan. (2026-12-17:
      Dodo's webhook event names moved out of core; plan in ARCHITECTURE.md "Changing the
      payment provider". No change is planned.)

**Not now:** coupons, usage billing, a second processor adapter.

**Next:** Phase 6b, workspaces and invites (`06b-workspaces-invites.md`).
