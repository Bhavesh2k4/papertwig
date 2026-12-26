# Reuse, don't rebuild

Licences were checked on npm or the project's licence file on 2 December 2026 (rows
added for the forms scope on 8 December 2026). Listed is not installed: ask first.
Check again when you install.

## Starting points

| Need | Use | Licence |
|---|---|---|
| New Next.js app for Workers | `pnpm create vinext-app@latest` | MIT |
| Components | [shadcn/ui](https://ui.shadcn.com) on Base UI: `pnpm dlx shadcn init` | MIT |
| Sign-in and account screens | [Better Auth UI](https://better-auth-ui.com/docs/shadcn): `pnpm dlx shadcn@latest add @better-auth-ui/auth` | MIT |
| Workspaces, invites | Better Auth organization plugin | MIT |
| Table patterns | [tablecn](https://github.com/sadmann7/tablecn), TanStack Table | MIT |
| A few marketing accents | [Magic UI](https://github.com/magicuidesign/magicui) free components, sparingly | MIT |
| Customer docs site | [Starlight](https://starlight.astro.build) (`@astrojs/starlight`, `astro`), installed in `apps/docs` (2026-12-16) | MIT |

Run each command from the app that needs it and follow its current docs.

## Libraries by need

| Need | Use | Licence |
|---|---|---|
| Sidebar, dialogs, drawer, tabs, inputs | shadcn blocks and components | MIT |
| Icons, toasts | `lucide-react`, `sonner` | ISC, MIT |
| Platform marks on a social post's card (X, Reddit, Bluesky, Threads, Product Hunt) | Five paths copied from Simple Icons 16.41.0 into `packages/ui/src/platform-mark.tsx`, not the 16 MB package; the marks stay their owners' trademarks; no LinkedIn mark (its terms do not allow it) | CC0-1.0 |
| Data tables | `@tanstack/react-table` with shadcn table (match the major version the examples use) | MIT |
| Charts | shadcn chart (`recharts`) | MIT |
| Forms and validation | `react-hook-form`, `zod`, `@hookform/resolvers` | MIT |
| Drag to reorder questions, ranking question | `@dnd-kit/core`, `@dnd-kit/sortable` | MIT |
| Phone numbers (format and check) | `libphonenumber-js` (min metadata) | MIT |
| Date question | shadcn calendar (`react-day-picker`) | MIT |
| Signature pad | `signature_pad` | MIT |
| Logic map (builder only) | Our own HTML and SVG (`@xyflow/react` removed 2026-12-12, DECISIONS) | |
| Form fonts, self-hosted | `@fontsource-variable/*` (fonts under OFL; dm-sans, space-grotesk, nunito, lora, playfair-display 5.3.1 and fraunces 5.3.2 installed in `packages/ui` 2026-12-14; outfit, montserrat, caveat, jetbrains-mono 5.3.1 and manrope, source-serif-4 5.3.2 on 2026-12-25, `form-fonts.css`) | OFL-1.1 |
| URL state | `nuqs` | MIT |
| Rich text in the thank-you email | `@tiptap/react`, `core`, `pm`, `starter-kit`, `extension-mention`, `suggestion` (3.35.3 installed in `apps/app` 2026-12-25; loaded only for that editor) | MIT |
| Markdown editor | A plain textarea with a Preview tab (Phase 7 slice 6, owner 2026-12-22); `@mdxeditor/editor` not used: a large client bundle for a few posts a month | |
| Markdown display | `unified`, `remark-parse`, `remark-gfm`, `remark-rehype`, `rehype-sanitize`, `rehype-stringify` (installed in `packages/core` 2026-12-22, core `markdown.ts`: rendered once to HTML when the changelog copy is built, so not `react-markdown`, which renders per view) | MIT |
| Carousel | shadcn carousel (`embla-carousel-react`) | MIT |
| Masonry wall | CSS columns, no library | |
| Bot check | `@marsidev/react-turnstile` | MIT |
| Email | `resend`, `react-email` | MIT |
| Webhook signing and checking | `standardwebhooks` (1.3.0 installed in `packages/core` 2026-12-14) | MIT |
| CSV | `papaparse` plus our formula escaping (installed in `packages/core` 2026-12-13; `csv.ts` since Phase 5 slice 3) | MIT |
| QR codes | `qrcode` (1.5.4 installed in `packages/core` 2026-12-14, encoder only; `@types/qrcode` dev); `jsqr` (Apache-2.0, 1.4.0, root dev, decodes in e2e) | MIT |
| RSS | `feed` (6.0.0 installed in `apps/pages` 2026-12-22, the changelog's feed) | MIT |
| Searching ideas in the browser | `minisearch` (7.2.0 installed in `packages/core` 2026-12-18; core `idea-search.ts`: search box, similar ideas, the approval queue's duplicates) | MIT |
| IDs | `uuidv7`, `nanoid` | Apache-2.0, MIT |
| Default avatars | `@dicebear/core` (lite) and `@dicebear/styles` (Thumbs), drawn on the server | MIT, artwork CC0-1.0 |
| Disposable email list | `mailchecker` (its `blacklist()`; installed 2026-12-12) | MIT |
| Database | `drizzle-orm`, `drizzle-kit`, `pg` | Apache-2.0, MIT, MIT |
| Payments | `dodopayments` (2.66.0 installed in `apps/app` 2026-12-16) | Apache-2.0 |
| Errors (optional) | `@sentry/cloudflare` | MIT |

Note: Dodo also publishes `@dodopayments/better-auth`. We do not use it, because we want
to be able to change processor: billing stays behind our own `BillingProvider`. (We bill
the account, not the workspace, since 2026-12-16.)

## We do write ourselves

Form schema, logic (rules, jumps, calculations, scoring, endings) and its expression
evaluator, public form renderer (from shadcn parts), upload checks, removing photo metadata from
avatars (`image-metadata.ts`, Phase 8; DECISIONS 2026-12-22),
waitlist ranking, plan entitlements, tenant repositories, the embed loader, the QR
code's SVG drawing (on `qrcode`'s grid; DECISIONS 2026-12-14), the theme colours worked
out from two choices (`form-theme.ts`: no library checks contrast for every derived pair).
These are the product.

## Read for ideas, never copy

| Project | Licence | Study |
|---|---|---|
| [MailCheap](https://github.com/marclou/mailcheap) | AGPL-3.0 | Agent rules, limits, abuse handling |
| [OpnForm](https://github.com/OpnForm/opnform) | AGPL-3.0, plus an enterprise folder | Builder flow |
| [HeyForm](https://github.com/heyform/heyform) | AGPL-3.0 | Step-by-step forms |
| [Formbricks](https://github.com/formbricks/formbricks) | AGPL-3.0 core; some packages MIT; enterprise folder | Survey data model |
| [Fider](https://github.com/getfider/fider) | AGPL-3.0 | Idea board states |
| [Dub](https://github.com/dubinc/dub) | AGPL-3.0, plus enterprise folders | Links (later) |
| [Typebot](https://github.com/baptisteArno/typebot.io) | FSL-1.1 | Conversational flow |

**Why:** copying AGPL code into a hosted product can oblige you to publish your
source to its users. If you want to build on one of these, decide that on purpose
and get legal advice first. This note is not legal advice.
