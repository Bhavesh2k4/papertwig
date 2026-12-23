# Design system

**Direction: bold, playful, product-first. One kit, two volumes.**

Two owner references, one per volume. Both share fonts, ink, cream paper and the logo.

- **Quiet** (the app, sign-in, 404, settings, billing): `docs/design/ui-refresh/` (the
  owner's UI refresh, December 2026; open the HTML files in a browser, read its
  `README.md`). 8px buttons and inputs, 12px cards, 1px edges, no hard shadows, no pills,
  no tilt. Display type only for page titles. People work here for hours. This is the
  default look of every component.
- **Loud** (marketing pages and their tool pages): `docs/design/landing-reference.html`
  (see `docs/design/README.md`). Pill calls to action, ink edges, offset shadows, tilt,
  full-colour stacked sections, stickers, huge display type, a marquee. It opts in with
  explicit pieces (`Card variant="loud"`, `Sticker`, `Section`, `Button size="xl"`,
  `shadow-hard*`).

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

Each tool owns one colour family. Everything else is ink, cream and white. In the quiet
volume a tool's colour shows only as a pale tile behind its icon (`bg-tool-tint`:
Forms `#e1e5ff`, Feedback `#fff1b8`, Testimonials `#ffdcee`); the loud volume uses the full family.

| Where | Family | Base |
|---|---|---|
| Pitcher Forms (dashboard, `/forms`, `/waitlist`) | blue | `--blue-600` `#3447ff` |
| Acorn Feedback (`/feedback`) | yellow | `--yellow-200` `#f9d44d` |
| Dandelion Testimonials (`/testimonials`) | pink | `--pink-300` `#ff9acd` |
| Home, account, billing, settings | none (ink) | yellow only as the highlight and "Start free" accent |
| Marketing only (pricing section) | orange | `--orange-500` `#ee6746` |

- Each family is a 50 to 900 scale (OKLCH ramp anchored on the base) in
  `packages/ui/theme.css`. `/dev/ui` shows every step with its best text colour and ratio.
- Set `data-tool="forms" | "feedback" | "testimonials"` on a page or section. It switches
  `--tool` (strong fill), `--tool-foreground` (text on it), `--tool-soft` (selected row,
  active nav), `--tool-muted` (faint wash), `--tool-border` and `--tool-ink` (tool-coloured
  text and links on paper). With no `data-tool` they are ink and neutral.
- **Main buttons stay ink in every tool.** In the loud volume the tool colour goes on
  accents: chips, charts, soft surfaces. In the quiet volume active nav and selected tabs
  are neutral (white or `bg-muted`), not tool-coloured.
- Yellow and pink are light: text on them is ink, and tool-coloured text uses the dark
  steps (`--tool-ink`). A test checks every pair at 4.5:1.
- Red (`--destructive`) is for errors and deleting only.
- Customer-facing pages (a published form or wall) use the customer's own brand colour,
  not ours (see Public pages).

Neutrals: paper `#fcfaf3` (background), sidebar `#f6f3ea`, ink `#0b0b0c` (text,
primary), white cards, `#f1ede2` muted fills (selected tab, chips), `#5c5a54` muted text,
`#6e6a62` subtle text (counts, times, hints), `#e4dfd2` card edges, `#ece7db` row
dividers, `#8f897b` input edges. The handoff's lighter greys (`#8a867c`, `#9a968c` for
text, `#ddd7c8` for inputs) fail AGENTS.md's 4.5:1 and WCAG 1.4.11's 3:1, so the nearest
passing values are used (DECISIONS 2026-12-12). Focus: ink ring, or on inputs an ink
edge with a soft halo. Light theme only in V1.

## Type

- Display: **Bricolage Grotesque** (`@fontsource-variable/bricolage-grotesque`), weight
  800, tight tracking. Headlines, tool names, card titles.
- Accent: **Instrument Serif** italic (`@fontsource/instrument-serif`). One or two words
  inside a headline (`<Accent>`).
- Body and UI: **Inter** (`@fontsource-variable/inter`).
- Tokens: `text-hero`, `text-display`, `text-h2`, `text-h3` (marketing, scale with the
  viewport), `text-lead` (marketing body), `text-title` (app page title: 30px, tracking
  -0.035em; 24px on phones). App body is Inter `text-sm` (14/20); addresses and links in
  monospace. Lines at most about 65 characters.
- Fonts are self-hosted. Never load them from Google.

## Shape and depth

- Quiet (default): buttons and inputs 8px (`rounded-lg`), cards and dialogs 12px
  (`rounded-xl`), edges 1px. Buttons 36px and inputs 40px tall, 44px or more on touch
  screens (`pointer-coarse:`). Menus and dialogs get one soft shadow; no hard shadows.
