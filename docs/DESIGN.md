# Design system

**Direction: the sign-in page leads. Everything else is made to match it, never the other way
round** (owner, 2026-12-24).

One look for all of it: the dashboard, settings, billing, the builder, marketing and tool
pages, the docs site and our emails. Stone paper, white cards, ink, thin lines, 4px corners.
The live sign-in page and 404 are the reference; when this file, an older screen or an old
design file disagrees with them, they win. A new idea is tried on sign-in's terms (its corners,
type, lines and paper), and sign-in is not changed to suit another screen.

- Only a customer's own pages differ: their form, board or wall wears their theme and brand
  colour (see Public pages).
- `docs/design/ui-refresh/` (dashboard) and `docs/design/landing-reference.html` (home page)
  now count only for what goes on a page and in what order, not for how it looks. Never paste
  their markup or inline styles. Their copy is a draft.

## The standard (owner, 2026-12-24)

| | Standard | In code |
|---|---|---|
| Page | stone, not cream | `stone-page` (`--stone` `#f7f6f4`) |
| Surfaces | white cards on it; the sheet behind a tear is darker stone | `bg-card`, `--torn-edge` `#dedbd4` |
| Ink | text and the main button, on every page | `--foreground`, `bg-primary` |
| Colour | small and quiet, one tool's at a time (see Colour) | `--tool-*` |
| Edges | 1px, neutral grey, never cream | `border-border`, `border-input` inside `stone-page` |
| Corners | 4px on everything: cards, fields, buttons, chips, alerts, menus, previews. No pills | `rounded-sm` |
| Depth | one soft shadow under a card that floats; buttons and fields are flat. No hard shadows, glow or tilt | `torn-card`; `shadow-float` on lists, menus, dialogs |
| Titles | Bricolage Grotesque 750, tracking -0.03em, left-aligned; 34px on a card (30px on short windows), larger on marketing pages | `font-display font-[750]` |
| Text | Inter 15px, 14px labels in 600, 13px notes. No serif accent word | `text-[0.9375rem]`, `text-sm`, `text-[0.8125rem]` |
| Controls | 48px on a page with one form; dense dashboard screens keep 36px and 40px | `h-12` |
| Focus | 2px ink outline, 3px away; a field gets a heavier ink edge, red when wrong | `focus-control`; `Input` and the other fields have theirs |
| Lines | thin, neutral, 1px (see Lines) | `<GuideLines>`, `border-border` |
| Pressed word | one short word in the paper, no ink, no outline: "hello", "sent", "lost" | `<TornBand>` |
| Motion | one entrance, then only what an action causes; nothing loops | see Sign-in |
| Words | plain and short; say what happened and what to do next | |

### Lines

The same thin lines run through every page; how many depends on the page.

- **One card** (signed out, 404, a big empty state): the full set, with crosses, ticks, dashed
  lines and the tear.
- **Marketing pages:** the lines frame and divide the sections, with a cross where two meet.
- **Working screens** (dashboard, settings, builder): plain 1px lines between parts. No tear,
  pressed word, ticks or crosses there, and never a line behind a table, a list or text. One
  exception (owner, 2026-12-24): the ink sidebar's faint frame, with a dim cross at each corner.
- The ink dash runs along a line once when a one-card page opens, and when something is sent.

### Not moved over yet

Each screen moves at its turn (Phase 10; marketing pages when built, Phase 12). The whole app
is on stone with 4px corners (`data-look="stone"` on `<html>`, values in `tokens.css`). Still
old: each screen's hand-made boxes and controls (their own corner sizes and focus rings; use
`focus-control` when a screen moves); pills, hard shadows, tilt and stickers in the loud
marketing pieces; cream paper on the docs site; 24px cards and 12px buttons in emails. Never
copy those into anything new.

