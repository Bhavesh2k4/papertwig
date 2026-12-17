# Phase 6b: workspaces and invites

**Goal:** an account owns more than one workspace and invites people into them, within
its plan's limits.

**Starts after** Phase 6 (owner, 2026-12-16). Plan this phase in detail before building it.

**Decided already** (owner, 2026-12-16; PRODUCT.md "Plans" and "Who pays"): the account
pays, not the workspace. Workspaces: Free 1, Starter 3, Pro 5. Invites, people in total
across the account's workspaces: Free none, Starter 3, Pro 5; more at $10 each a month.
Every limit counts all of the owner's workspaces together.

**Plan** (owner, 2026-12-17; DECISIONS). Four PRs, one per slice:
- Members: create and edit projects and forms, publish, read responses. Never billing or
  the plan, export, deleting anything (workspace, projects, forms, responses), inviting or
  removing people, custom domains or webhooks.
- Invites: by email link, 7 days, once, only for the invited address; resend, cancel,
  remove, leave. A person in two of the owner's workspaces counts once; a pending invite
  takes a seat. Invite emails don't use the month's emails.
- After a downgrade: workspaces and people stay; no new ones past the limit; projects past
  it lock as today.
- Extra invites: $10 a month or $100 a year each.
- Slice 1: a new `account_usage` table (per owner and month: responses, emails) beside
  `usage_counter`, so deleting a workspace doesn't give the month back; projects, webhooks,
  custom domains and storage counted across the owner's workspaces under a per-account
  lock; views summed across them, with one notice per account; locked projects and
  sending webhooks ranked across the account.
- Slice 2: Free 1, Starter 3, Pro 5 workspaces owned, checked on the server under a lock.
  A switcher at the top of the sidebar lists owned and joined workspaces (joined tagged
  "Member") and "New workspace". The open workspace is remembered in the login session
  (`session.active_organization_id`). Deleting works as today.

## Slices

1. **Usage per account.** Projects, responses, views, emails, storage, testimonials,
   domains and webhooks count across all workspaces the owner owns. A member's work counts
   against the owner's allowance.
   - [x] Two workspaces of one owner share one allowance; another owner's do not.
         (`packages/db/src/account.db.test.ts`, 2026-12-17: projects, responses, emails,
         storage, webhooks, custom domains, views and the notice. Testimonials arrive in
         Phase 8 and count the same way.)
2. **More workspaces.** Create, switch and delete; the workspace limit checked on the
   server.
   - [x] A create past the limit is refused, also when two arrive together.
         (`packages/db/src/workspace.db.test.ts` and `e2e/workspaces.spec.ts`, 2026-12-17.)
3. **Invites.** Invite by email, accept, list members, remove a member, leave. Decide the
   roles first: PRODUCT.md "Not in V1" lists team roles, so an invited person needs the
   smallest role that works.
   Split in two (owner, 2026-12-17): **3a** the member role and Settings › People
   (remove, leave); **3b** invites (email link with a hashed token, resend, cancel; at
   most 20 invite emails per account a day, a resend at most hourly).
   - [x] An invite link works once, expires, and cannot join another workspace.
         (3b, 2026-12-17: `packages/db/src/invite.db.test.ts`, `e2e/invites.spec.ts`.)
   - [x] A member never reaches billing, export or delete. (3a, 2026-12-17:
         `apps/app/app/dashboard/owner-only.test.ts`, `e2e/members.spec.ts`.)
4. **Extra invites.** The $10 a month add-on through the `BillingProvider` interface.
   Called extra seats on screen ($10 a month or $100 a year, Starter and Pro, at most 20;
   owner, 2026-12-17).
   - [x] Removing the add-on keeps the people and refuses new invites past the limit.
         (2026-12-17: `packages/db/src/invite.db.test.ts`, `e2e/invites.spec.ts`. Not yet
         tried against Dodo.)

## Exit gate

- [x] Tenant tests cover members as well as owners for every tenant table.
      (2026-12-18: `packages/db/src/workspace.db.test.ts` "a member's workspace",
      `e2e/members.spec.ts` "a member's links reach only his own workspace"; with the
      existing per-table workspace A/B tests and `owner-only.test.ts`. DECISIONS 2026-12-18.)
