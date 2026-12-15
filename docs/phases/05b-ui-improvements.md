# Phase 5b: UI improvements (before Phase 6)

**Goal:** a general pass on how the product looks and feels before billing.

**How this phase works (owner, 2026-12-13):** no slices planned up front. The owner names
each improvement as it comes. Each one is still planned, approved and done on its own
(AGENTS.md, How to work), then listed below with its date and PR. Phase 6 starts after this
phase's exit gate. The owner started it on 2026-12-14 before Phase 5's exit gate (slice 8,
templates, and that gate come after it).

UI standards still apply to every item: `docs/DESIGN.md`, theme tokens only, loading,
empty, error and success states, keyboard and contrast, checked at 390 and 1440 px.

## Requested

- [x] **Sign-in page** (owner, 2026-12-14): rebuilt to the owner's design
  (`docs/design/ui-refresh/signin-v2.html`, states in `signin-v2-states.html`). One card
  that fits the window without scrolling; "Check your inbox" in the same card (the
  check-email page is gone). DECISIONS 2026-12-14, sign-in restyle. PR: this branch.
- [x] **Sign-in email** (owner, 2026-12-14): the owner's design
  (`docs/design/ui-refresh/signin-email.html`) with the logo in the header and footer and
  `support@papertwig.com` in the footer. DECISIONS 2026-12-14, sign-in email. PR: this
  branch. The support address forwards to the owner (Email Routing, owner, 2026-12-14).
- [x] **Webhooks per form** (owner, 2026-12-14): each webhook sends all forms or only those
  chosen; each form's Settings has a Webhooks section with a switch per webhook and a link
  to manage them. Webhooks stay a workspace setting (plan limits). DECISIONS 2026-12-15.
  PR: branch `webhook-forms`.
- [x] **Settings and Projects** (owner, 2026-12-15): Settings in three tabs with grouped
  rows; project cards with a site preview; Upgrade placeholders. DECISIONS 2026-12-15.
  Branch `settings-compact`.
- [x] **Dashboard shell** (owner, 2026-12-15): projects in the sidebar with stars and
  recents, each project's pages under it (Overview, Forms, Feedback, Testimonials,
  Settings), a workspace menu with placeholders, ⌘K search, a usage meter, Account
  settings on its own page. Every workspace on Starter until billing. DECISIONS
  2026-12-15. Branch `settings-compact`.
- [x] **Plants instead of birds** (owner, 2026-12-15): Pitcher Forms, Acorn Feedback,
  Dandelion Testimonials; bird drawings and marks deleted, plant line drawings
  (`PlantMark`) in their place. DECISIONS 2026-12-15. Branch `plant-names`.
- [x] **Account and New form** (owner, 2026-12-15): the page is "Account" and the sidebar
  shows your name; every enabled button points and sidebar rows fade their hover. "New
  form" is one Name field with the address it will get; no templates or waitlist in
  Forms. "New waitlist" stays on Overview, one per project. DECISIONS 2026-12-15.
  Branch `account-and-new-form`.
- [ ] Waitlist as the project's site (owner, 2026-12-15; before Phase 6, the owner sends
  templates): one waitlist per project at `project.papertwig.link/`, from a template or
  the customer's own site with our embed.
- [ ] Pictures on any page of the form (owner, 2026-12-14).
- [ ] Waitlist confirmation email in the same look (owner, later).

## Exit gate

- [ ] The owner says the UI pass is done.
- [ ] Every item above is done, or moved to a later phase with the owner's agreement.

**Not now:** billing and custom domains (Phase 6).