**Customers' pages never get the app's look.** The pages Worker does not set `data-look`, and a
form shown inside the app (the builder's preview, and lists or calendars opened from it)
carries `customer-look`, which puts the customer's values back.

## Older references

Read for ideas only. Never copy their colours, artwork, words or layout.

| Reference | Still useful for |
|---|---|
| [youform.com](https://youform.com/) | A **live demo** near the top; headline in two voices (bold sans, then italic serif) |
| [codefa.st](https://codefa.st/) | One highlighted phrase per headline; one repeated button |
| [mailcheap.ai](https://mailcheap.ai/) | Black primary button; real product UI as proof; price comparison with plain arithmetic; short founder note |

## Colour

Stone, white and ink do most of the work on every page. Colour is welcome while it stays quiet
and sits well on stone (owner, 2026-12-24):

- One tool's colour per screen. Where all three tools appear together (home, Projects), each
  shows only on its own small tile or mark.
- Use it small: the pale tile behind an icon (`bg-tool-tint`: Forms `#e1e5ff`, Feedback
  `#fff1b8`, Testimonials `#ffdcee`), a chip, a chart, a link. No full-colour sections, no
  coloured buttons, no two strong colours side by side.
- If a colour fights the stone or another colour, use its paler step or ink.

| Where | Family | Base |
|---|---|---|
| Pitcher Forms (dashboard, `/forms`, `/waitlist`) | blue | `--blue-600` `#3447ff` |
| Acorn Feedback (`/feedback`) | yellow | `--yellow-200` `#f9d44d` |
| Dandelion Testimonials (`/testimonials`) | pink | `--pink-300` `#ff9acd` |
| Home, account, billing, settings | none (ink) | yellow only as a small highlight |
| Marketing only (pricing), a small accent | orange | `--orange-500` `#ee6746` |

- Each family is a 50 to 900 scale (OKLCH ramp anchored on the base) in
  `packages/ui/theme.css`. `/dev/ui` shows every step with its best text colour and ratio.
- Set `data-tool="forms" | "feedback" | "testimonials"` on a page or section. It switches
  `--tool` (strong fill), `--tool-foreground` (text on it), `--tool-soft` (selected row,
  active nav), `--tool-muted` (faint wash), `--tool-border` and `--tool-ink` (tool-coloured
  text and links on paper). With no `data-tool` they are ink and neutral.
- **Main buttons stay ink everywhere,** marketing included. Active nav and selected tabs are
  neutral (white or `bg-muted`), not tool-coloured.
- Yellow and pink are light: text on them is ink, and tool-coloured text uses the dark
  steps (`--tool-ink`). A test checks every pair at 4.5:1.
- Red (`--destructive`) is for errors and deleting only.
- Customer-facing pages (a published form or wall) use the customer's own brand colour,
  not ours (see Public pages).

Neutrals in the app: page `#f7f6f4`, sidebar `#f1f0ee`, quiet fills `#eeedea`, builder backdrop
`#e9e7e4`, edges `#d2d2d2`, row dividers `#e4e3e1`, input edges `#7e7e7e`. Customers' pages and
the docs site keep the older cream set: paper `#fcfaf3` (background), sidebar `#f6f3ea`, ink `#0b0b0c` (text,
primary), white cards, `#f1ede2` muted fills (selected tab, chips), `#5c5a54` muted text,
`#6e6a62` subtle text (counts, times, hints), `#e4dfd2` card edges, `#ece7db` row
dividers, `#8f897b` input edges. The handoff's lighter greys (`#8a867c`, `#9a968c` for
text, `#ddd7c8` for inputs) fail AGENTS.md's 4.5:1 and WCAG 1.4.11's 3:1, so the nearest
passing values are used (DECISIONS 2026-12-12). Focus on customers'
pages: a thick ink ring, or on inputs an ink edge with a soft halo; in the app, as in the table above. Light theme only in V1.

## Type

- Display: **Bricolage Grotesque** (`@fontsource-variable/bricolage-grotesque`), weight
  750, tracking -0.03em, as on sign-in. Headlines, tool names, card titles.
- No second display font: the Instrument Serif accent (`<Accent>`) is not used in new work.
- Body and UI: **Inter** (`@fontsource-variable/inter`).
- Tokens: `text-hero`, `text-display`, `text-h2`, `text-h3` (marketing, scale with the
  viewport), `text-lead` (marketing body), `text-title` (app page title: 30px; 24px
  on phones). App body is Inter `text-sm` (14/20); addresses and links in
  monospace. Lines at most about 65 characters.
- Fonts are self-hosted. Never load them from Google.

## Shape and depth

- Corners 4px (`rounded-sm`), edges 1px, everywhere. A box and the preview inside it share
  the same 4px.
- Buttons 36px and inputs 40px tall on dense screens, 44px or more on touch screens
  (`pointer-coarse:`).
- Cards that float, menus and dialogs get one soft shadow. No hard shadows, no tilt.
- Card variants: `default` and `flat` (both 1px `border` edge). `loud`, `Sticker` and
  `shadow-hard*` are from the old marketing look: not for new work.

## Logo and plant marks

- **Platform marks** (Phase 8 slice 6): `<PlatformMark>` in `@papertwig/ui/platform-mark`,
  16px beside a social post's "Posted on …", decorative (the platform is always named).
  Unaltered Simple Icons paths in the platform's own colour (`--platform-*` in
  tokens.css, like `--google-*`): Reddit, Bluesky and Product Hunt in theirs, X and Threads
  in ink. Never for text, the card's colours or anything else. LinkedIn has none.
- **A platform's own card** (Phase 10; X, Threads, Reddit, LinkedIn) stands in for ours on a wall, in ours'
  place and width, unaltered. Each is light or dark by the wall, never in its colours, so on a coloured look
  (Forest, Cobalt) it keeps its own dark. LinkedIn's is always light.
- **Verified** (Phase 10): `<VerifiedMark>` in `@papertwig/ui/verified-mark`, a ticked badge and the
  word, in ink, beside a post's date and link. Never beside the person's name, where it would look
  like the platform's own mark for an account, and never on a post the owner typed.
- **Verified purchase** (Phase 10): `<PurchaseMark>`, the same badge with the words, in ink. On a wall it has
  the card's last row, over a hairline, as a post's date has. **Verified email** (`<EmailMark>`) stands
  there for a proved address without a payment found; never both.

- **Logo**: the lowercase wordmark "papertwig" with a leaf for the dot of the i
  (`<Logo>`), and the Sprout app icon, the i with two leaves on an ink tile
  (`<LogoMark>`, also the favicon), in `@papertwig/ui/marks`. Owner's design; files in
  `docs/design/brand/` (ink and cream wordmark, Sprout, favicon).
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
  `sticker` and `section` (the old marketing look, to be replaced with the landing page).
- Build page-level pieces (flock selector, pricing table, FAQ, demo frame) as
  components when their page is built, from these parts.

## Sign-in

The owner's sign-in design (`docs/design/ui-refresh/signin-v2.html` and
`signin-v2-states.html`, DECISIONS 2026-12-14), in the standard's finish (Phase 10):

- One white card on the stone page (`stone-page`: `--stone`, neutral edges), then the form.
  "Check your inbox" is a state of the same card, which closes around it.
- The card is torn across a big "hello" pressed into the sheet behind it, without ink; it reads
  "sent" once the link goes out (`<TornBand>`, `torn-card.css`; owner's pick, 2026-12-24).
- Corners are 4px (`rounded-sm`) on the card, fields and buttons. No glow under buttons.
- Terms and Privacy are linked in the card's own sentence; the foot of the page has only our
  address. Refunds is not on this page (owner, 2026-12-24).
- Thin guide lines frame the card and run on to the window's edges, with a small cross where
  they meet, ruler ticks and two dashed lines further out on each side (`<GuideLines>`; owner's
  picks, 2026-12-24). Every signed-out page has them.
- The 404 (`<NotFoundPage>`, both hosts) is the same card with "lost" on the sheet: the title,
  the address asked for, what probably happened and one button home (owner's pick, 2026-12-24).
  In the app, someone signed in gets "Go to your dashboard" instead.
- Fields and buttons are 48px tall, 46px on short windows; the main button is ink, green
  (`bg-success`) only for "Link sent".
- Every message sits in one fixed line under the field, so nothing below it moves. Red
  only for errors, green (`--success`) only for success.
- The whole page fits the window: on short windows (`short:`, `tiny:`) the band and the gaps
  get smaller, and an error shrinks the band further.
- Motion: when the page opens, the tear opens and a short ink dash runs out along the lines,
  once. When a link is sent the dash runs out twice and the crosses turn. State changes, one
  shake on an error. Nothing loops.

## Emails

The sign-in email (`docs/design/ui-refresh/signin-email.html`, DECISIONS 2026-12-14) sets
the layout of our emails: a white card on stone, the logo PNG, a bold title, one full-width ink
button, 4px corners on both, quiet grey text, the link in a stone box to paste, and a centred footer with the grey logo, who it was sent to and
`support@papertwig.com`. Tables and inline styles only; colours copied from `theme.css` in
`packages/email`, system fonts, images as PNGs attached inside the email (`cid:`).

## Page checklist (every page must pass)

- [ ] Beside the sign-in page it looks like the same product: paper, corners, type, lines
- [ ] One main action per screen: a flat ink button with 4px corners
- [ ] One tool colour at most, used small; every tool colour comes from `--tool-*` or its scale; no raw hex in components
- [ ] Text contrast at least 4.5:1; focus visible on every control
- [ ] Motion only on hover, tap, sending or a one-time entrance; nothing loops; everything stops for
      reduced motion
- [ ] Works at 390px, 768px and 1440px with no sideways scroll; tap targets 44px
- [ ] No tilt, pills, hard shadows or full-colour sections

## Home page

The order comes from the reference, the look from sign-in: stone page, white cards, thin lines
between the sections. Hero, how it works, the flock (tool selector above the panel it
changes), tool spotlights once a tool is live, pricing, questions, final call to action,
footer with the big wordmark. No marquee (nothing loops). Content rules:

- Customer quotes only when real and permitted. Until then show none (the reference's
  "Sample customer" cards are placeholders).
- Competitor prices only ones you checked yourself, with the date.
- "Start free" goes to sign-up for every tool (see Tool landing pages).

## Tool landing pages

`/forms`, `/feedback`, `/testimonials` share one template driven by a content object,
each with its tool's colour as a small accent: hero, live demo, three benefits, short
comparison, pricing, questions, then "also included". Publish a page only when its tool
works. `/waitlist` is an extra entry page for Pitcher Forms showing the waitlist template.
Their "Start free" links carry the tool, for example `?start=waitlist`, so the person
lands in that tool after sign-in.

## Dashboard

- A fixed-height 240px sidebar in ink (`.ink-panel`; owner's pick, 2026-12-24), the main
  button's black as a surface, with the menus it opens in the same ink. From the top: the
  wordmark (to all projects) and the hide button; the workspace menu, Search (⌘K) and All
  projects; the projects; the responses meter and your name. Your name opens Account, Log out
  and the policy pages. The workspace menu switches first, then lists the open workspace's links.
- Its lines are sign-in's, drawn quietly (`.ink-frame`, `.ink-rule`): one down each side, one
  across above each part, and a small dim cross where they meet.
- Each page draws a top bar framed like the sidebar (owner's pick, 2026-12-24), in 1px
  `border` lines on the stone: one down each side, 10px in, and one across, level with the
  sidebar's first. No crosses here. On the left the title, set like a sidebar row (Inter 600,
  16px; the plant mark on a tool's page, the project's colour square on its Overview) and the
  pages above it as quiet links; on the right the page's actions. The Overview's are plain
  words, no boxes: "View site", "Waitlist". A
  sidebar button shows only while the sidebar is hidden or off-screen.
- In a project its pages are tabs below (Overview, Forms, Feedback, Testimonials, Settings):
  cells in the frame, the tools with their plant marks, Settings with a
  flower shaped like a cog (`SettingsMark`), the open one white. Only the tabs stay
  when the page scrolls. On a phone the row scrolls sideways and keeps the open tab in view.
- Only the main area scrolls; every page sits in one centred column of at most 1120px. Built on
  the shadcn sidebar. Each tool's area sets its `data-tool`.
- Projects in the sidebar: up to five in one list, starred first; past five, Starred and
  Recent (only projects this browser opened) up to five together; All projects has the rest.
  Each has a small square of colour from its id.
- Names: the tabs use plain names (Forms, Feedback, Testimonials, Settings). The
  title uses the page's name: the tool's plant name for a tool, the project's name for its
  Overview, else Project settings, All projects, Settings, Account. It is
  the page's one h1; the body repeats no title (owner, 2026-12-15) and starts with the
  content. Main actions sit at the right of the top bar; under 640px they show their icon
  only, with the label kept for screen readers.
- A project's Overview (owner's pick, 2026-12-24): one frame of five figures, each a cell like
  the tabs above it; the open one is white and joins its chart below. Then the forms with a pale
  bar for each one's share, what waits for the owner, and the latest. No list of tools: the tabs
  show them. Until a form's first visit, three first steps instead of zeros (make a form, publish it,
  wait for a visitor; the first two tick themselves).
- All projects (owner's pick, 2026-12-24): a card per project, three across. Its colour square,
  name and address; the 30-day count with its change; the line from edge to edge, with no axis as
  the count says it; then a paper strip with what waits. New project is a plain tile the same size.
- Forms list (owner's pick, 2026-12-24): one frame, the statuses as cells and the search along its
  top, then a row per form with a small line and its numbers, each named under it, so no visible
  header row. "Live" is not written, as its address says it; Closed and Draft are.
- Charts: hand-drawn SVG, 2px lines, a pale wash under a line shown alone, three grid lines, one scale. The tool's
  blue, `orange-400` for a second part, the waitlist (its bar in the forms list is `orange-100`; two
  blues were too close, and `orange-500` too bright). Every line is its own count
  from zero, never stacked. The legend's buttons show one alone with the other at 20%; one line
  showing has its own past in grey ("Waitlist, 30 days earlier"), two have none. A pointer, a
  touch or the arrow keys read a day. Changes are an arrow and a percentage; a rate's is the
  difference (69% to 72% is 3%).
- Usage meter: white, orange from 70% of the month's limit, red when it is used up.
- Pointer and hover: every enabled button shows the pointer (a base rule in theme.css;
  Tailwind 4 leaves the arrow). Sidebar rows fade their hover fill in over 150ms.
- New form, New waitlist and New project open in the list, not in a dialog (owner's pick,
  2026-12-24): a pale blue (`blue-50`) row at the top of the forms, or a card in the last place
  among the projects. The name is typed straight in at 20px with no box, its address below it; the
  rest of the list fades to 45% until pointed at. The address of the page holds it (`?new=1`), so
  Back closes it, as do Escape and ✕. A new workspace shows the same card alone. No templates in
  Forms for now; "New waitlist" is on Overview and becomes "Waitlist" once the project has one.
- Responsive: as designed from 1280px; 1024 to 1279px tighter; under 1024px the sidebar
  is hidden and opens over the page; under 768px a drawer, 16px padding, table rows as
  stacked cards.
- Build only what a real feature backs; never show sample numbers. A planned feature may
  have a placeholder control that says it is coming (Upgrade, Invite people, New
  workspace; owner, 2026-12-15), never one that pretends to work.
- Lists use the shadcn table on cards. Empty states show the tool's plant and offer the
  main action.
- A form's Build tab (owner's pick, 2026-12-25): three loose sheets on the builder's backdrop, the
  list, the page and the settings, the page in the middle as visitors get it, its words typed straight
  on it. The page's own tools (picture, its place, the logo's corner) stand on the page and show when
  the pointer or a key reaches it, always on touch. Design is a list of parts, each with what it is
  set to, opening its own page; a choice of two or three is joined boxes with small drawings. Tablets
  have a picker above the page and the settings below it; phones a strip of pages and an Edit sheet.
  Undo and redo are in the top bar. Under 1024px the form's tabs are in its ⋯ menu.
- A form's loading screen (owner, 2026-12-26): a sheet of our paper that tears in two across it
  when the form is ready, at least 1.1 seconds, "pitcher forms" on it, or the owner's logo on a
  paid plan. With reduced motion it fades. Settings › General draws it in the sketch.
- A form's Settings (owner's pick, 2026-12-25): the sections are a sidebar cut like the project's
  tabs, the open one white; on a phone a row that scrolls sideways. General is a sketch of the form
  in its own theme, with each setting beside it and a 1px line with a dot to the part it changes.
  A part that is off is drawn faintly; pointing at a setting turns its line and part blue. Notes are
  written out. Switches have 4px corners. With under 1024px of room the sketch comes first and the
  settings follow as a list, without the lines. Pages are one frame, a row each, typed straight in,
  with "Add page" as the last row. Emails is one frame in two sides, "Team"
  and "Visitors", a row per email; one that always goes out says "Always
  on", one a paid plan unlocks has "Upgrade". The thank-you email
  opens under it as an email: From, Replies to, To, Subject, a toolbar and the text, with what fills in
  as grey chips and the fixed footer shown last. Access is one frame in three columns, "Availability",
  "Visitors" and "Embedding". Sides and columns stack when narrow, and a control goes under its note when it
  does not fit beside it. Hidden fields & variables is one frame in two sides, each with its (?) by
  the heading, a one-line example, then a row per field; a hidden field's row makes the link to share.
  Webhooks is this form's "New response" wired to each webhook's box:
  a solid line sends, a dashed one does not; on a phone the boxes hang under it.
- A form's Share tab (owner's pick, 2026-12-25) is Settings' look: Link, Embed and QR code in the
  list on the left. Link and Embed are one frame, a row each, the name on the left. Under the link is its
  preview, one frame in two sides: what is set, and the link's card and the browser tab drawn as
  they will be. QR code is one
  frame in two sides, the code with its download and "Design"; each shape is a tile that shows it.
