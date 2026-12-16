# Phase 6b: workspaces and invites

**Goal:** an account owns more than one workspace and invites people into them, within
its plan's limits.

**Starts after** Phase 6 (owner, 2026-12-16). Plan this phase in detail before building it.

**Decided already** (owner, 2026-12-16; PRODUCT.md "Plans" and "Who pays"): the account
pays, not the workspace. Workspaces: Free 1, Starter 3, Pro 5. Invites, people in total
across the account's workspaces: Free none, Starter 3, Pro 5; more at $10 each a month.
Every limit counts all of the owner's workspaces together.

## Slices

1. **Usage per account.** Projects, responses, views, emails, storage, testimonials,
   domains and webhooks count across all workspaces the owner owns. A member's work counts
   against the owner's allowance.
   - [ ] Two workspaces of one owner share one allowance; another owner's do not.
2. **More workspaces.** Create, switch and delete; the workspace limit checked on the
   server.
   - [ ] A create past the limit is refused, also when two arrive together.
3. **Invites.** Invite by email, accept, list members, remove a member, leave. Decide the
   roles first: PRODUCT.md "Not in V1" lists team roles, so an invited person needs the
   smallest role that works.
   - [ ] An invite link works once, expires, and cannot join another workspace.
   - [ ] A member never reaches billing, export or delete.
4. **Extra invites.** The $10 a month add-on through the `BillingProvider` interface.
   - [ ] Removing the add-on keeps the people and refuses new invites past the limit.

## Exit gate

- [ ] Tenant tests cover members as well as owners for every tenant table.