- Loud: pill calls to action, 2px ink edges (3px on loud cards), hard ink offsets
  (`shadow-hard-sm`, `shadow-hard`, `shadow-hard-lg`), the soft `shadow-lift` on big
  buttons. Framed demos and stacked sections use `rounded-2xl` to `rounded-4xl`.
- Card variants: `default` and `flat` (both 1px `border` edge) for the app, `loud` for
  marketing.
- Tilt (a few degrees) only in the loud volume: stickers, demo frames, pricing cards.

## Logo and plant marks

- **Platform marks** (Phase 8 slice 6): `<PlatformMark>` in `@papertwig/ui/platform-mark`,
  16px beside a social post's "Posted on …", decorative (the platform is always named).
  Unaltered Simple Icons paths in the platform's own colour (`--platform-*` in
  tokens.css, like `--google-*`): Reddit, Bluesky and Product Hunt in theirs, X and Threads
  in ink. Never for text, the card's colours or anything else. LinkedIn has none.

- **Logo**: the lowercase wordmark "papertwig" with a leaf for the dot of the i
  (`<Logo>`), and the Sprout app icon, the i with two leaves on an ink tile
  (`<LogoMark>`, also the favicon), in `@papertwig/ui/marks`. Owner's design; files in
  `docs/design/brand/` (ink and cream wordmark, Sprout, favicon, torn-paper 404).
- **Plant marks**: line drawings of a pitcher plant (Forms), an acorn (Feedback) and a
  dandelion (Testimonials), `<PlantMark>` in `@papertwig/ui/marks`, drawn after the
  owner's references (2026-12-15). One SVG for every size: from 12px in tool tiles to
  256px; from 48px up the lines stay about 3px wide, so empty states and tool
  placeholders keep a fine line.
  Optionally on a round badge in the tool's pale tint. Use them in the top bar, tool
  tiles, on tool pages and in empty states.
- Their colours are fixed artwork colours (`--plant-*` in `theme.css`), used only by the
  marks. The leaf green is not `--success` and is never used for text.
- Never scatter plants as background decoration. Do not recolour or redraw the marks.
  A new mark needs the owner's approval.

## Components (`packages/ui`)

- shadcn on Base UI, restyled: `button` (plus `ButtonArrow`), `badge`, `card`, `input`,
  `textarea`, `select`, `checkbox`, `switch`, `tabs`, `dialog`, `dropdown-menu`,
  `tooltip`, `alert`, `skeleton`, `separator`, `label`, `sonner`.
- Papertwig pieces: `typography` (`Display`, `Accent`, `Highlight`, `Eyebrow`),
  `sticker` (loud badge), `section` (stacked marketing band).
- Build page-level pieces (flock selector, pricing table, FAQ, marquee, demo frame) as
  components when their page is built, from these parts.

## Sign-in

The owner's sign-in design (`docs/design/ui-refresh/signin-v2.html` and
`signin-v2-states.html`, DECISIONS 2026-12-14) is the one exception to the quiet shape:

- One white card (28px corners, `shadow-auth-card`) on the paper with a faint dot grid, a
  tile of paper sheets at its top, then the form. "Check your inbox" is a state of the
  same card.
- Fields and buttons 52px tall with 12px corners; the main button is ink with
  `shadow-auth-button`, green (`bg-success`) only for "Link sent".
- Every message sits in one fixed line under the field, so nothing below it moves. Red
  only for errors, green (`--success`) only for success.
- The whole page fits the window: on short windows (`short:`, `tiny:`) the tile shrinks or
  goes and the gaps tighten.
- Motion: one entrance when the page opens, state changes and one shake on an error.
  Nothing loops.

## Emails

The sign-in email (`docs/design/ui-refresh/signin-email.html`, DECISIONS 2026-12-14) sets
the look for our emails: a white card with 24px corners on the muted paper, the logo PNG,
a bold title, one full-width ink button with 12px corners, quiet grey text, the link in a
cream box to paste, and a centred footer with the grey logo, who it was sent to and
`support@papertwig.com`. Tables and inline styles only; colours copied from `theme.css` in
`packages/email`, system fonts, images as PNGs attached inside the email (`cid:`).

## Page checklist (every page must pass)