- A waitlist's Waitlist tab (owner's pick, 2026-12-25) is one frame: a strip with how many, the
  search, "Most friends" or "First come" and CSV; then the people, a row each (place, email, the
  day they joined and "via" whoever invited them, and how many friends they brought when any),
  with the one picked opened on the right. When narrow it opens under its row. 25 a page, with
  "1–25 of 59", Previous and Next at the foot.
- A form's Responses tab (owner's pick, 2026-12-25) is the same frame. The strip has Inbox and Spam
  with their counts, the search, List or Table, and CSV; ticking rows swaps it for what can be done
  with them. List: 340px of rows, and the opened response beside it, each question with its type's
  tile, in two columns when there is room. Table: the person stays put while the questions scroll,
  and a response opens in a side panel. On a phone the list and the opened one take turns, and
  Columns and CSV are icons.
- A form's Logic tab (owner's pick, 2026-12-25): the map on the builder backdrop, the picked question's
  rules and the variables in frames in a 420px panel; under 1024px the panel goes below the map. Forms'
  blue marks the picked card, its lines and the pressed answers. Grey means nobody gets there; a
  problem is red text on its own rule and card.
- A form's Analytics tab (owner's pick, 2026-12-25) is the same frame: the period in the strip, then
  two sides. Left, 300px that stay in view: Visits, Started and Finished, each a number, its change,
  what share it is, and its days as a line to the edges. Right, a row per question, filled pale blue
  (`bg-tool-tint`) as far as the people who saw it, and how many left beside it, on `orange-100`
  where most did. The numbers go on top when narrow.
