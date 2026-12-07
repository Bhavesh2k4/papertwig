# Phase 2: accounts, workspaces and limits

**Goal:** secure multi-tenancy before there is any customer data.

## Slices

1. **Sign-in.** Magic link (Resend) and Google, using Better Auth UI.
   - [ ] Auth routes rate limited; sessions follow the security checklist.
2. **Workspaces and projects.** Workspace created on first sign-in; project CRUD
   with unique slug and reserved words (`www`, `app`, `api`, `admin` and similar).
3. **Tenant guard.** Repository pattern and authorisation helper.
   - [x] Tests: user A gets "not found" for every read and write of B's records.
4. **Entitlements.** `plans.ts`, usage counters, `can(workspace, action)`.
   - [x] Boundary tests at limit minus one, limit and limit plus one.
   - [x] Owner has confirmed the open numbers in `PRODUCT.md`.
5. **Settings.** Profile, workspace name, export and delete workspace.

## Exit gate

- [ ] Security review in a new chat has no open high findings.

**Not now:** invites and roles, payments.