- [ ] One main action per screen, an ink pill (or yellow on the ink header)
- [ ] Every tool colour comes from `--tool-*` or its scale; no raw hex in components
- [ ] Text contrast at least 4.5:1; focus visible on every control
- [ ] Motion only on hover, tap, the marquee or a one-time entrance; everything stops for
      reduced motion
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
works. `/waitlist` is an extra entry page for Pitcher Forms showing the waitlist template.
Their "Start free" links carry the tool, for example `?start=waitlist`, so the person
lands in that tool after sign-in.

## Dashboard

- Quiet volume. A fixed-height 272px sidebar (owner's sidebar design, 2026-12-15): a
  header row with the Papertwig mark, "/", the workspace menu (its DiceBear Sprouts
  picture and name) and the button that hides the sidebar; Search (⌘K), then Projects
  as a tree (the open project expands to Overview, Forms, Feedback, Testimonials,
  Settings), the responses meter, your name (to Account) and Log out. Each page draws a sticky
  top bar: the breadcrumb on the left, the page's actions on the right, and a sidebar
  button only while the sidebar is hidden or off-screen. Only the main area scrolls;
  every page sits in one centred column of at most 1120px. Built on the shadcn sidebar.
  Each tool's area sets its `data-tool`.
- Projects in the sidebar: up to five in one list, starred first; past five, Starred and
  Recent (only projects this browser opened) up to five together, then "N more projects".
  Each project has a letter tile tinted from its id.
- Names: the sidebar uses plain names (Forms, Feedback, Testimonials, Settings). The
  breadcrumb uses the page's name: the tool's plant name with its tile for a tool, else
  Overview, Project settings, All projects, Settings, Account. Its last crumb is
  the page's one h1; the body repeats no title (owner, 2026-12-15) and starts with the
  content. Main actions sit at the right of the top bar; under 640px they show their icon
  only, with the label kept for screen readers.
- Usage meter: green, orange from 70% of the month's limit, red when it is used up.
- Pointer and hover: every enabled button shows the pointer (a base rule in theme.css;
  Tailwind 4 leaves the arrow). Sidebar rows fade their hover fill in over 150ms.
- New form: laid out like New project, with as little text as it can. Left: the title,
  Name (focused on open), its Link (`project.papertwig.link/slug`, worked out as the
  server does; the host gives way first when it is too long), Create and Cancel. Right
  (768px and up): a live preview of the form's page, "Draft · only you can see it", its
  name and a Next button (a waitlist shows its two questions). Enter creates it.
- A box holding a preview (project cards, New project, New form, the first-project
  card) has the same corner radius as the preview: `rounded-xl` (owner, 2026-12-16). No templates in Forms for now; "New waitlist" is on Overview
  and becomes "Open waitlist" once the project has one.
- Responsive: as designed from 1280px; 1024 to 1279px tighter; under 1024px the sidebar
  is hidden and opens over the page; under 768px a drawer, 16px padding, table rows as
  stacked cards.
- Build only what a real feature backs; never show sample numbers. A planned feature may
  have a placeholder control that says it is coming (Upgrade, Invite people, New
  workspace; owner, 2026-12-15), never one that pretends to work.
- Lists use the shadcn table on cards. Empty states show the tool's plant and offer the
  main action.
- Form builder: three panes (questions, live preview, settings). On mobile, tabs.
- First run: pick a template, edit the title, publish, copy link.

## Public pages and widgets

- Customer logo and one brand colour. Compute a readable text colour for it.
- Large touch targets (44px), Enter to continue in step mode, visible progress.
- Badge is small and quiet. No other advertising.
- Testimonial walls (Phase 8 slice 7) take a form theme's look. A card: stars (none for a
  post), the words, then photo or initials, name and role or handle; a post adds its
  platform's small mark, the date and "View on X ↗", never the platform's colours or
  layout. Wall: CSS columns (one, two at 640px, three at 1024px). Carousel: a snapping
  row that scrolls by touch, keys or Previous and Next, never by itself, no motion with
  reduced motion. Single: one centred card. A video (slice 8) comes first: a 16:9 muted
  panel with a round primary play button, "Play video" and "on YouTube", the player in
  its place once pressed, and a quiet "Watch on YouTube ↗" below. No thumbnail.

## Customer docs (docs.papertwig.com)

- Starlight's layout (`apps/docs`): sidebar of sections, "On this page", search. Quiet
  volume, light only: the page is cream paper, text ink, links and the current page in
  Pitcher blue (blue-700 text, blue-100 tint), the same tokens as the app
  (`packages/ui/tokens.css`). Inter for text, Bricolage Grotesque for headings.
- Header: the wordmark and a small "Docs" tag. Code blocks wrap on phones.
- Plain words, short pages, one task each. Examples use placeholders (`acme`, "Sam
  Example", `example.com`), never real customers.