- A project's Testimonials (owner's picks, 2026-12-26): Testimonials, Collect and Walls as words over a
  line, the current one underlined. The list has a strip of its own: Waiting, Approved and Rejected with
  their counts, the search, Filter, and Cards or List; ticking swaps it for what can be done with them.
  Cards sit straight on the page in columns of uneven height, as on a wall: stars, words, who, where
  from, then Approve and Reject on a foot line. List is one frame: the words in front, the buttons
  beside them. "Add" in the top bar opens each form in a side panel. Collect is one frame: the switch,
  the link, "Saved" and Open on its strip; settings in 400px on the left, and the page as visitors get
  it on the right, staying in view. Writing the thank-you shows the thank-you. Page and preview are the
  same parts (`packages/ui` `collect-page.tsx`). Walls is a frame of rows, each with a small picture of
  the wall in its look; opening one is laid out as Collect is (settings 360px), with the wall drawn from
  the public page's own parts (`packages/ui` `wall/`). With less than 640px of room, the computer
  preview is drawn smaller rather than in one column.
- A project's Feedback (owner's picks, 2026-12-26) has **one bar**, never stacked ones: Ideas and Waiting
  with their counts, Collect, Changelog and Settings as words over a line, and the tags and search at its end.
  Ideas is the board as four columns (Open, Planned, In progress, Shipped), straight on the page: a
  name, its full count and a line, then a card each with the title, one line of details, the votes on
  the tool's tint, the tag and the comments. Eight show, then "Show N more". Drag a card, or use its
  menu. A phone shows one column at a time. Waiting is one frame, a row each, with Approve and Decline.
  Declined is a small link under the board. Collect is laid out as Testimonials' is: the switch, link and
  Open on its strip; settings in 400px on the left; on the right the board, or the button and its
  drawer on a grey site, with the project's own ideas and posts, never made-up ones. Changelog is a frame of
  rows: Draft or the day at the left, then the title, the first words, the tags and how many ideas it
  shipped. A post is written in one frame: title, format buttons with Preview at their end, and the
  text; Tags, Ideas and Address in 300px beside it (under it on a small screen). It lists only the
  ideas picked; "Add idea" searches the board. View, Unpublish and Delete are in the ⋯ menu. Settings is
  one frame, a line for each: its name and a short note in 300px at the left, its control at the right.
  The weekly email's switch saves when pressed. Tags are changed where they stand (press a name, the
  cross, or type a new one); removing one that ideas have asks first. An idea's page is one frame too:
  the idea across the top, then its reply and comments beside who voted (1.7 to 1; under them below
  1024px), 10 a page with a search. Over it: the way back, its status (saves when picked), Merge
  (a search over the board, which asks first) and the ⋯ menu with View on the board and Decline. An
  idea not on the board has Approve and Decline in place of the status.
