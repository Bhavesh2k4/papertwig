# Decisions

Newest first. Format: date, decision, why, what would make us change it.

## 2026-12-02: Phase 0 setup

- Package manager stays pnpm, as written. Bun was considered and dropped.
- Cloudflare config uses the `cf` CLI and `cloudflare.config.ts`, the vinext
  default. Why: current Cloudflare path. Change if: the release candidate blocks
  us; then use the legacy Wrangler setup.
- Test database: Neon free tier. Change if: limits or latency hurt; the app only
  sees Hyperdrive, so moving host is a connection-string change.
- Email: Resend free account; onboarding sender is enough for Phase 0.
- Domains bought later. Slice 6 is tested locally only until then.
- Voter hashes use a stable secret; only IP hashes rotate.
- The audit PDF stays out of git (private).

## 2026-12-02: Three tools, three birds

- V1 is three tools: Magpie Forms, Owl Board, Parrot Wall. A waitlist is a template of
  Magpie Forms (form kind `waitlist`). The changelog is a tab of Owl Board. Why: the
  owner asked for three simple tools (like Youform, Canny, Senja); separate waitlist and
  changelog tools added names, pages and phases for no new buyer. Change if: customers
  ask for the waitlist or changelog on its own.
- Referrals stay, as part of the waitlist template (Phase 4). They are the main
  differentiator in the audit. Skipping them is allowed; record it here.
- Heron and Lark dropped. Only Magpie, Owl and Parrot have artwork.
- Waitlist stays a template, not a separate tool, with its own `/waitlist` landing page.
  Why: it shares the form engine (questions, publishing, spam checks, alerts, embed), so a
  separate tool would duplicate a dashboard, plan limits and a name for the same data.
  Only verification, referrals and queue position are waitlist-specific, and they live in
  their own table and phase. The risk is that people search "waitlist", not "form
  builder"; the `/waitlist` page fixes that by opening Magpie Forms with the template
  already chosen. Because it is its own form kind, it can be promoted to a standalone
  tool later without a rebuild. Change if: customers keep asking for the waitlist alone,
  or it brings most signups.

## 2026-12-02: Starting stack

- Next.js on Cloudflare Workers through vinext. Why: Cloudflare recommends it for
  new Next.js apps and hosting cost stays low. Change if: Phase 0 finds a blocker.
- Two Next.js apps (app and public pages). Why: customer content must live on a
  separate domain. Change if: public page budget cannot be met.
- Embeds are iframes from the pages app. Why: one renderer, strong isolation.
  The audit suggested lazy modules in Shadow DOM; iframes replace that for content,
  and Shadow DOM is used only for the launcher button.
  Change if: customers need content indexed on their own site.
- Postgres with Drizzle through Hyperdrive. Local Docker Postgres for development;
  production host (Supabase or Neon) decided in Phase 0.
- Own billing tables and a provider interface. Why: processor risk.
