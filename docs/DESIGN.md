# Design system

**Direction: bold, playful, product-first. One kit, two volumes.**

The look comes from the owner's landing page design, `docs/design/landing-reference.html`
(open it in a browser; see `docs/design/README.md`). Every surface uses the same fonts,
colours, marks, pill buttons, ink edges, offset shadows and cream paper.

- **Loud** (marketing pages and their tool pages): tilt, full-colour stacked sections,
  stickers, huge display type, a marquee. A long page is fine.
- **Quiet** (dashboard, settings, billing): the same pieces kept straight. No tilt, no
  full-colour sections, display type only for page titles. People work here for hours.

Rebuild the reference as components in `packages/ui`. Never paste its markup or inline
styles. Its copy is a draft.

## Older references

Read for ideas only. Never copy their colours, artwork, words or layout.

| Reference | Still useful for |
|---|---|
| [youform.com](https://youform.com/) | A **live demo** near the top; headline in two voices (bold sans, then italic serif) |
| [codefa.st](https://codefa.st/) | One highlighted phrase per headline; one repeated button |
| [mailcheap.ai](https://mailcheap.ai/) | Black primary button; real product UI as proof; price comparison with plain arithmetic; short founder note |

## Colour

Each tool owns one colour family. Everything else is ink, cream and white.

| Where | Family | Base |
|---|---|---|
| Magpie Forms (dashboard, `/forms`, `/waitlist`) | blue | `--blue-600` `#3447ff` |
| Owl Board (`/feedback`) | yellow | `--yellow-200` `#f9d44d` |
| Parrot Wall (`/testimonials`) | pink | `--pink-300` `#ff9acd` |
| Home, account, billing, settings | none (ink) | yellow only as the highlight and "Start free" accent |
| Marketing only (pricing section) | orange | `--orange-500` `#ee6746` |

- Each family is a 50 to 900 scale (OKLCH ramp anchored on the base) in
  `packages/ui/theme.css`. `/dev/ui` shows every step with its best text colour and ratio.
- Set `data-tool="forms" | "feedback" | "testimonials"` on a page or section. It switches
  `--tool` (strong fill), `--tool-foreground` (text on it), `--tool-soft` (selected row,
  active nav), `--tool-muted` (faint wash), `--tool-border` and `--tool-ink` (tool-coloured
  text and links on paper). With no `data-tool` they are ink and neutral.
- **Main buttons stay ink in every tool.** The tool colour goes on accents: active nav,
  selected tab, chips, switches, checkboxes, charts, soft surfaces.
- Yellow and pink are light: text on them is ink, and tool-coloured text uses the dark
  steps (`--tool-ink`). A test checks every pair at 4.5:1.
- Red (`--destructive`) is for errors and deleting only.
- Customer-facing pages (a published form or wall) use the customer's own brand colour,
  not ours (see Public pages).

Neutrals: paper `#fcfaf3` (background), ink `#0b0b0c` (text, edges, primary), white
cards, `#f1eedf` muted fills, `#55555c` muted text, `#dcd8c8` hairlines. Focus ring: ink
with a paper halo. Light theme only in V1.

## Type

- Display: **Bricolage Grotesque** (`@fontsource-variable/bricolage-grotesque`), weight
  800, tight tracking. Headlines, tool names, card titles.
- Accent: **Instrument Serif** italic (`@fontsource/instrument-serif`). One or two words
  inside a headline (`<Accent>`).
- Body and UI: **Inter** (`@fontsource-variable/inter`).
- Tokens: `text-hero`, `text-display`, `text-h2`, `text-h3` (marketing, scale with the
  viewport), `text-lead` (marketing body), `text-title` (dashboard page title 22/28).
  Dashboard body is `text-sm` (14/20). Lines at most about 65 characters.
- Fonts are self-hosted. Never load them from Google.

## Shape and depth

- Buttons, inputs, tabs and chips are pills. Cards and dialogs 24px corners; framed demos
  32px; stacked sections 56px.
- Bold edges are 2px ink (3px on loud cards). Quiet dividers use the hairline colour.
- Two shadow styles: hard ink offsets (`shadow-hard-sm`, `shadow-hard`, `shadow-hard-lg`)
  for edges, one soft `shadow-lift` for big call-to-action buttons.
- Card variants: `default` (ink edge, small hard shadow) for the dashboard, `flat`
  (hairline) for dense lists and tables, `loud` for marketing.
- Tilt (a few degrees) only in the loud volume: stickers, demo frames, pricing cards.

## Logo, marks and sketches

- **Logo**: the twig mark plus the lowercase wordmark "papertwig" (`<Logo>`,
  `<LogoMark>` in `@papertwig/ui/marks`). Owner's design.
- **Bird marks**: flat shapes for Magpie, Owl and Parrot (`<BirdMark>`), optionally on a
  round badge in the bird's colour. Use them in the nav, on landing and tool pages, in the
  tool switcher and for favicons. Owner's design.
- **Sketches**: the hand-drawn birds (`<Bird>`, files in `assets/illustrations/`) only for
  in-app moments: empty states, onboarding, success screens. Not on marketing pages.
- Never scatter any bird as background decoration. Do not recolour or redraw the
  sketches. A new bird or mark needs the owner's approval.

## Components (`packages/ui`)

- shadcn on Base UI, restyled: `button` (plus `ButtonArrow`), `badge`, `card`, `input`,
  `textarea`, `select`, `checkbox`, `switch`, `tabs`, `dialog`, `dropdown-menu`,
  `tooltip`, `alert`, `skeleton`, `separator`, `label`, `sonner`.
- Papertwig pieces: `typography` (`Display`, `Accent`, `Highlight`, `Eyebrow`),
  `sticker` (loud badge), `section` (stacked marketing band).
- Build page-level pieces (flock selector, pricing table, FAQ, marquee, demo frame) as
  components when their page is built, from these parts.

## Page checklist (every page must pass)

- [ ] One main action per screen, an ink pill (or yellow on the ink header)
- [ ] Every tool colour comes from `--tool-*` or its scale; no raw hex in components
- [ ] Text contrast at least 4.5:1; focus visible on every control
- [ ] Motion only on hover, tap or the marquee; everything stops for reduced motion
- [ ] Works at 390px, 768px and 1440px with no sideways scroll; tap targets 44px
- [ ] Dashboard pages: no tilt, no full-colour sections

## Home page

Follows the reference: hero with tool stickers, how it works (blue), the flock (tool
selector above the panel it changes), tool spotlights once a tool is live, pricing
(orange), questions, marquee, final call to action (yellow), footer with the big
wordmark. Content rules still apply:

- Customer quotes only when real and permitted. Until then show none (the reference's
  "Sample customer" cards are placeholders).
- Competitor prices only ones you checked yourself, with the date.
- "Start free" goes to sign-up for every tool (see Tool landing pages).

## Tool landing pages

`/forms`, `/feedback`, `/testimonials` share one template driven by a content object,
each with its tool's colour as the hero: hero, live demo, three benefits, short
comparison, pricing, questions, then "also included". Publish a page only when its tool
works. `/waitlist` is an extra entry page for Magpie Forms showing the waitlist template.
Their "Start free" links carry the tool, for example `?start=waitlist`, so the person
lands in that tool after sign-in.

## Dashboard

- Quiet volume. Start from a shadcn sidebar block. Each tool's area sets its `data-tool`.
- Lists use the shadcn data table on `flat` cards. Empty states explain, show the tool's
  sketch and offer one action.
- Form builder: three panes (questions, live preview, settings). On mobile, tabs.
- First run: pick a template, edit the title, publish, copy link.

## Public pages and widgets

- Customer logo and one brand colour. Compute a readable text colour for it.
- Large touch targets (44px), Enter to continue in step mode, visible progress.
- Badge is small and quiet. No other advertising.