- A setting the plan lacks has a small "Upgrade" link to Settings › Plan and usage, never a plan's
  name (owner, 2026-12-25); a member, who cannot change the plan, reads "Paid plans". What is not
  built yet says "Coming soon".
- Times on screen are in the reader's own time zone, never UTC (owner, 2026-12-25): `LocalTime`.
  Charts and usage months still count whole UTC days, and CSV files keep UTC and say so.
- An empty field never means a setting (owner, 2026-12-25): "no limit" or "any website" is a switch
  or a choice of its own, and the field opens only once it is needed. A heading is one
  word, not a phrase; a note is there only when the name does not say it all.
- First run: pick a template, edit the title, publish, copy link.

## Public pages and widgets

- Customer logo and one brand colour. Compute a readable text colour for it.
- Large touch targets (44px), Enter to continue in step mode, visible progress.
- Badge is small and quiet. No other advertising.
- The feedback board (owner's pick, 2026-12-26) is a customer's page: their project's name is the
  heading, "Suggest an idea" beside it, then Ideas, Roadmap and Changelog as words over a line. 1040px
  wide on every tab, on the pages' own paper, with 4px corners (`board-look`). Ideas is one frame: a
  single bar (search, tag, order) and a row each, the vote box at the left (an arrow over the number,
  ink once voted), then the title and two lines of details, with the status, tag and comments at the right (under them
  below 1024px). A post has its date and tags at the left of its words (over them below 768px). What a
  vote still needs opens under its row. An idea's page and a post are one frame too; the Roadmap is
  three columns of cards on the page. The drawer on a customer's site has the same frames and rows. The
  Roadmap and Changelog embeds are the same parts on white, with no heading: the site has its own.
- The board's blocks (owner, 2026-12-26; `packages/ui/src/board-page.tsx`), only once added: a 32px logo
  before the name; links in quiet words before the button, under the name on a phone; a banner as one
  white frame with its picture, title, words and link (a button over and under the list, a word with ↗
  beside it, where the frame is 240px, and under the list below 1024px); a footer over a line. The
  owner's colour is on buttons, a voted box, the open tab's line and a banner's link, darkened until it
  reads. In the dashboard a block is added with "+" and removed with "×".
- Testimonial walls (Phase 8 slice 7) take any form theme's look, stars in its button colour. A card: stars (none for a
  post), the words, then photo or initials, name and role or handle; a post adds its
  platform's small mark, the date and "View on X ↗", never the platform's colours or
  layout. Wall: CSS columns, by the wall's own width (one, two from 592px, three from 976px: a
  640px and a 1024px window). Carousel: a snapping
  row that scrolls by touch, keys or Previous and Next, never by itself, no motion with
  reduced motion. Rows (Phase 10): moving, so it has a Stop button, stops under the pointer and with the
  focus, and scrolls by hand with reduced motion. Spotlight: the first across the top, its words 28px, smaller
  past 160 and 400 characters. List: no cards, hairlines between. These three draw a post in our card, never
  the platform's. Single: one centred card. A video (slice 8) comes first: a 16:9 muted
  panel with a round primary play button, "Play video" and "on YouTube", the player in
  its place once pressed, and a quiet "Watch on YouTube ↗" below. No thumbnail.

## Customer docs (docs.papertwig.com)

- Starlight's layout (`apps/docs`): sidebar of sections, "On this page", search. Light
  only: stone page, text ink, links and the current page in
  Pitcher blue (blue-700 text, blue-100 tint), the same tokens as the app
  (`packages/ui/tokens.css`). Inter for text, Bricolage Grotesque for headings.
- Header: the wordmark and a small "Docs" tag. Code blocks wrap on phones.
- Plain words, short pages, one task each. Examples use placeholders (`pitcher-forms`, `acorn-board`, "Sam
  Example", `example.com`), never real customers.
