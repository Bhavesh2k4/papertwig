# Papertwig UI refresh: handoff

These files are design references, not code to paste in.

- `screens/` holds one HTML file per screen. Open them in a browser to see each screen. They contain design-tool markup (`<x-dc>`, `<helmet>`, `<sc-if>`, `{{ … }}`, `class Component extends DCLogic`) that only works inside the design canvas. Rebuild the screens with your own components. Don't copy that markup.
- `brand/` holds the final logo files: the wordmark (ink and cream), the Sprout app icon, the favicon, and the torn-paper 404 illustration.

## Prompt for your coding agent

Paste the block below into your coding agent along with this folder.

---

Refresh the UI of the Papertwig dashboard app (`app`) and the shared pages, using the HTML files in `papertwig-ui/screens/` as the visual reference. Match their layout, spacing, type and colours. Build with our existing stack and components. Do not copy the design-tool markup (`x-dc`, `helmet`, `sc-if`, `{{ }}`, `DCLogic`).

**Screens to implement**
1. `404.html`: shared not-found page for every tool. Use `brand/404-torn.svg` as the illustration. Return a real HTTP 404 status with `noindex`. One button, "Back to home". The "You asked for" box shows the requested URL.
2. `signin.html` and `signin-check-email.html` (replaced on 2026-12-14 by the owner's `signin-v2.html` and `signin-v2-states.html`; see DESIGN.md, Sign-in): magic-link sign-in with Better Auth. Email comes first and Google second. After sending, show the check-your-email state, with "Send it again" and "Use a different email". Use the expiry from our Better Auth config, not a hard-coded "5 minutes". For Google, use the official Google sign-in button and its G logo.
3. `dashboard-home.html`: the app shell (sidebar and top bar) plus the home page. Every app page uses this shell.
4. `settings.html`, `projects.html`, `tool-forms.html`, `tool-forms-empty.html`: inside the shell. Acorn Feedback and Dandelion Testimonials follow the same tool-page pattern (header, filter tabs, table, empty state), with their own columns.

**Design tokens**
- Background cream `#fcfaf3`. Sidebar `#f6f3ea`. Cards white. Borders `#e4dfd2`, row dividers `#ece7db`. Ink `#0b0b0c`. Muted text `#5c5a54` and `#8a867c`. Danger `#b3261e`.
- Tool tints, used only as small tiles behind tool icons: Forms `#e1e5ff`, Feedback `#fff1b8`, Testimonials `#ffdcee`.
- Headings: Bricolage Grotesque 800 with tight tracking (about −0.035em). UI text: Inter 400/500/600. Addresses and links: monospace.
- Radii: 8px for inputs and buttons, 12px for cards. Borders are 1px. No thick outlines, hard shadows or pill inputs inside the app.
- Tool icons and the workspace icon are placeholders. Use my asset files for them.

**Rules**
- Add no helper or explainer text that isn't in the references. If a line isn't in the design, leave it out.
- The tool list must come from data (a tools array), not be hard-coded to three. Adding a tool adds one sidebar row and one row on Home.
- The sidebar is fixed to the viewport height with no scroll of its own. Only the main area scrolls, and the top bar sticks.

**Responsive (the references are desktop only, so build these)**
- ≥1280px: as designed. Main content max-width is about 1080px.
- 1024–1279px: same layout with tighter padding (main area 24px). The search field shrinks to about 220px.
- 768–1023px (tablet): the sidebar collapses to a 64px icon rail. Labels show as tooltips, and the collapse button expands it as an overlay. On Home, "Latest activity" and the right column stack into one column.
- <768px (phone):
  - **Navigation:** the sidebar becomes a drawer, opened from a menu button at the left of the top bar.
  - **Top bar:** project switcher (name only, no address), a search icon button, and an icon-only "New" button.
  - **Page header:** the main padding is 16px and the title is 24px. Primary page buttons drop under the title at full width.
  - **Tables (forms, projects):** each row becomes a stacked card. Show name and status on the first line, key numbers on the second, and the ⋯ menu at the top right. Copy-link lives in the ⋯ menu.
  - **Settings:** each row stacks, with the label above its control. Inputs are full width. Save buttons are full width at the end of each section.
  - **Projects:** the "New project" fields stack, and the address suffix stays visible inside the field.
  - **Sign-in:** a single column with 20px side padding. Inputs and buttons are full width at 48px tall.
  - **404:** the illustration scales to the screen width and the headline uses `clamp(32px, 9vw, 64px)`.
- Tap targets are at least 44×44px on touch screens. Respect `prefers-reduced-motion`. Keep visible focus rings everywhere.

Work one screen at a time, starting with the shell. Show me each screen at 1440px, 834px and 390px wide before moving on.

---

## Form builder (second handoff, 2026-12-12)

The owner's builder mockups, kept here as references in the same way: `builder-question.html`,
`builder-add-question.html`, `builder-ending.html`, `builder-design.html`,
`builder-themes.html`, `settings-general.html`, `settings-emails.html`,
`settings-link-preview.html`, `tablet-builder.html`, `phone-builder.html` and
`phone-builder-editing.html`. The signed-in owner's address in the settings mockups is
replaced with `you@example.com`. What was built from them, and what waits for a later phase
(Design and themes, emails, embed and QR, the badge), is in `docs/DECISIONS.md`
(2026-12-12, builder refresh). The 1080px cap above was dropped: dashboard pages use the
full width (owner).

## Sign-in email (2026-12-14)

`signin-email.html` is the owner's design for the sign-in email. The preview Worker's
address in its example link is replaced with `app.example`. What was built from it is in
`docs/DECISIONS.md` (2026-12-14, sign-in email).
