# Progress

Keep this short. Replace old detail with the current state.

**Current phase:** 10, the UI revamp (`docs/phases/10-ui.md`), item by item as the owner names
them. Phase 9, the pricing check, is merged and in production (#117 to #120; owner deployed on
24 December). Its two slices on sending through Cloudflare moved to Phase 12, slices 6 and 7
(owner, 2026-12-24), and **must be done before launch**: no plan limits emails now, and
Resend's free plan sends 100 a day for all customers together.

**Production** is current: the owner deployed `main` (`a03355a`) on 24 December.

- Secrets: set on the app, pages, jobs and mcp Workers on 23 December (owner asked), and
  checked against each Worker's config; the owner's four live `DODO_ADDON_*` ids (app, jobs) on
  24 December, and the two `CUSTOM_HOSTNAMES_*` values (jobs) the same day, with the
  `papertwig.link` zone set up for customers' domains (fallback active). Not tested: a real
  customer's domain in production.
- `papertwig-mcp` is deployed but switched off, with no address of its own until Phase 12.
- The Dodo keys can read webhooks (owner, 24 December), so the billing check has nothing to
  email about: run by hand with each key, it finds our webhook on, with every event it needs.
- Dodo matches the app in test and live (owner; read from Dodo on 24 December): both plans, the
  extra person on both of them, the extra domain on Pro only, monthly and yearly.

**Preview** deploys itself from `main` and is current (migration 0054).

**Still open from earlier phases** (all wait for the owner):

- 8b: a real Claude and a real ChatGPT on preview. Production's MCP stays off until Phase 12.
- 6b: add and remove one extra seat on preview.
- 6: on preview, a switch down at the renewal, plans while Indian-card payments wait, and
  checkout's policy links; the full test-mode run is Phase 12's.
- 5: webhook redirects to private addresses, and contrast for every theme (Phase 12's checks).

**Local:** `secrets/.env` and `.env.example` are in three parts: local, preview, production
(owner, 2026-12-24). An AI agent's `astro dev` or `astro preview` keeps running in the
background after its command ends and can hold a port `pnpm dev` needs: stop it when done.

**Phase order** (owner, 2026-12-23; DECISIONS): 9 pricing check, 10 UI (a full revamp, item by
item, until the owner says it is done), 11 templates, 12 launch (with the old Phase 9's
checks). Older notes below that say "Phase 9" mean the old one (UI, checks and docs).

## Phase 10: the public board, 2026-12-26 (branch `feedback-board`)

- Built: the board visitors see, picked live: Ideas, an idea's page, Roadmap, Changelog, a post, and
  the drawer on customers' sites. Collect's picture of it follows. No dependency.
- Built: 1040px wide instead of 800; the drawer with 3 shorter posts, so its ideas are seen; the Roadmap
  and the Changelog as embeds, their code in Collect; a Settings line about "Made with papertwig".
- Built: the Page tab: a logo, a colour, links, banners and a footer around the board, each optional
  (DECISIONS). **Migration 0070** (`board.page`) runs at the next deploy.
- Looked at in Chrome at 320, 390 and 1440px. **Not tested:** Safari, Firefox and a real phone.

## Phase 10: Feedback, 2026-12-26 (#133)

- Built: no votes for a customer any more, the owner's own ideas at no votes, and a list of voters
  with pages and a search. Why: DECISIONS. No migration or dependency.
- Built: the Ideas tab as a board of four columns (drag, or a menu), Waiting in its own tab, one bar with
  tags and search, "Add" in a side panel. Looked at in Chrome at 390, 820 and 1440px. **Not tested:**
  dragging in Safari and Firefox (the menu does the same).
- Built: Collect, with the board's switches (they save when pressed), its link, and the button for the
  owner's site, whose words can now be changed (in the code only; the loader could already read them).
  They left Settings, which keeps the weekly email and the tags.
- Built: Changelog, its list (25 a page) and the page a post is written on, with format buttons, and a
  search to add ideas instead of a list of them all. **Not tested:** the format buttons and their undo
  in Safari and Firefox.
- Built: Settings, a line each for the weekly email (saves when pressed) and the tags (changed in place).
- Built: an idea's page, with its status, Merge and a menu over it, comments and voters side by side.
- That is every Feedback screen of the dashboard.
- **Before launch** (pricing review): a limit on emails to voters. There is none today.

## Phase 10: Testimonials, 2026-12-26 (#132, merged)

- Built, picked live by the owner: the list (cards or a row each, 24 a page, "Add" in side panels) and
  Collect (the form's words, questions, theme and logo beside the page itself) and Walls (a list, and a
  wall's settings beside the wall, in any form theme). Why: DECISIONS. **Migrations 0059**
  (`project.collect_page`, `collect_logo`), **0060** (a wall's themes), **0061** (a post's proof), **0062**
  (`post_card_height`) **and 0063** (its check, corrected) run at the next deploy. No dependency.
- Built: a Bluesky post filled in from its link, the Verified mark, and the daily look that takes one off
  the walls when it is gone or changed. Tried with a real post, read, added and looked at again. **Not
  tested:** the hourly run on Cloudflare, and the email sent for real.
- Built: a post on X filled in from its link in the same way, and X's own card for it on walls, with ours
  when X can't be reached. Posts on X typed in before get X's card too. Tried with real posts (short,
  long, with a picture, and one that is gone) on all three layouts, light and dark, embedded and on a
  phone. No migration, dependency or developer account. **Not tested:** the daily look on Cloudflare,
  and whether X answers Cloudflare's servers as it answers this computer.
- Built: Threads, Reddit and LinkedIn posts show the platform's own card on walls as well. Their words are
  still typed in. Two Product Hunt reviews of one product no longer count as the same post. Tried with real
  posts in Chrome, light and dark. **Not tested:** Safari and Firefox, where the cards may still get the
  visitor's sign-in.
- Built: "Verified purchase" with Stripe or Dodo Payments (paid): the key on Collect, the customer's email and its code on the
  form, the mark on the list and walls, the daily look, the email when a key stops working. **Migration 0064**
  (`payment_connection`; four columns on `testimonial`; `email_code` for a project) **and 0065** (Dodo as a provider) run at the next deploy.
  No dependency or new variable. Dodo's reader was
  tried on our own test-mode account (reads only). **Not tested:** a real Stripe account or key, a Dodo key
  that only reads, the check on Cloudflare, and either email sent for real.
- Built: a form response without a 5-star rating can become a testimonial. **Migration 0066** (one check).
- Built: invites by email (paid): the Invites tab, the email and its reminder, the customer's own link, and
  unsubscribing. **Migration 0067** (`testimonial_invite`) runs at the next deploy with 0066. One new setting,
  `INVITE_EMAILS_PER_DAY` (30, in the jobs Worker's config); no secret or dependency. **Not tested:** either
  email sent for real, and the hourly run on Cloudflare.
- Built: several answers of a response can be a testimonial's words; "Verified email" for an address its
  writer proved, from a form's Verify email, Collect or an invite (**migration 0068**: `submission.proved_email`,
  and the check on `testimonial.author_email`); and three wall layouts, Rows, Spotlight and List (**migration
  0069**, one check). No dependency. Responses from before 0068 get no mark.
- Known: a browser draws a platform's card only once it is on screen, so it swaps in as the visitor reaches it. On
  a wall of 21 with 14 posts on X, two cards changed column while scrolling through.
- Built: "Continue with Google" for visitors, beside the codes and links: feedback's votes and comments on
  every plan, Collect's email and a form's Verify email on paid ones. No migration, dependency or new
  setting. **To do before it works anywhere:** add `<BETTER_AUTH_URL>/visitor/google/callback` to each
  environment's Google client (COMMANDS). **Not tested:** choosing a real Google account (the tests go as
  far as Google's page and stand in for its answer), Safari, Firefox, and a real phone.
- Next: the Feedback screens.
- Looked at at 390px and 1440px. `pnpm test` 2,921, `pnpm test:db` 823, the full `pnpm e2e` (242) and
  `pnpm build` passed.

## Phase 10: a form's Build tab, 2026-12-26

- Picked live by the owner and built: the three sheets, words and pictures changed on the page itself,
  a welcome page, the Design panel with saved themes, undo and redo, a full-screen preview, and
  publishing that opens Share. Why: DECISIONS. **Migrations 0057 (`form_theme`) and 0058
  (`email_code`)** run at the next deploy. Six more fonts (REUSE); no other dependency.
- For visitors: every question type gone through ("Other", fewest and most, units, search in long lists,
  letter keys, a drop zone), typo check on emails, a code to verify an email (paid), unfinished answers
  kept for a week (paid), and the loading screen, with the owner's logo on paid plans.
- Now paid: a form's logo and an ending's button. Forms already live with one keep it.
- The privacy page says some forms keep unsent answers in the visitor's own browser.
- Looked at at 390px and 1440px. The code email and the thank-you were sent for real once, through the
  app's own handlers, to the owner, who got both. **Not tested:** how other mail apps show them; every
  theme's contrast on real pictures (Phase 12's checks).
- `pnpm test` 2,727, `pnpm test:db` 780, full `pnpm e2e` 230 passed.
- **Next** (owner, 2026-12-26): Feedback and Testimonials, then Settings, then Phase 11. The owner
  reviews every email we send, later.

## Phase 10: a form's Logic tab, 2026-12-25

- Picked live by the owner: a map of the whole form with "if, else if, else" beside it, "and / or",
  points per answer, calculations and the variables. The old list and question menu are gone. Why:
  DECISIONS. No migration and no dependency.
- Core: `form-reach.ts` (who gets where; checked against every answer on 600 random forms) replaces
  `form-graph.ts`; `form-logic-view.ts` reads and writes a question's rules for the tab.
- Looked at at 390px and 1440px, with 12 questions, Pages, and 100 questions with a score.
- Logic checked end to end afterwards, and fixed: answers over 64 KB were sent as an empty response;
  going on by itself could submit the form; phone rules with spaces and decimal scores missed; a cleared
  number in a calculation became 0; deleting a question widened the rules that used it; "Else" named the
  wrong place; some map lines were faint. `form-reach.test.ts` now also proves, on 600 random forms with
  every answer, that "Never happens" is said of exactly the rules nobody can set off.
- Four gaps closed after the merge, on `logic-gaps`: deleting a variable or hidden field widened the
  rules that checked it; an answer was off for "is not" and "includes all of" too; an empty "only if" on a
  calculation said nothing; and deleting an ending said its rules go, when they move to another ending or
  stay to be fixed. Deleting a variable or hidden field also says when text loses it.
  `delete-words.test.ts` holds what is said to what is done; a browser test drags and zooms the map.
- Changing a question between types with options keeps the options, so its rules still mean the same
  answers. Before, they became "Option 1, Option 2" and old rules pointed at those.

## Phase 10: a form's Analytics tab, 2026-12-25

- Picked live by the owner: visits, starts and finishes beside the form's own questions, each filled as
  far as people got, with where most of them left. The same counts as before. Why: DECISIONS. No
  migration and no dependency.
- Looked at at 390px, 900px and 1440px with 62 days of made-up visits to 21 questions.
- **Not tested:** real visits counted by the hourly job and read here (it runs only when deployed).

## Phase 10: a form's Responses tab, 2026-12-25

- Picked live by the owner: a list with one response opened beside it, or a table with every question
  and a Columns menu. Inbox and Spam show their counts; 25 a page with Previous and Next. Why:
  DECISIONS. No migration and no dependency.
- Looked at at 390px and 1440px with 389 made-up responses, 60 of them to 21 questions.

## Phase 10: a waitlist's Waitlist tab, 2026-12-25

- Picked live by the owner: the people in order with one opened beside them, a search, and who
  invited each. Most friends gets in first, or first come; the "places per friend" number is gone.
  Remove can also take the people someone invited. Top referrers is gone: the list itself is in that
  order. Why: DECISIONS. No migration and no dependency.
- The waitlist and Responses load 25 at a time (50 before); the waitlist has Previous and Next.
- Times across the dashboard are in the reader's own zone, not UTC (`LocalTime`).
- Looked at at 390px and 1440px with 59 made-up people.
- **Not tested:** the jobs Worker putting a real list in the new order while the app runs. The
  ranking, the switch and the job's database work are tested; the browser tests set the places in SQL.

## Phase 10: a form's Share tab, 2026-12-25

- Picked live by the owner: Link, Embed and QR code as sections in Settings' look. A logo can now be
  the whole QR code, and there are two more shapes and designs. Why, and the scan tests: DECISIONS.
  Link preview moved here from Settings (owner). No migration (`qr_style` gains `logoFill`, false when missing) and no dependency.
- Looked at at 390px and 1440px.
- **Not tested:** scanning with an Android phone or from paper, and really sending by WhatsApp or Email.
- `pnpm test` 2,519 passed. Full `pnpm e2e` 219 of 220: the Forms list test failed as it did in CI on
  `main` after #126 (which also skipped that deploy to preview). It expected "2 days ago", which is
  only true after noon UTC; the test is fixed and passed on its own.

## Phase 10: Settings › Link preview and Webhooks, 2026-12-25

- Each picked live by the owner from three. Nothing they do changed, except that Link preview's
  title starts as the form's name. That finishes a form's Settings. Why: DECISIONS. No migration or
  dependency.
- Looked at at 390px and 1440px. New browser test: the live page's title, description, share image
  and favicon are what was set.
- `pnpm test` 2,503 and full `pnpm e2e` 218 passed; `pnpm test:db` 761 before these two, which
  change no query.

## Phase 10: Settings › Hidden fields & variables, 2026-12-25

- Picked live by the owner from three. A hidden field's row makes the link to share; a variable's
  row says where it is used and opens Logic. Why: DECISIONS.
- Each response now keeps its variables (a quiz score), on its page and in the CSV. Migration 0056
  (`submission.variables`, default `{}`), **applied locally only**. No dependency or env variable.
- Looked at at 390px and 1440px.
- `pnpm test` 2,503 (five timed out beside the type check and passed on their own), `pnpm test:db`
  761. Full `pnpm e2e` 216 of 217: `feedback-webhooks` failed once and passed 3 of 3 when run again;
  its message was not kept, so the cause is not known.

## Phase 10: the thank-you email's editor, 2026-12-25

- The owner of a form writes its thank-you: sender's name, who gets replies, subject and text, with
  bold, italic, links and @ for the form's name or an answer. Off at first, Starter and Pro as before. Throwaway
  addresses get none. The public page no longer receives the form's email settings. Why: DECISIONS. New: Tiptap
  (REUSE), about 138 KB compressed, loaded only with this editor. No migration.
- What the plan lacks says "Upgrade" and links to the plans, in Settings and Build (members: "Paid
  plans"). The builder's problems say "page", not "section".
- Overview's notes now read "Forms 230 · Waitlist 311" and "of people who started".
- Looked at at 390px and 1440px, and the email in a browser. **Not tested:** a real send through Resend with
  the new sender name and reply address, and how mail apps show it.
- `pnpm test` 2,500, `pnpm test:db` 760, full `pnpm e2e` 216 passed. The run before it had 215: "Use a
  different email" on sign-in came back with the address empty once; cause not known.

## Phase 10: a form's Settings › Access, 2026-12-25

- Picked live by the owner from three: when, who and where. Then, on their notes, no
  empty field stands for a setting any more. Nothing the settings do changed. "Verify
  email" said "Coming soon" until the Build tab built it. The daily summary now goes to
  members too, and Emails' sides are "Team" and "Visitors". Why: DECISIONS. No migration or dependency.
- Looked at at 390px and 1440px.
- `pnpm test` 2,481. Full `pnpm e2e` 215 of 216: in one webhooks test, creating the project took 5.05 s
  on the local server, just past the 5 s the test waits. It passed 5 of 5 when run again.

## Phase 10: a form's Settings › Emails and Pages, 2026-12-25

- Emails picked live by the owner from three: the team's and the visitors', now also listing
  the daily summary and a waitlist's confirmation, which always go out. Nothing about what is sent
  changed. The Pages box is one compact list, and new pages are called "Page 1". Why: DECISIONS.
  No migration or dependency.
- Looked at at 390px and 1440px.
- `pnpm test` 2,480, full `pnpm e2e` 215 passed.

## Phase 10: a form's Settings › General, 2026-12-25

- Picked live by the owner from three: a sketch of the form with each setting joined to its part.
  Anonymous is now a real switch, Loading screen only remembers the choice, and the privacy notice
  link moved inside the form. Why: DECISIONS. No migration or dependency.
- Fixed on the way, older than this slice: on a phone "Publish changes" made the whole builder
  wider than the screen.
- Looked at at 390px, 1280px and 1440px. Settings' other sections keep their old look inside the
  new sidebar.
- `pnpm test` 2,480, full `pnpm e2e` 213 passed.

## Phase 10: All projects, the Forms list and creating in them, 2026-12-24

- Both picked live by the owner, each from three: a card per project with its last 30 days, and a
  row per form with the same line, how many finished and the newest response. New form, New waitlist
  and New project then lost their dialogs: they open as a row or card in those lists. Why: DECISIONS.
  No schema change or dependency.
- Looked at with made-up rows in a local test account, at 390px and 1440px. Not looked at: a card
  with its own active domain, and a Closed form's row.
- Known: a form's all-time count is not shown anywhere now.
- `pnpm test` 2,476, `pnpm test:db` 759, full `pnpm e2e` 210 passed.

## Phase 10: a project's Overview, 2026-12-24

- Picked live by the owner in two rounds: five figures with a chart (7, 30 or 90 days beside the
  days before), forms compared, what waits, the latest; first steps until a form's first visit.
  Why, and what "Responses" counts: DECISIONS and HOW-IT-WORKS. No schema change or dependency.
- Looked at with made-up rows in a local test account, at 390px and 1440px. Not looked at with
  real data; there is none locally.
- Fixed on the way, older than this slice (owner): "Post comment" on a Feedback idea's page and
  "Send testimonial", clicked before the page's script had loaded, reloaded the page, lost what was
  typed and put it in the address. Both buttons are now off until the script runs, as on a
  published form.
- `pnpm test` 2,472, `pnpm test:db` 758, full `pnpm e2e` 206 passed; every app builds.
- `held-back.spec.ts` looked for the old Overview's "1 closed · 0 drafts"; it now checks the "forms
  are closed" banner there.

## Phase 10: dashboard sidebar, top bar and menus, 2026-12-24

- Picked live by the owner, in rounds: the ink sidebar with sign-in's lines, the framed top bar
  with a project's pages as tabs, and its quiet title row. The workspace and account menus are in
  the same ink. Why and what was turned down: DECISIONS. The screens inside are untouched.
- Known: "View site" opens the project's bare address, which still shows the "Papertwig pages"
  placeholder (Phase 11, slice 1). A click on a menu before the page's script has loaded does nothing.
- One waitlist per project, kept by the database (migration 0055), and the Overview's "Waitlist"
  button. The migration stops with an error if a project already has two; the owner does not
  think any has on preview or production, but neither was checked.
- Full `pnpm e2e`: 205 passed. `pnpm test` 2,464, `pnpm test:db` 754; every app builds.

## Phase 10: shared parts, slice 3 (cards and panels), 2026-12-24

- Lists, menus, dialogs, the side sheet and toasts share the torn card's soft shadow
  (`shadow-float`). Dialogs lost the thick ink line and grey footer. Titles of dialogs, cards,
  sheets and empty states are set as on sign-in. Error boxes have sign-in's pale red.
- Empty states have a thin solid edge, not a dashed one.
- Checked: lists and calendars opened from a customer's form look the same as before.
- Full `pnpm e2e`: 203 passed, 1 failed (`feedback.spec.ts`, posting a comment), then 2 of 2 on
  a rerun. It clicked Send before the page's script had loaded, so the browser submitted the form
  itself: nothing was posted and the comment's text went into the address. Not fixed; a visitor
  on a slow connection could meet it.

## Phase 10: shared parts, slice 2 (buttons and fields), 2026-12-24

- Buttons, badges, fields, checkboxes, switches and tabs have sign-in's flat 1px edges and its
  focus: a 2px ink outline 3px away, or a heavier ink edge on a field. A wrong field has one
  solid red edge. Sizes did not change.
- The differences are variables in `tokens.css`; two utilities in `theme.css` use them
  (`focus-control`, `field-focus`). `field-hover` works only under the app's `data-look`.
- Checked: every control on `/dev/form`, a form, a themed form, a board and sign-in has the same
  computed style as before at rest, hovered, focused, pressed and in error, and their pictures
  are pixel-identical at 390 and 1440px. Every Tab stop on `/dev/ui` shows its focus.

## Phase 10: shared parts, slice 1 (paper and corners), 2026-12-24

- The whole app is on sign-in's stone paper with neutral edges and 4px corners. Plan and next
  slices (buttons and fields; cards and panels): `docs/phases/10-ui.md`.
- Customers' pages did not change: a form, a themed form, board, idea, roadmap, changelog and two
  walls are pixel-identical before and after, at 390px and 1440px. So are sign-in and the 404.
- The contrast test now checks both looks.

## Phase 10: sign-in fixes and guide lines, 2026-12-24

- From a design review of `/sign-in` (DECISIONS): keyboard focus shows on the buttons; a likely
  typo is asked about once; past the link limit the page says "Try again in N min"; an expired
  link fills in the last address; a second link brings up the support address; an AI app is
  named and its request survives a reload. Thin guide lines replace the dot grid. The card is the
  owner's pick of six: torn across a pressed "hello", 4px corners, no Refunds link.
- Browser tests run for every spec this touched (sign-in, 404, forms, feedback, members, legal,
  MCP); the full `pnpm e2e` is still to run before the pull request. Untested: naming the AI app
  with a real signed request, a real screen reader, a real phone.
- The last design review's open points are in `apps/app/.impeccable/` and
  `packages/ui/.impeccable/` (not in git); the owner took only the dashboard 404 from it.
- **Everything else now follows the sign-in look** (DESIGN.md, "The standard"): dashboard,
  marketing, docs site, emails, one slice at a time.
- The 404 on both hosts is the same card with "lost" (owner's pick of four), in plain words.
  In the app, someone signed in gets "Go to your dashboard".

## Phase 9 slice 5: what a limit held back comes back, and simpler limits, 2026-12-24

- **Limits** (owner; DECISIONS): Pro includes 25,000 responses; no plan limits emails; the email
  on every response is paid; 20 workspaces an account on every plan. The plan cards show nine
  rows; the rest is on the new `/fair-use` page.
- **Past the month's responses:** the form stays open. Free and Starter lock the extra ones until
  an upgrade; Pro shows them with a warning and "Contact us for custom pricing". Forms close at
  5,000 locked, 25,000 locked, or on Pro 50,000 extra in the month. The owner gets an email at
  80%, at 100% and when the forms close. Rules: PRODUCT "Past a limit"; how: ARCHITECTURE "What
  a limit held back".
- After #119 (owner): the email on every response stops past the plan's responses for the month.
  Only Pro changes, at 25,000. Tested: check, typecheck, `pnpm test` (2,363), `pnpm test:db`
  (753), build, and the browser tests for response emails, limits and the fair use page.
- **Confirming:** opening the emailed link is all, with no button. A vote's link can be opened
  again for 7 days.
- An unlocked signup gets its confirmation email, two an hour for all customers until slice 7.
  Past the testimonial limit the form stays open and keeps up to 1,000 hidden.
- Webhooks counts the whole account. We get one email a month about an account past three times
  its views.
- Migrations 0053 (adds) and 0054 (drops `voter.held_at`, which 0053 added and nothing released
  uses). One new setting, `HELD_EMAILS_PER_HOUR` (2, in the jobs Worker's config). No new secret
  or dependency.
- Tested: `pnpm check`, `pnpm typecheck`, `pnpm test` (2,362), `pnpm test:db` (752) and
  `pnpm build` pass. Full `pnpm e2e`: 199 of 201; one of the other two expected a sentence about
  emails left, now gone (test corrected), the other timed out opening a menu while the servers
  started. Both pass on a rerun. `/pricing`, `/fair-use`, the Plan page and the screens past a
  limit looked at in 390px and 1440px.
- Not tested: a real upgrade paid through Dodo unlocking responses (Phase 9 file, slice 5), the
  new emails arriving in an inbox, and the whole jobs Worker running with these rules (its parts
  have tests of their own).
- Known: votes and comments have only the bot check, tries per minute and one link every 10
  minutes against someone sending confirmations to strangers. Hundreds of locked signups at once
  may pass the Workers Free plan's 10 ms a run (measured: ARCHITECTURE).
- To drop in a later migration, unused now: `board.digest_stopped_at`,
  `changelog_post.notice_stopped_at`.

## Phase 9 slice 3: the new prices and limits, 2026-12-23

- In the code: `plans.ts` has the approved numbers, and the pricing and Plan pages show them,
  now with workspaces, people and what one more costs. Prices: Starter $12 or $120 a year, Pro
  $29 or $290, an extra person $3 or $25.
- On every plan now: form passwords, QR code design, an email on every response. Free has one
  webhook. The locks were taken out of the builder, the server actions, the public form, the
  jobs Worker and the Webhooks page.
- Docs: PRODUCT.md "Plans", HOW-IT-WORKS, ARCHITECTURE, COMMANDS, the customer docs' webhook
  page, the phase file (slices 4 to 7) and Phase 12's launch list.
- No migration, no new variable, no new dependency.
- Tested: `pnpm check`, `pnpm typecheck`, `pnpm test` 2,329, `pnpm test:db` 718, `pnpm build`
  and the full `pnpm e2e` 196, all passed. They cover the approved numbers and the paid
  features (`entitlements.test.ts`), the comparison's rows (`plan-compare.test.ts`), one, three
  and five webhooks with the next one refused, two at once included (`webhook.db.test.ts`), a
  webhook and an owner's email but no thank-you for a response on Free, and nothing for spam
  (`submit.test.ts`). In the browser, all on a Free account: a password, a QR design, an email
  on every response and one webhook. Looked at 390px and 1440px: pricing, Plan, Webhooks,
  Share.
- `papertwig-mcp`'s first production upload, switched off: `/mcp` and its metadata answer 503,
  its four values are set, and production's app, pricing page and docs still answer 200. (One
  metadata request got Cloudflare's error 1104 seconds after the upload; the next eight were
  right.)
- Dodo charges the same prices, test and live (24 December).
- Not tested: a Free account's webhook reaching a real server (Phase 12).
- Seen, not fixed: `builder/plan-badge.tsx` has been unused since before this slice; the bare
  `papertwig.link` has no DNS record, so it opens nothing (projects' addresses on it work).

## Phase 9 slices 1 and 2: prices, limits and unit costs, 2026-12-23

- `docs/research/microeconomics.md` (removed by the owner on 2026-12-24, with
  `limits-and-costs.md`; both are in git's history): 29 rivals' prices (each vendor's page read that day);
  what every paid service costs us; an account, and 1 to 10,000 users, at four levels of use
  on Resend and on Cloudflare's email; whether we need a free plan; every limit and paid
  feature classed as a hard cost, a value gate or friction. `limits-and-costs.md` points to it.
- Approved (owner, 2026-12-23): Starter $12, Pro $29, an extra person $3, 250 emails on Free
  (not the 500 first proposed), and the rest of the table in its section 10.
- Email service: Cloudflare's (owner, 2026-12-23; earlier that day, Amazon SES). Slices 4 and 7.
- Corrected the same day: Resend sells bigger plans ($35 for 100,000), so its cost above about
  66,000 emails a month was overstated.
- Found (its section 9, "Needs code"): an upgrade doesn't bring back hidden responses or held
  confirmations; the testimonial form closes at the limit; the email pack is never sold. Now
  slices 5 and 6.
- Documents only. No migration, no new variable, no new dependency.
- Measured: bytes per row and database time, in a throwaway local database (dropped).
- Assumed, not measured: how much people use (no customers yet), the size of a log line,
  Neon's speed. Not confirmed: whether Dodo's fee is taken on the total with tax, and
  Cloudflare's daily email limit.

## Phase 8b exit gate, part 1: the security review, 2026-12-23

- Reviewed the whole phase by hand (DECISIONS "Phase 8b exit gate"). One gap fixed: a
  token's scopes count only as far as the connection grants them now (platform
  `protectMcp`, db `connectionScopes`). The rest recorded there.
- Each MCP request's log line names the AI app, its protocol and whether it declares
  elicitation (`apps/mcp/src/request.ts`).
- Preview was current (#114 deployed, migration 0052, smoke check). vinext advisories:
  none new.
- No migration, no new variable, no new dependency.
- Tested: `pnpm test` 2,327 (`mcp-token.test.ts`: an old token gets only the connection's
  scopes now, and is refused without the required one; `worker.test.ts`: the app's name,
  version, protocol and elicitation from `initialize` and from `_meta`, capped and plain,
  nothing for a call without them), `pnpm test:db` 718 (`connectionScopes`), full
  `pnpm e2e` 196, all passed.
- Next, on preview once this merges: a real Claude and a real ChatGPT (draft, publish
  after the confirm, read responses), the off switch.

## Phase 8b slice 6: the audit, docs and policies, 2026-12-23

- Each change a write or publish tool makes is recorded once it succeeds
  (`apps/mcp/src/audit.ts`, db `recordMcpAction`, table `mcp_action`, migration 0052): the
  person, app, workspace, tool and ids or numbers only; kept 90 days. Account › Connected AI
  apps shows each app's last 10 (db `mcp.ts` `recentMcpActions`, core `mcpActionText`).
- Docs site: `ai-apps` (connecting Claude, ChatGPT and Cursor, the permissions, the
  confirmation, what it can't do, the audit, your data), linked from the docs index and
  Account's empty state (core `DOCS_LINKS.aiApps`).
- Privacy policy: what we keep for a connected app, an "AI apps you connect" section, and
  90 days under retention; the legal pages' date is now 23 December 2026.
- The consent screen's `write` and `publish` wording now matches slice 5's tools.
- No new variable, no new dependency.
- Tested: `pnpm test` (`mcpActionText`; `recorder` logs a failed record with ids only and
  doesn't throw), `pnpm test:db` (`mcp-action.db.test.ts`: the list by person and app, newest
  first, the limit; the 90-day cleanup; a workspace the person left drops out; isolation.
  The draft and publish tools each record one row with ids only; previews, refusals, bad
  codes and reads record none), e2e (`mcp-connect.spec.ts`: an app with `write` saves a form
  draft through the MCP Worker, and Account shows it under that app). Full `pnpm e2e`: 195
  passed, 1 timed out (a feedback comment page, as in slice 4's run); `pnpm e2e:quick` of
  `feedback`, `mcp-connect` and `legal`: 23 passed.
- Not tested: connecting a real Cursor; the docs' Claude and ChatGPT steps against the real
  apps (exit gate).

## Phase 8b slice 5: the publish tools, 2026-12-23

- `apps/mcp/src/tools/publish.ts` (`publish` scope): `publish_form` (by revision; a draft
  that can't be published lists its problems and gets no code), `set_idea_status` (ideas
  on the board only), `tag_testimonials` (add or remove, up to 100). Each answers first
  with a preview and a code (`apps/mcp/src/confirm.ts`); the same arguments with the code
  make the change, through the dashboard's repositories, and queue its outbox jobs.
- db: table `mcp_confirmation` (migration 0051) and `@papertwig/db/mcp-confirm`;
  `removeTestimonialTag` and `chosenTestimonials` in `testimonial-decide.ts`.
- MCP Worker: `OUTBOX_KEY` secret and the outbox `QUEUE` producer binding. No new
  variable: `OUTBOX_KEY` is already in `secrets/.env` and CI (same value as the other
  Workers). No new dependency.
- Tested: `pnpm test` (`canonical`), `pnpm test:db` (`mcp-confirm.db.test.ts`: once only;
  refused for another person, app, tool, arguments, a wrong or expired code, none of which
  spends it; only the hash kept; cleanup; isolation. `removeTestimonialTag`.
  `publish.db.test.ts` through the Worker: the `publish` 403; a preview changes nothing; a
  used code, another tool's, one for other arguments, a made-up one, and one from A in B
  refused; publishing makes version 1 and queues its job; an unpublishable draft gets no
  code; a stale revision; ideas waiting or declined refused; tags added and removed, the
  10-tag cap; B's form, idea and project not found from A; `tools.db.test.ts` covers the
  three new tools against an unticked workspace). Full `pnpm e2e`: 195 passed.
- Not tested: a real Claude or ChatGPT showing the preview and confirming (exit gate); no
  e2e for the publish tools (the e2e consent grants `read` only).

## Phase 8b slice 4: the draft tools, 2026-12-23

- `apps/mcp/src/tools/drafts.ts` (`write` scope): `create_form_draft`, `update_form_draft`
  (by revision; `get_form` now returns it), `create_changelog_draft`,
  `update_changelog_draft` (drafts only); and `get_changelog_post` (read, the whole body).
  Drafts go through the builder's `SaveDraftInput`; a refused one gets the builder's own
  problems (core `refusedDraftProblems`, now shared with the builder's save action);
  `blocksPublishing` comes from `publishProblems` with the workspace's plan.
- db `updatePostDraft`: refuses a published post, queues nothing. `tag_testimonials` moved to
  slice 5; recording writes to slice 6 (DECISIONS).
- Test setup: `mcpTestDatabase` in `@papertwig/db/test-database` (the seeded owner and
  app) and `apps/mcp/src/db-harness.ts` (calls through the whole Worker), shared by the
  MCP Worker's two database tests.
- No migration, no new dependency, no new variable.
- Tested: `pnpm test` (`refusedDraftProblems`), `pnpm test:db` (`drafts.db.test.ts`: the
  `write` 403; template and own drafts; a refused draft lists the builder's problems and
  saves nothing; revision conflict; the live form unchanged after a draft update; changelog
  drafts, partial edits, a published post refused, no board; B's form, project and post not
  found from A; no outbox row from any draft tool; `tools.db.test.ts` now checks every
  tool `tools/list` names against an unticked workspace; `updatePostDraft`). Full
  `pnpm e2e`: 192 passed, 3 timed out (Analytics autosave, sign-in focus, a feedback comment
  page) in a slow run; those three specs again with `pnpm e2e:quick`: 35 passed.
- Not tested: a real Claude or ChatGPT asking for `write` and saving a draft (preview gets
  this slice when it merges: Deploy runs after CI on main); no e2e for the draft tools (the
  e2e consent grants `read` only).

## Phase 8b slice 3: the read tools, 2026-12-23

- `apps/mcp/src/tools/` (forms.ts, boards.ts): `list_projects`, `list_forms`, `get_form`,
  `get_form_stats`, `list_responses` and `list_waitlist_members` (both `responses`),
  `get_waitlist_summary`, `list_ideas`, `get_idea` (new in the plan), `get_roadmap`,
  `list_changelog_posts`, `list_testimonials`. Each reads through the existing repository
  functions with the resolved workspace; `shape.ts` wraps visitors' words as visitor content
  and leaves out personal data without `responses`. New repository function:
  `responseFileNames` (db `submission.ts`).
- No migration, no new dependency, no new variable.
- Tested: `pnpm test` (`shape.test.ts`), `pnpm test:db` (`apps/mcp/src/tools.db.test.ts`,
  now in `vitest.db.config.ts`: every tool through the whole Worker on a real database with
  only the token check stood in; with `read` alone no visitor email or name and no visitor
  text outside the envelope; the two `responses` tools answer 403 asking for it; authors,
  voters and pending testimonial authors only with `responses`; paging, search, the
  changelog cap, the roadmap; every tool refuses an unticked workspace and finds nothing of
  workspace B from A; `responseFileNames`), and `e2e/mcp-connect.spec.ts` calls
  `list_projects` with a real token (full `pnpm e2e`: 195 passed).
- Not tested: a real Claude or ChatGPT calling the tools (preview still runs slice 2's
  code).

## Phase 8b slice 2: the MCP Worker, 2026-12-23

- `apps/mcp` (`papertwig-mcp`, :5177 in dev, :4303 for e2e): protected-resource metadata,
  the off switch, the token and connection check, then per tool call the workspace and the
  limits, then the SDK. `list_workspaces`; `workspaceTool` for the tools slices 3 to 5 add.
- Limits: `mcpCallsPerMinute` and `mcpCallsPerDay` in `plans.ts` (Starter 30 and 1,000, Pro
  60 and 5,000); minute at the edge per plan, day in `mcp_call_daily` (migration 0050).
- Visitor-content envelope in core `mcp.ts`; `withLazyDb` in platform.
- New variables, MCP Worker only: `APP_URL`, `MCP_URL`, `MCP_SWITCH` (`pnpm dev` sets all
  three; `secrets/.env` and CI for the local build; cf for deployed Workers). `MCP_URL` in
  `secrets/.env` is now `http://localhost:4303`.
- Tested: `pnpm test` (the Worker through the real SDK in both protocol eras: metadata,
  off switch, 405 and 404, `list_workspaces`, the scope challenge, the acceptance table for
  a workspace tool (not ticked, left, owner on Free, several ticked), 429 per minute and per
  day with nothing run, batches, 413, logs without arguments or tokens, `listen` refused;
  limits and config; the envelope), `pnpm test:db` (`takeDailyCall` at its limit, per day,
  and 10 calls at once with a limit of 5; the owner id; `tickedWorkspaces`), and
  `e2e/mcp-connect.spec.ts` against the built Worker (401 with the metadata and scopes,
  `list_workspaces` with a real token, 401 after Disconnect).
- On preview (`papertwig-mcp-preview`, deployed from the branch with its three values,
  owner approved): metadata 200, no token and a forged token 401 with the challenge, GET
  405. The forged token first answered 500: the key fetch hit Cloudflare's same-zone block
  (1042), fixed with `global_fetch_strictly_public`.
- Not tested: the rate-limit bindings at Cloudflare's edge (stand-ins in unit tests), a
  real Claude or ChatGPT with a real token (next: connect them to the preview Worker),
  production's zone.

## Phase 8b slice 1: AI app sign-in and the workspace ticks, 2026-12-23

- Better Auth 1.7.31 with `jwt()`, `mcp()` and `cimd()` in the app; their tables and
  `mcp_connection_workspace` in migration 0049; `mcp` is a Starter and Pro feature.
- An AI app's request goes through our sign-in (email link or Google) to `/connect`: the
  app's host large, what it may do, workspace ticks (Free-owned ones off). Account ›
  Connected AI apps lists each app, changes its ticks and disconnects it.
- New variable: `MCP_URL`, app Worker only (`pnpm dev` sets it; `secrets/.env` for the
  local build; cf for deployed Workers).
- Tested: `pnpm test` (core allowlist and query helpers, the allowlisted fetch, the token
  check's 401s and 403), `pnpm test:db` (`mcp.db.test.ts`: ticks, workspace A never
  reaching B, leaving or Free stopping it, disconnect; `auth-mcp.db.test.ts`: an
  off-allowlist host is never fetched or registered, a redirect is not followed), and
  `e2e/mcp-connect.spec.ts` in Chromium (magic link to consent to code to tokens, Account
  changes, disconnect kills the refresh token and the access token; Free and Deny; a
  forged request).
- Not tested: Google continuing the request (needs Google; the form carries it and Better
  Auth keeps it, untested end to end); a real Claude or ChatGPT against this app (needs
  the slice 2 Worker on preview).

## Phase 8b slice 0: the MCP spike, 2026-12-23

- `spikes/04-mcp` (README has the evidence; DECISIONS "Phase 8b slice 0"): Better Auth
  `mcp()` and `cimd()` with our client host allowlist, and the MCP SDK v2 stateless, both
  run on Workers. No fallback needed. vinext advisories checked: none new.
- Claude (claude.ai) connected for real through a local tunnel: CIMD, workspace picker,
  consent, a tool call, protocol 2026-07-28.
- ChatGPT not connected: chatgpt.com refuses the local Workers runtime's fetch of its
  client document (403). A Worker deployed once to workers.dev (owner approved; deleted
  the same day) got it, so ChatGPT is tested on preview in slice 1 or 2.
- For slices 1 and 2 (README "Findings"): revoking must also revoke refresh tokens;
  announce `read offline_access` in the 401 (ChatGPT asked for `read` only); Better
  Auth's background resource seeding outlives a per-request pool; Claude opens
  `subscriptions/listen`; Better Auth 1.7.31 is out (app on 1.7.29).
- New spike-only variables (`secrets/.env`, names in `.env.example`; remove at the phase's
  exit gate): `SPIKE_MCP_DATABASE_URL` (auth and MCP spike Workers),
  `SPIKE_MCP_AUTH_SECRET` (auth spike Worker), `SPIKE_MCP_AUTH_URL` and
  `SPIKE_MCP_SERVER_URL` (both). Nothing set with cf. No dependencies added to the repo
  (spike installs only). `cloudflared` installed with Homebrew (owner approved).
- Tested: spike typecheck and build; `smoke.mjs` 34 checks and `--slow` expiry, all
  passed; Claude by hand. Not tested: ChatGPT and Cursor connecting; a token for another
  audience (could not obtain one); the SDK without `nodejs_compat`.

## Phase 8 exit gate, 2026-12-23

- The gate (owner): a security review of what visitors reach, members in the tenant
  tests, embeds unchanged, a green full e2e. All met; evidence in the phase file and
  DECISIONS "Phase 8 exit gate". vinext advisories checked: none new.
- Three gaps fixed (owner):
  - A project rename rebuilds its walls and board at once (db `renameProject`).
  - A wall's photo is served from the wall's copy at `/files/testimonial/<wall>/<id>`,
    `max-age=300`, so an unapproved one goes within about six minutes; no Postgres
    query. The copy is version 2 (ids, each card's photo type); old copies rebuild on
    their next view. The old photo address is gone.
  - Wall views are counted as forms' (Analytics Engine, a fifth blob for the type, the
    hourly rollup into `stats_daily` type `wall`), never the owner's ("Open the wall" is
    a signed link now), none for a locked wall; in the plan's month. The walls list shows
    30 days, a wall's page 7 and 30.
- Migration 0048 (`stats_daily`'s `wall` type), applied locally only. No new variables,
  secrets, bindings or dependencies.
- `changelog.spec.ts`: its wrong token no longer matches the real one 1 time in 64.
- Moved to Phase 9: board and changelog views; production's jobs Worker secrets and
  deploy (still before about 28 December for the database sleep fix).
- Tested: unit 2,211 (core `form-events.test.ts`: the wall body, the data point's type,
  old points as forms, wall rows apart; pages `files.test.ts`, `events.test.ts`; jobs
  `stats-rollup.test.ts`; `owner-only.test.ts` names the open route), db 596
  (`wall-stats.db.test.ts`: rows only for a real wall in its workspace, 7 and 30 days, the
  month, deleted with the wall and project, A/B; the rename test), full e2e 192, all
  passed (`testimonial-wall.spec.ts`: the photo from the copy, cache 300, gone once
  rejected, the old address 404, one view, the owner's link and cookie, the counts;
  `embed.spec.ts`: a form, a wall and the launcher on one page; `members.spec.ts`: another
  workspace's queue, walls, wall, open link and photo link are 404), check, typecheck,
  build, screenshots at 390 and 1440px (walls list, a wall's Views). Not tested: preview,
  a real Analytics Engine rollup of wall views (Phase 9 check).

## Phase 8 slice 8: a YouTube or Loom video, 2026-12-23

- The collection form and the owner's **Add a testimonial by hand** take an optional
  **Video link**: YouTube (watch, `youtu.be`, Shorts, live, embed) or Loom (share, embed).
  Another site, a lookalike host, a playlist or a channel is refused beside the field.
  Only the provider and id are kept. The consent wording names the video.
- The queue shows **Video on YouTube ↗** to watch before approving. A wall card shows a
  panel, **Play video on YouTube**; pressing it frames the player (YouTube's
  privacy-enhanced host or Loom's embed, sandboxed, started and focused), with **Watch on
  YouTube ↗** below. Nothing is asked of YouTube or Loom before the press. The loader's
  wall frame passes autoplay and full screen down.
- Core `testimonial-video.ts`, pages `wall-video.tsx`, app `VideoSource`. Migration 0047
  (`video_provider`, `video_id` and their checks), applied locally only. No new
  variables, secrets, bindings or dependencies. Loader 2.3 KB gzipped.
- Tested: unit 2,199 (`testimonial-video.test.ts`: every link form, lookalikes, http,
  credentials, ports, playlists, channels, bad ids, the addresses built, the field;
  the submit and add routes keep the id alone and refuse another site), db 591
  (`testimonial-video.db.test.ts`: stored from the form and the add, in the queue, on a
  wall only once approved, the table's checks), full e2e 190 (189 in the full run;
  `shell.spec.ts`'s focus walk failed again, as in slice 7's run: its 20 presses ran out
  when focus started partway down the page, so it now allows 60, and passes)
  (`testimonial-video.spec.ts`: Vimeo refused, a `youtu.be` link with tracking kept as
  the id, the queue's link, approved onto a wall, no request to YouTube or Loom until
  play by keyboard, then the nocookie player sandboxed and focused; a Loom link by hand,
  a lookalike refused; `testimonial-wall.spec.ts`: the frame's `allow`), build,
  screenshots at 390 and 1440px (form, add, queue, wall before play; both real players
  playing on a hosted wall, by hand with the network on). Not tested: preview, real
  playback inside an embedded wall.

## Phase 8 slice 7: walls and widgets, 2026-12-23

- Project › Testimonials › **Walls**: up to 20 a project. Each has a name, an address
  (`/testimonials/<wall>` on the project's host), a layout (Wall, Carousel, Single
  testimonial), a look (plain or a form theme), which testimonials (all approved, by tag
  or rating, or up to 100 picked by hand) and the sites that may embed it. Its page has
  **Open the wall**, the embed snippet and the link with copy buttons, and **Delete
  wall…**.
- Visitors: the hosted wall with one `Product` JSON-LD (rated cards only), the embed
  `/embed/testimonials/<wall>` framed by the wall's sites, `w.js` reading
  `data-papertwig-wall`. Cards: stars, words, photo (`/files/testimonial/<id>`, approved
  only, cached an hour) or initials, name, role or handle, a post's mark, date and "View
  on X ↗". Carousel: Previous and Next, keys and touch, no autoplay. Locked and empty
  states. Views not counted (Phase 9).
- A KV copy per wall (`wall/<project>/<wall>`), rebuilt as the board's (`wall.snapshot`,
  `wall.delete`). Approving, unapproving, deleting or retagging an approved testimonial
  rebuilds the project's walls, so the decide functions now take the seal key and run in
  one transaction.
- Core `testimonial-wall.ts`, db `testimonial-wall.ts` and `wall-build.ts`, platform
  `readWall`/`writeWall`/`deleteWalls`, jobs handlers, pages `app/testimonials/`,
  `app/embed/testimonials/`, `app/files/testimonial/`, `lib/wall*.ts`, app
  `testimonials/walls/` and `testimonials-nav.tsx`, ui `themeStyleOf`. Migration 0046
  (`testimonial_wall`), applied locally only. No new variables, secrets, bindings or
  dependencies. Loader 2.3 KB gzipped.
- Tested: unit 2,189 (`testimonial-wall.test.ts`: the settings, filter and hand rules,
  looks, frame ancestors, the snippet, review markup rated only and escaped; pages
  `wall.test.ts`, `embed-policy.test.ts`, `files.test.ts`: the public photo; jobs; nav),
  db 587 (`testimonial-wall.db.test.ts`: create, slug taken, the 21st wall even two at
  once, moves and deletes removing copies, the table's checks, approved only with no
  private fields, filter, hand, single, locked, rebuild triggers and their absence,
  project, workspace and account changes, the public photo, A/B isolation), full e2e
  188 (186 in the full run; `changelog.spec.ts`'s unsubscribe and `shell.spec.ts`'s focus
  order failed and passed on a re-run: the first is an old 1-in-64 flake, its "bad" token
  is the real one when that starts with `x`) (`testimonial-wall.spec.ts`: a wall made,
  hosted with JSON-LD, filtered, listed and deleted, no request to x.com; a carousel framed on another origin by keyboard with no
  autoplay, `frame-ancestors` from `*` to one site, a bad site refused; a single wall;
  hand picks; a taken address), build (the known vinext warnings), screenshots at 390 and
  1440px (each layout and look, the embed, the dashboard's list, new and edit pages; no
  sideways scroll). Not tested: preview.

## Phase 8 slice 6: social posts, 2026-12-22

- Project › Testimonials › **Add a social post**: the link (X, LinkedIn, Reddit, Bluesky,
  Threads or Product Hunt; the platform shows as it is typed), the words as posted, name,
  optional handle, date posted, optional photo and "I have permission to show this post".
  It waits in the queue with no stars: its handle, the platform's mark, "Posted on X, 1
  Dec 2026" and **View on X ↗** (`nofollow noopener noreferrer ugc`, a new tab).
- Brand rules checked first (DECISIONS): the marks of X, Reddit, Bluesky, Threads and
  Product Hunt are Simple Icons paths (CC0), unaltered, in their own colour; LinkedIn is
  named in text only. AGENTS.md has the owner's narrow exception for these marks.
- The link is only parsed (core `postLink`): https, the platform's exact hosts, no user,
  password or port; kept without query or fragment; one per project. Nothing requests it.
- Core `testimonial-post.ts`, db `testimonial-post.ts`, ui `platform-mark.tsx`, app
  `add-post.tsx`, `post-source.tsx`, `handleAddPost` and the route
  `/api/projects/<id>/testimonials/post`. Migration 0045 (source `social`, the post's
  columns and checks, rating null only for posts). Applied locally only. No new
  variables, secrets, bindings or dependencies.
- Tested: unit 2,153 (`testimonial-post.test.ts`: each platform's hosts, lookalikes, short
  links, http, credentials, ports, the home page, the kept link, the date's range, the
  handle, the tick; `testimonial-post-add.test.ts`: stored with the clean link and
  `fetch` never called, nothing without the tick, a host off the platform, another site,
  a duplicate, locked, full, a repeat, the photo removed when nothing is stored), db 570
  (`testimonial-post.db.test.ts`: pending with the tick and no rating, once per add, one
  per link even two at once, in the queue and out of the rating filter, Free's 15, a
  locked project, A/B isolation, the table's checks), full e2e 185
  (`testimonial-post.spec.ts`: a LinkedIn post with a photo and no mark, an X post with
  its mark and handle, the tick needed, a lookalike host, a duplicate, the stored rows,
  no request to any platform), build (the known vinext warnings), screenshots at 390 and
  1440px (the form, the queue with all six platforms; no sideways scroll). Not tested:
  preview.

## Phase 8 slice 5b: a response made into a testimonial, 2026-12-22

- A response's page has a **Testimonial** card when the version answered has a Testimonial
  permission question (not for spam): **Make a testimonial** if ticked, "They did not give
  permission…" if not, "This response is already a testimonial." with **Open
  Testimonials** once made. The dialog picks the words, name, optional role and rating
  from its answers, each shown as it will be used; clear guesses are chosen already. It
  waits in the queue, marked "From a form response", and counts toward the plan.
- Core `testimonial-from-response.ts`, db `testimonial-from-response.ts`, app
  `make-testimonial.tsx` and `testimonial-actions.ts` (`makeTestimonialAction`, OPEN).
- Migration 0044: source `response`; `consent_by` empty for the form's and a response's.
  Applied locally only; reaches preview and production with the next deploy. No new
  variables, secrets, bindings or dependencies.
- Tested: unit 2,133 (`testimonial-from-response.test.ts`: permission asked and ticked,
  the answers that fit each field, trimmed, guesses only when clear, the rating only from
  5 stars, picks not among the answers or too long refused), db 563
  (`testimonial-from-response.db.test.ts`: made once and once of two at once, the row's
  source, `consent_at` the response's time and `consent_by` empty, refused without the
  tick, for spam and hidden ones, beyond Free's 15, for a locked project, for another
  form or workspace; the table's check), full e2e 184 with one flake
  (`feedback.spec.ts`'s comment test clicked before the page hydrated; passed three times
  on its own), `testimonial-from-response.spec.ts` (built in the builder, a visitor on a
  phone ticks or leaves it, the guesses, the disabled button, the stored row, the queue),
  build, screenshots at 390 and 1440px (card, dialog, made, queue; no sideways scroll).
  Not tested: preview.

## Phase 8 slice 5a: the testimonial permission question, 2026-12-22

- Pitcher Forms gets **Testimonial permission** (`testimonial_consent`, in the builder's
  Other group): the title is the statement, one "I agree" box. Ticked is `true`, unticked
  no answer; "answered" or not in logic; "Ticked" in the inbox, response and export; not
  recallable. Core: `form-rules`, `form-questions`, `form-edit`, `form-answers`,
  `form-check`, `inbox`, `form-recall` and the arbitraries; ui `TestimonialConsent`.
- The builder's "Recall its answer" line now shows only for recallable types (it showed
  for matrix, file and signature too).
- No migration, variables, secrets, bindings or dependencies.
- Found, not changed: the builder's in-place title is one line, so a long title (this
  type's statement, or any label near 300 characters) is cut off while editing; the
  visitor sees it whole.
- Tested: unit 2,120 (`testimonial-consent.test.ts`: the blank question and its name,
  only `true` taken, never `false`, "yes" or 1, required and optional, the Zod validator
  and the server check agreeing, a later question shown only when ticked, "Ticked" in the
  inbox and export, not recallable; the forms' property tests now generate it too), db
  554, full e2e 183 (`testimonial-permission.spec.ts`: added from the palette with its
  statement, a visitor on a phone ticks it and another leaves it, stored as `true` or
  absent, "Ticked" on the response's page), build (the known vinext warnings),
  screenshots at 390 and 1440px (builder, visitor). Not tested: preview.

## Phase 8 slice 4: organise, 2026-12-22

- Project › Testimonials: a search box (words, name, role), a rating menu ("4+ stars": that
  many and up) and a tag menu, then **Filter** and **Clear**. They are the address
  (`?q=&rating=&tag=`; the page redirects to the clean one), kept by the tabs and after
  approving; the tab counts follow them. "No testimonials here match" with **Clear the
  filters**.
- Tags: each one's **Tags** dialog (commas between, or pick from the project's 100 most
  used) and **Add a tag to selected**. Lower case, letters, numbers, spaces and hyphens,
  up to 30 characters, at most 10 each. A tag on a row filters by it. Private: never on a
  wall; slice 7 chooses sets with them. Owner and members.
- Code: core `testimonial-organise.ts`, db `testimonialOverview` (filters, counts, tags),
  `setTestimonialTags` and `addTestimonialTag` (one `array_append` update), db `like.ts`
  (the ILIKE escape, now shared with the responses search), app `testimonial-filters.tsx`
  and `testimonial-tags.tsx`; `tagTestimonialAction` and `addTagAction` are open to
  members. Migration 0043 (`tags`, a check); applied locally only. No new variables,
  secrets, bindings or dependencies.
- Tested: unit 2,114 (tag cleanup: case, NFC accents, spaces, repeats, symbols, 31
  characters, an 11th tag; the filters: bad values dropped, a long search cut, the clean
  address and its redirect cases, the messages), db 554 (`testimonial-organise.db.test.ts`:
  search over words, name and role, `%`, `_` and `\` taken literally, "N and up", one tag
  whole, combined filters, counts with filters and the total, the project's tags and the
  100 most used, set and clear tags, add skipping those with it or with 10, the 10-tag
  check, another project left alone, A/B), full e2e 182 (tags on one, a bad tag refused,
  one tag for two picked from the project's, a row's tag filtering, search, rating, the
  clean addresses, filters kept after approving and across tabs, nothing matching then
  Clear, the tag menu), build (the known vinext warnings), screenshots at 390 and 1440px
  (the list with tags and filters, both dialogs, nothing matching). Not tested: preview.

## Phase 8 slice 3: approval queue, 2026-12-22

- Project › Testimonials has tabs **Waiting**, **Approved** and **Rejected** (`?show=`), each
  with its count, newest first, the newest 100 shown. Each row has its own buttons and a
  tick box; **Select all shown** and a bar act on the ticked ones in one go.
- Approve and reject: owner and members. Approved and rejected switch either way; nothing
  goes back to Waiting. Delete: owner only (`decideTestimonialsAction` checks the role),
  behind a confirm; it frees places under the plan's cap.
- Deleting removes the rows and, in the same transaction, queues one `files.delete` job
  naming only the photos (`avatars`, at most 100). The jobs Worker builds each key from
  the job's own workspace (core `avatarKey`), never from the payload.
- Photos stay behind the five-minute signed link until the walls (slice 7); slice 1's
  DECISIONS note corrected.
- Code: db `testimonial-decide.ts` (`setTestimonialStatus`, `deleteTestimonials`), core
  `TestimonialsDecision` and `decisionMessage`, app `testimonial-queue.tsx` and
  `testimonial-actions.tsx`. No migration, variables, secrets, bindings or dependencies.
- Tested: unit 2,099 (the decision's fields and limits, the messages; the jobs Worker
  deleting photos by exact key under its own workspace, a repeat harmless, `../` refused),
  db 542 (`testimonial-decide.db.test.ts`: both ways and counts, another project's and
  unknown ids left alone, tab counts and order, a delete freeing places under Free's 15,
  one job naming only the photos, a delete racing an approve, A/B), full e2e 181 (bulk
  approve, reject by row, back from Rejected, cancel then delete, the photo's link 404
  after, one job), build, screenshots at 390 and 1440px (tabs, bulk bar, dialog). Not
  tested: a member refused delete in e2e (covered by the owner-only test), real R2
  (Miniflare), preview.

## Phase 8 slice 2: manual add and CSV import, 2026-12-22

- Project › Testimonials, in both states: **Add your own** with **Add a testimonial by
  hand** (words, name, rating, optional role and photo) and **Import from a CSV file**.
  Each needs the permission tick; who ticked it and when is stored (`source`,
  `consent_by`, `consent_at`). Both wait as `pending`; the list says "Added by hand" or
  "Imported". Owner and members alike; not into a locked project.
- CSV (core `testimonial-import.ts`, papaparse): UTF-8 only, `name`, `text`, `rating` and
  optional `role` in any case and order, commas or semicolons, quoted cells across lines,
  up to 1,000 rows and 2 MB. All or nothing, problems by spreadsheet row; the whole file
  must fit the plan's cap (the message says how many fit). No photos, nothing fetched.
- Routes `/api/projects/<id>/testimonials` and `…/import` (app `lib/testimonial-add.ts`):
  same origin, capped bodies, photos checked and stripped as the form's. A retry is
  stored once (`md5(<key>:<i>)` in `submit_key`).
- Migration 0042 (`source`, `consent_by`, two checks); applied locally only. No new
  variables, secrets, bindings or dependencies.
- Found, not changed: papaparse is already in the pages and jobs bundles on main, through
  core `waitlist-owner.ts` and `response-export.ts` importing `csv.ts`'s `utcCell`.
- Tested: unit 2,093 (the CSV parser: BOM, CRLF, semicolons, quoted line breaks, formula
  text kept, blank rows and row numbers, ratings "4.5", "★★★★", "0x5", "5e0", lengths, short
  rows, unclosed quotes, missing and repeated columns, empty, 1,001 rows, Windows-1252,
  over 2 MB; the add's fields and tick; the route handlers' order, refusals, photo
  removal on repeat, full, locked, gone and error, the full message), db 535
  (`testimonial.db.test.ts`: recorded consent, a repeated add and import stored once even
  at the cap, all or none at the cap with the room, an import racing a visitor for the
  last place, locked, a project deleted mid-import, the new checks, A/B add and import),
  e2e quick 12 (`testimonials.spec.ts`: a GPS JPEG added by hand stored without EXIF, the
  tick needed, a bad CSV naming row 3 and storing nothing, an Excel-style CSV imported,
  the form kept open across the first add, the tick cleared after an import, another
  origin 403 for both routes), full e2e 180, build (the known vinext warnings), screenshots
  at 390 and 1440px (empty, errors, list). Not tested: a real Excel or Numbers export (crafted
  files only), real R2 (Miniflare), preview.

## Phase 8 slice 1: testimonial collection form, 2026-12-22

- Project › Testimonials: empty state with **Turn on collection form**; then the form's
  link (copy), **Turn off**, and **Received** (newest 100 with a count: photo or initials,
  name, role, stars, words, date, "Waiting for approval"). Owner and members alike.
- The form at `/testimonial` on the project's host (custom domains too), not found while
  off: rating, words, name, optional role and photo, a consent box that must be ticked,
  Turnstile and the honeypot. Locked projects show it but take none. At the plan's cap
  (every testimonial counts, across the account) it says it isn't taking any.
- The photo: PNG, JPEG or WebP decided by its bytes, up to 1 MB, its metadata removed
  (core `image-metadata.ts`, ours: EXIF/GPS, XMP, IPTC, comments; a JPEG keeps only its
  Orientation). In R2 at `w/<ws>/t/<project>/<id>`, sent with the testimonial in one
  request, removed again if the row is not saved. The owner sees it by a five-minute
  signed link on the pages host; nothing is public until approval (slice 3).
- Deleting a project or workspace queues a `files.delete` job for its avatars
  (`projectIds`); the jobs Worker removes them. `testimonial` and `testimonials` are
  reserved form addresses.
- Migration 0041 (`testimonial`, `project.testimonials_open`, renames forms with those
  addresses); applied locally only. No new variables, secrets or dependencies (the star
  is Lucide's path, ISC, drawn inline: the pages app has no icon library). Removed the
  unused `tool-placeholder.tsx`.
- Tested: unit 2,056 (metadata stripping with crafted JPEG, PNG and WebP and random
  bytes; fields, consent, avatar types and sizes; the submit handler's order, refusals
  and avatar removal; avatar serving headers and link; R2 prefixes; jobs `files.delete`
  by project; the owner-only list), db 529 (`testimonial.db.test.ts`: on/off, locked,
  stored once per key, Free's 15 across two workspaces with rejected ones counted, two at
  once for the last place, a project deleted while one waits, the table's checks, A/B
  isolation, avatar jobs on project and workspace delete), e2e quick 35
  (`testimonials.spec.ts`: a JPEG with GPS stored without it and drawn in the dashboard,
  consent needed, no signed link 403, an SVG named .png refused, off 404; `shell` and
  `form-uploads` unchanged), build (the known vinext warnings), screenshots at 390 and
  1440px. Also checked by hand: real camera-style JPEG and PNG with GPS, author and XMP
  (`sips`, `exiftool`): all gone after stripping, orientation kept, both still decode.
  Full e2e 178. Not tested: real R2 (Miniflare only), a WebP from a real encoder (crafted
  bytes only), preview.

## Phase 7 exit gate, form embeds unchanged, 2026-12-22

- The form's embed is unchanged since before Phase 7 (`git diff` from 81b7168, the
  commit before slice 1a): the frame page (`/embed/<form>`), the loader's messages, the
  allowed sites, the security headers, the form snippets and `e2e/embed.spec.ts` show no
  change. The loader (`/w.js`) gained the launcher (slice 9): the form's frame is built as
  before (same address, title, style, lazy loading); it only moved into a shared helper.
- `/embed/feedback` cannot hide a form: `feedback`, `roadmap` and `changelog` are reserved
  form addresses (slice 1a; migration 0032 renamed any that had one).
- The loader trusts a message only from the frame that sent it, so the launcher's frame
  cannot resize or close a form's.
- New test, `e2e/embed.spec.ts`: a form and the launcher on one customer page from one
  `/w.js`; the form fits, the drawer opens and closes, the form still fits and submits,
  no page errors. The four existing embed tests pass unchanged.
- Tested: embed and launcher specs (14 passed, embed twice), full e2e 176.

## Phase 7 slice 10: feedback webhooks, 2026-12-22

- Webhooks now send Acorn Feedback's events beside form responses: a new idea (on
  submission, or one added for a customer), every status change with from and to
  (approve, decline, merge, roadmap moves, shipped by a post), a comment once it shows,
  and a changelog post's first publish. Signed, retried and logged as form responses are.
- Settings › Webhooks: "Choose events" (checkboxes; Form responses shows the forms
  choice). The row says "Every event" or the events chosen; the log says what each line is
  about ("New idea", "Status: Waiting for approval → Open", "Comment", "Post"). Endpoints
  from before keep only form responses; new ones take all five.
- Anything deleted, hidden or back to a draft before sending is never sent ("Deleted
  before sending"). Bodies name the project, carry authors' names and emails, never voter
  lists. Same plans (Starter 1, Pro 5 endpoints).
- Migration 0040 (`webhook_endpoint.events`; feedback columns on `webhook_delivery`). No
  new variables or dependencies; the jobs Worker's `PAGES_URL` (slice 8) is used for links.
- Customer docs: Receive webhooks lists the events and shows a feedback body (kept true
  by a test).
- Tested: unit 2,015 (bodies, payload limits, the events choice, the jobs handler, the
  docs example), db 517 (`feedback-webhook.db.test.ts`: a job only with an endpoint
  that takes the event, 25 a job, each change's event, nothing for the same status or a
  second publish, fan-out to the endpoints that chose it within the plan and once, form
  responses skip the others, gone cases, A/B isolation, the checks), e2e
  `feedback-webhooks.spec.ts` and `webhooks.spec.ts`, full e2e 175, build,
  screenshots at 390 and 1440px.
  Not tested: a real send of a feedback event to a server (the jobs Worker does not run in
  e2e; the send path is the form webhooks', unit tested), preview.

## Phase 7 slice 9: launcher, 2026-12-22

- Feedback › Settings › Add to your site gives the code (copy button):
  `<div data-papertwig-feedback></div>` and the usual `/w.js`. On the owner's site a
  "What's new" button floats bottom right, with a dot until the visitor opens it after
  the newest post (one date in that site's localStorage).
- It opens a drawer on the right (a phone's whole width): the latest 5 posts (date, tags,
  a short excerpt) and the top 5 open, planned and in-progress ideas with status and
  votes; "Suggest an idea", "See all ideas", "All updates" and each title open the board
  in a new tab. Read-only. Closes with ×, Escape or a click outside. Every plan.
- Nothing shows while the board is closed or locked. All from the KV copies, no queries.
  Any site may frame `/embed/feedback`; `/embed/feedback/latest` is readable by any site.
- No new tables, columns, variables or dependencies. The loader is 2.2 KB gzipped (budget
  5 KB).
- Not done: opening the drawer counts no view, nor do board pages (PRODUCT says they
  count): in Phase 9's checks.
- Tested: unit 2,005 (the excerpt, idea order, the snippet, the dot and stored date, the
  latest route's answers and headers, framing for `/embed/feedback`), db 505 (unchanged),
  e2e `feedback-launcher.spec.ts` (the code in Settings, framing and CORS headers, button
  and dot, drawer contents and order, Escape from inside the frame, the dot gone after
  reload and back for a newer post, links in a new tab, click outside, phone width, a
  closed board shows nothing), full e2e 174, build, screenshots at 390 and 1440px.
  Not tested: Safari and Firefox (Phase 9), a real customer site on preview.

## Phase 7 slice 8: weekly email digests, 2026-12-22

- Feedback › Settings has "Weekly email to voters" (paid plans; on Free it is off with
  Upgrade). It says when the next one goes and how many people follow the ideas, then
  "Last sent 28 Dec to 140 people" or "Sent 28 Dec to 120 people, then this month's emails
  ran out".
- Mondays at 08:00 UTC (the existing response-summary trigger), each switched-on, open
  board emails the people who follow its ideas (confirmed authors, voters and commenters,
  not unsubscribed): the week's new posts and the ideas they follow that moved to Planned,
  In progress or Shipped. Someone with neither gets nothing. Batches of 100, each email
  from the month's allowance; when it runs out the week stops.
- Slice 7's unsubscribe link stops both kinds of update email; its page says so.
- Migration 0039: five `board` columns (`digests_on`, `digest_week`, `digest_cursor`,
  `digest_sent`, `digest_stopped_at`). No new tables or dependencies.
- New variable: `PAGES_URL` for the **jobs Worker** (not secret, the same value as that
  environment's app and pages Workers). Locally nothing changes. The owner sets it with cf
  on the jobs Worker for preview and production before deploying.
- Tested: unit 1,984 (the week rules, the email's text, escaping and "and N more", the
  job: paid only, quiet weeks, batches, links on the board's host, signed unsubscribe,
  allowance running out, Resend failures), db 505 (`feedback-digest.db.test.ts`: queued
  once a week only when on and open, who follows, unconfirmed, waiting and unsubscribed
  people left out, only that week's posts and moves, the cursor, the stop, off or closed
  sends nothing, A/B isolation), e2e `feedback-digest.spec.ts` (Free off with Upgrade,
  paid on and saved, the next-send and ran-out lines, phone width, switched off), full
  e2e 173, build, screenshots at 390 and 1440px. Not tested: a real Monday run or send
  (no jobs Worker in e2e; covered by db and unit tests), a mail client's one-click.

## Phase 7 slice 7: closing the loop, 2026-12-22

- The post editor has "Shipped ideas": the board's approved ideas with their votes, a box
  to find one, up to 20 ticked. Publishing marks them Shipped. Under it, what publishing
  emails: on Free "Paid plans email each voter when their idea ships" with Upgrade; on a
  paid plan the voters waiting and the emails left this month, then "Emails N voters at
  09:33 UTC. Unpublish before then to cancel", "Emailed N voters on <date>", or "Emailed
  N of M: this month's emails ran out".
- 10 minutes after publishing, the jobs Worker emails each confirmed, subscribed voter of
  the linked ideas (and their confirmed authors) once per post, in batches of 100, each
  from the month's allowance. Ideas linked later reach only voters not yet emailed.
- Each email has a one-click unsubscribe (headers for mail clients, and a link to a page
  that asks first). It stops that project's update emails, not verification emails.
- Public pages: a post lists "Shipped in this post" (each idea and its votes, linked), an
  idea says "Shipped in <post>" (linked).
- Migration 0038: `changelog_post_idea`, `changelog_notice`, `voter.unsubscribed_at`, and
  `changelog_post.notify_after` and `notice_stopped_at`. Snapshot stays `v: 3`
  (`shippedIn` optional), changelog copy `v: 1` (`ideas` optional). No new dependencies.
- New variable: `VOTER_KEY` for the **jobs Worker** too (secret, the same value as that
  environment's pages Worker). Locally nothing changes (one `secrets/.env`). The owner sets
  it with cf on the jobs Worker for preview and production before deploying.
- Tested: unit 1,969 (unsubscribe tokens and their purpose, post input limits, the email's
  text and headers, the job: paid only, wait, gone, batches, allowance running out,
  Resend failures; the unsubscribe handler), db 499 (`changelog-notice.db.test.ts`:
  links kept to the board's public ideas, shipped on publish, the wait, the payload's own
  project, one email per voter with all their ideas, the author included, unconfirmed,
  unconfirmed-vote and unsubscribed voters left out, ideas linked later, unpublish in the
  wait, the stop note, unsubscribe only on its own project, the snapshot's `shippedIn` and
  the copy's `ideas`, A/B isolation), e2e `changelog.spec.ts` (Free note, paid: the
  picker and filter, draft count, publish, the outbox row, both public links, the
  unsubscribe page, a bad token, one-click post), full e2e 172, build, screenshots at 390
  and 1440px. Not tested: a real send through Resend or a mail client's one-click (no jobs
  Worker in e2e; the job is unit-tested with a fake Resend), the 10-minute wait in real time.

## Phase 7 slice 6: changelog, 2026-12-22

- A Changelog tab in Project › Feedback: drafts first, then published posts. The editor
  has a title, an address (`/changelog/<slug>`, suggested from the title, fixed once first
  published), the tags New, Improved and Fixed, and a Markdown body with a Preview tab.
  Buttons: Publish and Save draft; on a published post Save changes, Unpublish, and Delete
  (asks first). Owner and members.
- On the board: `/changelog` (tabs Ideas · Roadmap · Changelog, tag filters, 20 a page,
  "Older posts", a link to the RSS feed), `/changelog/<slug>`, `/changelog/rss.xml`
  (newest 20). A draft is never public.
- Markdown is rendered once, when the copy is built, through an allow-list (no raw HTML,
  no scripts; links nofollow; images from https only, any other becomes its description).
- KV `changelog/<project>`: the newest 200 published posts, written only when a published
  post changes; a missing copy is read from Postgres once and queued.
- Migration 0037: `changelog_post` (board_id, tags) and `board.changelog_due`. Dependencies
  (approved): `unified`, `remark-parse`, `remark-gfm`, `remark-rehype`, `rehype-sanitize`,
  `rehype-stringify` in `packages/core`; `feed` in `apps/pages`. No new variables or
  secrets.
- Tested: unit 1,947 (Markdown rendering and attacks, post input and addresses, paging and
  tags, the KV copy and its fallback, the RSS feed, jobs writing the copy only when due,
  the breadcrumb, the new actions classified as open), db 490 (`changelog.db.test.ts`:
  free addresses, taken ones, fixed once published, first publish date kept, drafts never
  in the copy, rendered safely, edits, unpublish, delete, the fallback, A/B isolation),
  e2e `changelog.spec.ts` (draft, preview, private draft, publish, the page, tag filter,
  post page, RSS, HTML and script links dropped, edit in place, unpublish, delete, phone
  width), full e2e 171, build, screenshots at 390 and 1440px. Not tested: a real KV copy (no jobs
  Worker in e2e), a feed reader, more than 20 posts in the browser (paging is unit-tested).

## Phase 7 slice 5: roadmap, 2026-12-22

- The owner sets each idea's status (Open, Planned, In progress, Shipped) on its dashboard
  page. Badges on the board, the idea's page and the dashboard list.
- A Roadmap tab (`/roadmap`): Planned, In progress, Shipped, from the board's snapshot (no
  query). Shipped ideas leave the Ideas tab, still show as similar ideas, take no votes,
  and keep comments.
- Migration 0036: `idea.status_changed_at` (nullable). Snapshot stays `v: 3` (`shippedAt`
  optional). No new variables, secrets or dependencies.
- Tested: unit 1,918 (core roadmap order, shipped off the Ideas tab, labels), db 482
  (`idea-status.db.test.ts`: statuses with when, shippedAt in the snapshot and its
  fallback, approve first, no votes on shipped but comments, A/B isolation), e2e
  `feedback.spec.ts` (statuses from the dashboard, the roadmap's columns, the tabs, shipped
  as a similar idea with no Vote button, phone width), full e2e 170, build,
  screenshots at 390 and 1440px. Not tested: a real KV snapshot.

## Phase 7 slice 4b: the owner's comment tools, 2026-12-22

- The dashboard's idea page lists its comments (name, address, date, Shown / Hidden /
  Waiting, "Reported (N)") with Hide / Show and Delete (asks first). The idea list says
  "N comments reported". On the board, each comment has "Report" ("Reported. Thanks.").
- A hidden or deleted comment leaves the board at the forced rebuild (about a minute).
  A report changes nothing public and queues nothing.
- No schema change (`hidden_at` and `report_count` came with 0035), no new variables,
  secrets or dependencies.
- Tested: unit 1,913 (the report route's checks and refusals; the new actions classified
  as open), db 477 (`comment-owner.db.test.ts`: the list, hide and show with the copy and
  count, a waiting comment only deleted, reports counted only on shown comments and not on
  a closed board, the reported count clearing on hide, A/B isolation), e2e
  `feedback.spec.ts` (report, reported on the list, hide, show, delete, phone width),
  full e2e 169, build, screenshots at 390 and 1440px. Not tested: a real KV copy.

## Phase 7 slice 4a: idea pages and comments, 2026-12-22

- Each idea has a page on the board (`/feedback/<idea id>`): the official reply on top,
  then comments oldest first, then a comment box. The board links each title there and
  shows "N comments". A merged idea's link goes to the idea it joined (308); an unknown
  id is not found.
- Comments work like votes: a remembered browser posts at once; any other gives an email
  and Turnstile and waits for the same emailed link ("Confirm your comment on X"), which
  returns to that idea's page. Unconfirmed comments are never shown and go after 30 days.
  Others see a comment within about 5 minutes; the commenter sees it at once. A merge
  moves comments.
- Migration 0035: `comment` table, `idea.comments_due`. Snapshot stays `v: 3` (new fields
  optional); a second KV copy per idea, `comments/<slug>/<idea id>`. The snapshot builder
  moved to `packages/db/src/board-build.ts`. No new variables, secrets or dependencies.
- Tested: unit 1,906 (comment input, the route's paths, the KV copy and its fallback, the
  confirm redirect, comment email wording, jobs writing and deleting copies), db 471
  (`public-comment.db.test.ts`: never shown until confirmed, one link per 10 minutes,
  merge moves comments and deletes the old copy, cleanup, A/B isolation), e2e
  `feedback.spec.ts` (comment by email, then one click; another browser sees none
  before; board count; phone width; merged link redirect; 404), full e2e 168 (166 at first; the two that failed, dashboard keyboard tests this
  slice doesn't touch, pass on a rerun; the waitlist one, flaky on main too, now waits for
  focus to return after Escape and passed 10 runs in a row), build,
  screenshots at 390 and 1440px. Not tested: a real KV copy (no jobs Worker in e2e), an
  idea near 500 comments.

## Phase 7 slice 3: owner tools, 2026-12-18

- Each idea has a dashboard page (Project › Feedback › an idea): status, votes, who voted
  (name, address, counted or waiting), the official reply, "Add a vote for a customer"
  and "Merge into…". The approval queue has "Merge into this" beside each likely
  duplicate, and "Add an idea for a customer" above the list. Owner and members alike.
- The reply shows on the board as "Reply from {project}" with its date. A merge moves the
  votes (each voter once), declines the merged idea ("Merged into X" in Declined) and
  can't be undone. A customer's idea or vote counts at once; they get no email.
- Migration 0034: `idea.merged_into_id` (same workspace; only on a declined idea),
  `official_reply`, `replied_at`. Snapshot stays `v: 3` (the reply is optional). No new
  variables, secrets or dependencies.
- Tested: unit 1,888 (reply and customer input, snapshot with and without a reply, the
  idea's breadcrumb, actions classified as open), db 463 (`idea-owner.db.test.ts`: votes
  moved once each, a confirmed vote kept, no chains, two merges at once, crossed merges,
  a vote racing a merge, no email for an added address, A/B isolation), e2e
  `feedback.spec.ts` (reply on the board, customer vote, merge from the idea page and the
  queue, phone width), full e2e 167, build, screenshots at 390 and 1440px. Not tested: a merged idea’s link
  (ideas have no public page yet; slice 4), a real KV snapshot.

## Phase 7 slice 2: finding ideas, 2026-12-18

- The board sorts by Top (default), New and Trending (votes in the last 7 days), shows 50
  ideas at a time with "Show more", and has a search box (word, start of word, small
  typos) that runs in the browser. "Suggest an idea" shows up to three similar ideas with
  their Vote button while the title is typed. The dashboard's Waiting list shows likely
  duplicates already on the board.
- Snapshot `v: 3` adds each idea's votes per day for the last 7 days; Trending needs no
  daily job. New dependency: `minisearch` 7.2.0 (MIT) in `packages/core`.
- No schema change, no new variables or secrets.
- Tested: unit 1,881 (core search, similar ideas, sorting and Trending's ageing; pages
  board v3), db 451 (the daily counts in the snapshot), e2e `feedback.spec.ts` (sorts,
  search with a typo, similar ideas while writing, duplicates in the queue, phone width),
  full e2e 166, build, screenshots at 390 and 1440px. Not tested: a board near 2,000 ideas (speed on a phone),
  a real KV snapshot (no jobs Worker in e2e).

## Phase 7 slice 1b: confirmed voting, 2026-12-18

- Each approved idea on the board has a Vote button with its count. A browser the host
  remembers votes and takes back in one click; any other gives an email (Turnstile,
  honeypot) and the vote waits for the emailed link (`/feedback/verify`, posted by the
  page like the waitlist's). Opening it counts the voter's waiting votes, remembers the
  browser (`pt_voter` cookie) and returns to the board with a thank-you. The dashboard's
  Ideas show each idea's votes.
- Counts come from `vote` rows when the snapshot is built (`v: 2`); a vote's rebuild is
  sent after `VOTE_REBUILD_SECONDS`, owner changes at once. The hourly check run deletes
  votes and voters left unconfirmed for 30 days. New email `board.verify_email`.
- Migration 0033: `vote`; `voter.token_hash` and `voter.sent_at`; `idea` gets a
  (workspace_id, id) key for the vote's foreign key (moved above it by hand). Not on
  preview or production yet (next deploy, with 0032).
- New variables: `VOTER_KEY`, secret, pages Worker only: 32 random bytes, base64
  (`openssl rand -base64 32`), one value per environment. Added to the local
  `secrets/.env` (generated), `.env.example` (`VOTER_KEY`, `PREVIEW_VOTER_KEY`,
  `PRODUCTION_VOTER_KEY`, names only) and CI's generated file; the owner sets preview and
  production with cf before the next deploy (cf deploy fails without it).
  `VOTE_REBUILD_SECONDS`, not secret, pages Worker only, in its config ("300").
- Tested: unit 1,870 (core vote cookie and body, pages vote and confirm routes, board v2,
  jobs `board.verify_email`, email template), db 450 (votes by email and from a
  remembered browser, links once and for 7 days, per-vote confirmation, six concurrent
  votes, one rebuild per burst, cleanup, A/B isolation and cascades for `vote`), e2e
  `feedback.spec.ts` (vote by email on a phone, open the link, take back and vote again
  in one click, the owner's count), full e2e 165, build, screenshots at 390 and 1440px.
  Not tested: a real delayed queue message and KV write (no jobs Worker in e2e), a real email, a custom
  domain's board.
- Not in 1b: the waitlist-browser skip (PRODUCT, later), sort and search (slice 2).

## Phase 7 slice 1a: board, ideas, approval queue, 2026-12-18

- Project › Feedback: "Open feedback board", then Ideas (Waiting, On the board, Declined;
  Approve and Decline) and Settings (board open, take new ideas, categories). Members may
  do all of it. The board at `<project>.papertwig.link/feedback`: approved ideas newest
  first, category filter, "Suggest an idea" (title, details, category, optional name,
  email, Turnstile, honeypot) posting to `/feedback/submit`. New ideas wait as pending.
- The board reads its KV snapshot (`board/<project slug>`), built by the jobs Worker
  (`board.snapshot`, `board.delete`); Postgres only when the snapshot is missing.
  Owner changes rebuild at once; a plan saved, a project or workspace deleted rebuild the
  account's boards (DECISIONS).
- Migration 0032: `board`, `idea_category`, `voter`, `idea`; forms with the slugs
  `feedback`, `roadmap` or `changelog` move to `<slug>-form`. Not applied to preview or
  production yet (next deploy).
- No new variables or secrets: the SNAPSHOTS KV, queue and Turnstile keys already bound.
- Tested: unit 1,839 (core feedback, pages board and submit, jobs handlers, tenant and
  owner-only guards), db 438 (repository, A/B isolation for all four tables, snapshot
  contents, deletes, a plan saved), e2e `feedback.spec.ts` (open, submit on a phone,
  approve, decline, close), the rename SQL by hand on local Postgres, screenshots at 390
  and 1440px. Not tested: a real KV write and read (no jobs Worker in e2e; the handler is
  unit-tested with a fake KV), a custom domain's board (same code as forms' challenge
  frame).
- Not in 1a: votes (1b), report-abuse link (none on public pages yet), deleting ideas.

## The jobs Worker lets the database sleep, 2026-12-18

- The minute task queried Neon every minute, so the database never slept (about 180
  compute hours a month; the free plan gives 100). Now its checks run every
  `CHECK_EVERY_MINUTES` (jobs `cloudflare.config.ts`, 60), at minute 7; webhook sends,
  waitlist positions and new domains start from queue messages (DECISIONS).
- New setting, not secret: `CHECK_EVERY_MINUTES`, jobs Worker only, in its config (60 in
  every environment). Nothing new in `secrets/`.
- Tested: unit (schedule, handlers' send start and domain follow-ups, webhook retry
  times, config), db (positions report a change still waiting). Run locally with the
  jobs Worker: minute 30 touched nothing; minute 7 swept the outbox, queued positions
  (and the nudge a minute later), swept uploads, sent and pruned webhooks, and ran the
  billing and domain checks from their messages.
- Not tested yet: on preview, Neon's compute hours falling (check its Usage page a day
  after deploying), a real webhook retry's wake-up, and a real domain being followed.

## Phase 6 slices 5 and 6, 2026-12-16 (PR #68, merged)

- Slice 5: the jobs Worker re-reads subscriptions from Dodo every 10 minutes, finds lost
  checkouts, checks our webhook endpoint hourly, and emails `ALERT_EMAIL` (DECISIONS).
- Locked projects: past the plan's limit the newest are locked (no responses, views or
  analytics), nothing deleted (DECISIONS).
- Slice 6: custom domains through Cloudflare for SaaS (TXT proof, CNAME, jobs Worker checks,
  KV host list, Turnstile frame), migration 0027; extra domains on Pro ($3/mo, $25/yr) as a
  Dodo add-on, migration 0028 (both applied locally). New variables: `DODO_ADDON_DOMAIN_*`
  (app and jobs), `CUSTOM_HOSTNAMES_TOKEN` and `CUSTOM_HOSTNAMES_ZONE_ID` (jobs); setup in COMMANDS.
- Preview has its own custom hostnames zone, `papertwigstg.page` (owner bought it,
  2026-12-16; DECISIONS), with production's setup, so custom domains can be tried there.
  The e2e build drops the pages routes: `*/*` made the local runtime skip static files.
- Preview deploy (2026-12-16): the first run failed adding the `papertwigstg.page` route
  (the deploy token had no access to the new zone); the owner added the zone to the token
  and the rerun passed. Every preview Worker's declared secrets are set.
- Checked on preview (2026-12-17): `forms.bhavesh-budharaju.in` (owner's subdomain,
  records at Hostinger) went Live; its CNAME resolves on Google and Quad9 DNS; HTTPS
  certificate valid; the form loads and a submission arrived (Turnstile through the frame).
  Resolvers that had looked the name up before the records existed answered "no such name"
  for up to 10 minutes (the zone's negative caching).
- Extras capped at 15 on Pro (one domain per project; owner, 2026-12-17).
- The owner's preview account is blocked: a Starter to Pro test payment from 2026-12-16
  11:17 UTC (before PR #67's waiting upgrades reached preview) still shows "processing" in
  Dodo, and Dodo refuses every change (409) until it settles, so the Plan page says the last
  change is waiting. Extras are to be tried on a second preview account meanwhile.
- Found on preview (2026-12-17, second account, Pro monthly): removing an extra domain
  failed with "Couldn't reach the payment provider". Dodo answers 422 to any change at the
  renewal (`next_billing_date`) unless it is `full_immediately`; we sent `do_not_bill`, and
  the switch down sent `prorated_immediately` (same 422, untested until now). Both now send
  `full_immediately`: Dodo's docs say nothing is charged now and the change's payment
  replaces the renewal's. Dodo's preview of both (no charge made) accepted the new terms.
- Owner, 2026-12-17: extras are a counter (pick 7, later 5) instead of Add one / Remove
  one, one Dodo change per save. The thanks after checkout shows only until the
  subscription is active (it stayed while `?checkout=done` was in the address). CI's e2e
  now has placeholder add-on ids so the counter is tested there (monthly "more" and any
  "fewer" never ask Dodo).
- Checked on preview by the owner (2026-12-17, Pro monthly, after #71 and #72): the
  counter's more (free until the renewal, one ₹0 entry in Dodo), fewer at the renewal, and
  keeping them all. The switch down to Starter waits: that account's upgrade payment (an
  Indian test card) is still processing, so Dodo refuses changes until it settles.
- Not tested yet: a switch down at the renewal in Dodo test mode (a fresh account with the
  US card can do it now), extras on yearly, a downgrade to Starter pausing domains past
  the limit.

## Phase 6b exit gate, members in the tenant tests, 2026-12-18

- A member's workspace comes only from his memberships: `workspace.db.test.ts` shows he
  gets the owner's workspace (role member, the owner's plan and projects) and never one he
  doesn't belong to; once removed, his own (made fresh on Free); after leaving, the next
  one he belongs to.
- `e2e/members.spec.ts`: a member opens the owner's form, but another owner's project,
  project settings, form, responses, analytics and form link are "not found" and show
  none of their content; after removal the same holds for the old owner's. Analytics is a
  soft 404 (status 200, the not-found page; its loading boundary streams first), as the
  waitlist page already was.
- With the per-table workspace A/B tests and `owner-only.test.ts`, that covers members for
  every tenant table (DECISIONS). No app code changed.

## Phase 6b slice 4, extra seats, 2026-12-17

- Plan and usage has an "Extra seats" counter on Starter and Pro ($10 a month or $100 a
  year each, at most 20), like extra domains: more are charged for the rest of the period
  now and count once paid; fewer apply at the renewal and remove nobody. People says
  "3 of 4 seats used" and, when full, links "Add a seat".
- The billing code handles both extras by kind (`setExtras`, `previewExtras`); each Dodo
  change carries both. Migration 0031 (`subscription.extra_seats`,
  `scheduled_extra_seats`), applied locally. Seats = the plan's invites + extra seats
  (core `seatAllowance`), checked on invite, resend and join.
- New variables: `DODO_ADDON_SEAT_MONTHLY` and `DODO_ADDON_SEAT_YEARLY` (app and jobs
  Workers). `cf deploy` fails while they're unset, so preview needs them before this
  deploys; the owner makes the two add-ons in Dodo (test mode for local and preview).
- Tests: core (allowance), billing config, Dodo adapter (seats apart from domains, charged
  now on monthly, kept on a switch to Starter, fewer keeps the other kind's drop), webhook
  saving, db (extra seats add room, removed keeps everyone and refuses more, a waiting
  invite joins once there's room), app logic and notice, `e2e/invites.spec.ts`.
- Not tested: any of it against Dodo (adding a seat charges; preview first).

## Phase 6b slice 3b, invites, 2026-12-17

- The owner invites by email on Settings › People (Starter 3, Pro 5 people across their
  workspaces; Free shows "Inviting people needs Starter or Pro."), sees pending invites
  with their end date, resends (hourly at most, a new link) and cancels. At most 20 invite
  emails per account a day; they don't use the month's emails. The menu's "Invite people"
  opens People.
- The link `/invite/<token>`: signed out, "Email me a sign-in link" (to the invited
  address only); signed in as that address, "Join"; as anyone else, "This invite is for
  someone else" and Log out, which returns to the invite. Used, cancelled, replaced or
  expired links say "This invite has ended". Joining opens the workspace.
- Migration 0030 (`invitation.token_hash`, `sent_at`), applied locally. No new variables.
  In production, a new person must be on `SIGNUP_EMAILS` until launch.
- Tests: db `invite.db.test.ts` (13: seats per plan, one seat for a person in two
  workspaces, self, member and pending refused, two invites for the last seat, daily cap,
  hourly resend, cancel and expiry, A cannot touch B, joining once, only the invited
  address until it expires, no room after a downgrade), core and email tests, jobs handler tests, `owner-only.test.ts`
  (the three invite actions owner-only), `e2e/invites.spec.ts` (join at 1440px, resend and
  cancel at 390px). Checked at 390px and 1440px.

## Phase 6b slice 3a, the member role and People, 2026-12-17

- Members make and edit projects and forms, publish and read responses (and move them to
  Spam and back). Owner only, checked on the server: billing and the plan, exports,
  deleting (workspace, projects, forms, responses, waitlist entries), renaming the
  workspace, removing people, custom domains, webhooks. Screens hide those for members:
  no Plan or Webhooks tab (the pages send a member to General), no Upgrade link ("Ask the
  workspace owner to upgrade." where a button was), no Invite or Plan in the menu.
- Settings › People: everyone in the workspace; the owner removes a member, a member
  leaves (landing in their next workspace). The menu says "Starter plan · 3 people".
- Guard: `owner-only.test.ts` names every action and route; owner-only ones must call
  `canManageWorkspace` (it failed when one check was removed). db `members.db.test.ts`
  (list, count, remove, leave, stars dropped, A cannot touch B), `e2e/members.spec.ts`.
- Not changed: a few builder hints still read "Upgrade to …" for members (text only, no link).

## Phase 6b slice 2, more workspaces, 2026-12-17

- The sidebar's workspace menu makes workspaces (Free 1, Starter 3, Pro 5 owned, from
  the person's own plan), lists every workspace they belong to (joined ones tagged
  "Member", none yet until invites) and switches between them. Past the limit, "New
  workspace" says so and links to the plans. The open workspace is per login
  (`session.active_organization_id`, no migration: Better Auth's column); a deleted one
  falls back to the oldest. Making or opening a workspace lands on Projects. After a
  downgrade the extra workspaces stay; only making another is refused.
- Tests: db `workspace.db.test.ts` (limit per plan, two creates at once make one, only
  owned ones count, downgrade keeps them, open per login, only a workspace you belong to,
  fallback after delete); `e2e/workspaces.spec.ts` (make and switch at 1440px, the limit's
  message, a joined workspace at 390px). Checked at 390px and 1440px.

## Phase 6b slice 1, usage per account, 2026-12-17

- The plan's limits count all of an owner's workspaces together (db `account.ts`: a
  workspace's owner and the workspaces they own). Migration 0029: `account_usage` (owner,
  metric, month) for responses and emails, filled from this month's counters; the limit is
  compared with it, and the workspace's own counter still goes up. Projects, webhooks,
  custom domains and stored files count across the account under a per-account lock;
  views add up across it, with one notice per account. Locked projects and sending
  webhooks rank across the account. The Plan page says its limits cover all your
  workspaces. Nothing changes for one-workspace accounts (everyone today).
- Tests: db `account.db.test.ts` (two workspaces of one owner share projects, responses,
  emails, storage, webhooks, domains and views; another owner's don't; two creates at once
  in two workspaces take one place; deleting a workspace keeps the month's responses).
  `pnpm check`, `pnpm typecheck`, `pnpm test` (1,769) and `pnpm test:db` (391) pass.

## Phase 6 exit gate, provider change contained, 2026-12-17

- Checked every Dodo mention outside `packages/billing`. Two leaks fixed: Dodo's webhook
  event names lived in core (now `packages/billing` `dodo-events.ts`; `webhookEndpoint`
  answers a neutral `EndpointProblem`), and the app's webhook fell back to the name
  `"dodo"`. The processor's name on the Plan page is one constant (app
  `lib/billing/processor.ts`). The rest that names Dodo is the adapter's wiring
  (variables, route, two lines that make it) or legal copy. Plan: ARCHITECTURE.md
  "Changing the payment provider". No change of provider is planned.
- Extra domains ticked (more, fewer and keep worked on preview).
- Still open in Phase 6, owner checks on preview: switch down at renewal, plans while
  Indian-card payments wait, checkout's policy links; the full test-mode run (Phase 12).

## Slice 4b-3, response and thank-you emails, 2026-12-17

- Settings › Emails: "Email me on every response" (to the workspace's owners: the form's
  name and a link to its responses, never the answers) and "Thank-you email to the
  responder" (to the answer of an Email question: the only one, or the one picked under
  Send to; a fixed heading, the owner's message of up to 500 characters with no web
  addresses, and a footer). Starter and Pro; on Free both are locked. Waitlists have no
  thank-you (they send their confirmation). Settings live in the definition, so no
  migration; after a downgrade the jobs skip them and the settings stay.
- The submit route asks for the jobs when the published form and plan have them; the
  response's transaction writes `response.notify` and `response.thank_you` outbox rows,
  only for accepted responses (not spam, over the quota or a waitlist rejoin). The jobs
  Worker checks the plan and settings again, skips past 100 accepted responses to the form
  in the hour before, skips a thank-you to an address that answered the form in the 24
  hours before, and takes one email of the month per email sent (none left: skipped, not
  sent later). The Plan page has an "Emails this month" meter. No new variables.
- Tests: core (defaults, schema, which Email question, Free drops them, message rules),
  email templates, jobs (each owner keyed, Free, switched off, spam, hourly cap, allowance,
  repeat address, bad address, waitlist, failures), db (the store queues them and not for
  spam, over the quota or unasked; reads, the hour's count and repeats per workspace
  only), pages (what the route asks for), e2e (Free locked; Starter turns both on, the
  message rule, a response queues both; 390px and 1440px screenshots). `pnpm check`,
  `pnpm typecheck`, `pnpm test` (1,769), `pnpm test:db` (381) and `pnpm e2e:quick` with
  the response-emails, form-builder and usage specs pass.
- Not tested: a real send through Resend on preview (the e2e build has no jobs Worker).

## Slice 4b-2, the views meter and notices, 2026-12-17

- The month's views are the sum of the workspace's `stats_daily` rows (db `monthViews`):
  a "Page views this month" meter on the Plan page, and from 80% a banner across every
  dashboard page but the builder ("Pages keep working past the limit"; at 100% "nothing is
  blocked"), linking to the Plan page. Nothing is ever blocked.
- After each hourly rollup that saved, the jobs Worker queues `usage.views_notice` for
  workspaces at 80% or 100% (db `views-notice.ts`, a jobs module like the digest's). The
  row's id is made from the workspace, month and level (core `noticeJobId`, a UUID v8), so
  each is sent once a month. The email goes to the workspace's owners, costs no email of
  the month, and says pages keep working. No migration: the topic column is text.
- Tests: core (levels, periods, fixed ids), db (month sum per workspace; 80% then 100%
  once each, by the workspace's own plan; a new month starts again), jobs (each owner
  once, keyed; 100% wording; bad payload; retry), e2e (meter, banner at 82% and 100%, its
  link, 390px and 1440px screenshots, no sideways scroll). `pnpm check`, `pnpm typecheck`,
  `pnpm test` (1,748), `pnpm test:db` (376) and `pnpm e2e:quick` with the usage and
  settings specs pass.
- Not tested: a real notice email from the hourly rollup on preview (needs a workspace
  past 80% of its views; Free's 40,000 is the easiest to reach).

## Slice 4b-1, the badge switch, 2026-12-17

- Settings › Display's "Made with papertwig" switch works on Starter and Pro: off stores
  `settings.badge: false`, live from the next publish, and hides it on the form, its ending
  and its closed or password states. On Free the switch stays on and disabled. After a
  downgrade the page shows the badge again (core `withPlan`, on the plan's
  `badgeRemovable`); publishing isn't refused for it, since it's cosmetic. The builder's
  previews go through `withPlan` too, so they match the live page. The per-ending "Hide"
  placeholder is gone: one switch per form (owner).
- Tests: core (default, schema, each plan, publish allowed), e2e (Free disabled, Starter
  hides it on the form and ending, back on Free it shows). `pnpm check`, `pnpm typecheck`,
  `pnpm test` (1,740), `pnpm e2e:quick` for badge and form-builder specs pass.

## Plans while payments wait, 2026-12-16

- Found on preview: the test key lacked `subscriptions:write` (fixed by the owner); then an
  upgrade's ₹1,130.98 payment by Indian card stayed "processing". Dodo's India docs: charges
  after checkout wait about 48 hours under the RBI e-mandate. The old behaviour kept Starter
  for those two days and showed "Couldn't reach the payment provider" on Dodo's 409.
- Built (owner's rules, DECISIONS 2026-12-16): upgrade's plan given while its payment
  processes, back to the old plan and interval if it fails (notice); a first checkout's plan
  for 3 days; 7 days' grace from the first failed payment, through Dodo's cancel, then Free,
  nothing deleted; no grace for a chosen cancel; downgrades with `apply_change`; Dodo's 409 is
  "waiting for its payment"; ₹25,000 Indian-card mandate at checkout. Migration 0025 (applied
  locally). `payment.*` webhooks handled.
- Evidence: check, typecheck, test (1632), test:db (349) and build pass. Full e2e 148/149:
  the failure was shell's project star, which reloaded before the star's save finished (it
  passed on main and then 3/3 on this branch); the test now waits for the save, and
  shell.spec passes twice over (39/39). New e2e: waiting upgrade, failed upgrade, first
  payment processing, a week's grace, after the week.
- Not tested against Dodo: all of it. Owner, before trying on preview: make sure the Dodo
  webhook endpoint sends `payment.succeeded`, `payment.failed` and `payment.cancelled`. Then
  in test mode: an upgrade paid with Indian test card 4576 2389 1277 1450 (success, about two
  days) and 4706 1312 1121 2123 (declined), checking the plan during and after.

## Phase 6 slice 4a: switching plans, keeping a plan, 2026-12-16

- Owner's answers (DECISIONS 2026-12-16): slice 4 split into 4a and 4b; on hold is Free at
  once, deleting nothing; extra projects after a downgrade stay live; the badge shows by
  default on paid plans.
- Plan page for a subscriber: "Billed monthly · renews <date>"; Switch to another plan or
  interval in a dialog showing Dodo's prorated price (up, now) or the date (down, at the
  period's end) first; notices for a plan set to end and a waiting switch, each with Keep,
  and for past due and on hold, pointing to Manage billing. Switching is refused while a
  payment is due or the plan is ending. Moving to Free is cancelling in the portal.
- `BillingProvider` gains previewChange, changePlan, cancelScheduledChange and resume; the
  subscription row gains interval, cancel_at_period_end and the scheduled switch (migration
  0024, applied locally). After a change the subscription is read again from Dodo and saved
  under the webhook's lock (`syncSubscription`).
- Evidence: check, typecheck, test (1584), test:db (336) and build pass. Full e2e 146/147:
  the one failure (shell's keyboard walk to Settings) passed alone (shell.spec 20/20). New
  e2e: the subscriber's switch dialog, and notices for ending, waiting switch, past due and
  on hold. Looked at 1440px and 390px.
- CI's e2e env gets placeholder Dodo values (test mode), so billing is on there as on every
  deployed Worker; no test calls Dodo. A subscriber sees their own state even with billing
  off, with Switch disabled and no Keep, never a second checkout.
- Not tested: real switches, Keep and price previews against Dodo (e2e stops before calling
  Dodo, whose ids it doesn't have). To try on preview in test mode: upgrade, downgrade,
  monthly to annual, cancel then Keep, a waiting switch then Keep.

## Phase 6 slice 3: policy drafts and pricing page, 2026-12-16

- Owner's answers (DECISIONS 2026-12-16): independent developer in India; refunds within 7
  days of a first payment or a yearly renewal; a public pricing page now; "Last updated"
  instead of a DRAFT banner; accounts 18 and over.
- `(site)` route group on papertwig.com: `/` (plain description of the three tools, two marked
  as coming), `/pricing` (from plans.ts, shared with the Plan page through
  `lib/plan-compare.ts` and `plan-lines.tsx`), `/terms`, `/privacy` (replaces the short
  notice, same URL), `/refunds`, `/acceptable-use`, `/subprocessors`. One footer links them
  all with `support@papertwig.com` and "Payments are processed by Dodo Payments, our merchant
  of record." Sign-in and the dashboard sidebar link Terms, Privacy and Refunds; the Plan
  page names Dodo as merchant of record and links the terms and refund policy.
- Checkout sessions set `require_terms_acceptance: true` (unit test).
- **The policies are drafts**, written from what the code does, for Dodo's review; the
  adviser reviews them in Phase 12. Not legal advice. Open: the seller's legal name and city
  (`SELLER` in `(site)/legal.tsx`).
- Evidence: check, typecheck, test (1548) pass. e2e: new `legal.spec.ts` (footer on every
  public page, each page 200 with its title, dated, refunds 7 days, pricing numbers, sign-in
  links, no sideways scroll at 390px), plus smoke, exit gate, settings, waitlist-leave, auth,
  badge and shell: 62/63, the one failure (settings' cross-site delete, a timeout) passed
  alone.
- Preview, 2026-12-16 (slice 2 follow-up): real Dodo deliveries work after #64. A resent
  `subscription.cancelled` was saved (account back to Free) and its second delivery was a
  duplicate; an automatic retry of `subscription.active` re-read the subscription and kept it
  cancelled.
- Owner, before merge: set the Terms, Refund and Privacy URLs on the Dodo brand in test mode
  (preview URLs; done), or checkout on preview fails. After merge: live-mode products, key,
  webhook and brand URLs (papertwig.com); deploy production; submit Dodo's verification.
  "Allow Immediate Cancellation" off in live mode (the policies promise the plan lasts to the
  period's end); test mode keeps it on.

## Dodo webhooks: null ids, 2026-12-16

- First real deliveries on preview: only `subscription.renewed` was accepted (saved as
  Starter); `subscription.active`, `.updated` and `.cancelled` got 401. Dodo sends
  `payment_id: null` on every subscription event but `renewed` (its docs), and the event
  parser took a missing id but not null. Both ids now accept null; tests cover it. After the
  fix deploys, Resend the refused events in Dodo; each reads the subscription again.
## Billing on in production, 2026-12-16

- Production deployed `132da23` (slice 3): `/`, `/pricing` and the five policy pages answer
  200 on papertwig.com. The seven live Dodo values are on `papertwig-app` (set 2026-12-16,
  checked after the deploy; the live key lists subscriptions); an unsigned webhook POST gets
  401, so production billing is on. The `PAPERTWIG_BILLING` switch never turned billing off
  where the secrets were set, so it was removed (DECISIONS 2026-12-16).
- Dodo verification waits until just before launch (owner): live checkout fails until then,
  and only the owner can sign in to production. Testing stays on preview. So the Phase 6 exit
  gate's real purchase and refund move to Phase 12's launch gate.

## Billing off in production deploys, 2026-12-16

- `cf deploy` refuses a Worker while any secret its config declares is unset, so the app's
  preview deploys of `84a031e` and `223ccc4` failed (no `DODO_*` secrets on the Worker), and
  production would have too. The six were set on `papertwig-app-preview` (2026-12-16, from
  the test-mode values in `secrets/.env`). The deploy workflow now sets
  `PAPERTWIG_BILLING=off` for production, which leaves the Dodo secrets out of the app's
  config there (billing off) until the live values are set; preview and local builds are on.
  DECISIONS 2026-12-16.

## Phase 6 slice 2: billing webhooks, 2026-12-16

- Owner's answers (DECISIONS 2026-12-16): read the subscription again from Dodo under a lock
  for every event (instead of comparing timestamps); past due keeps the plan, on hold is
  Free until slice 4; Starter to Pro for a subscriber waits for slice 4; a refund or dispute
  only mirrors what Dodo then says.
- New: `POST /api/billing/dodo` (app Worker), core `webhook-verify.ts` (Standard Webhooks,
  through the `standardwebhooks` core already had), `lib/billing/webhook.ts` and
  `webhook-store.ts`, the Dodo adapter's verifyWebhook, getSubscription and
  subscriptionOfPayment, migration `0023_billing_events` (`billing_event`; `past_due` allowed
  in `subscription`), applied locally. New variable `DODO_PAYMENTS_WEBHOOK_KEY` (app Worker,
  secret; apart from the six). Event names from SDK 2.66.0's catalog.
- Evidence: `pnpm check`, `typecheck`, `test` 1536/1536 (was 1496), `test:db` 329/329 (was
  314), `build` (exit 0; vinext's usual sourcemap warnings). `webhook.db.test.ts` runs the
  real handler, signature check and database with only Dodo's API faked: new, renewal,
  upgrade, downgrade, past due, on hold, cancel, expiry, refund, dispute, replay, out of
  order, the same delivery twice at once (one read of Dodo, one row), several events at
  once, a late event of an old subscription, A and B, a customer not ours, Dodo failing
  (500, no row), unsigned (401). Breaking the "old subscription" rule on purpose made its
  test fail. Local build: an unsigned POST gets 503 without the key, GET 405.
  Full `pnpm e2e`: 141/142; the failure ("keyboard reaches the project's pages") is the
  known flake and passed alone 3/3.
- Not tested: real Dodo webhooks (Dodo cannot reach this machine; tried on preview after the
  merge, once the owner has set up the endpoint and secrets), a screen reader (no UI change).
  No e2e: every path needs Dodo's API.

## Phase 6 slice 1: billing interface, Dodo checkout and portal, 2026-12-16

- Owner's answers: Plan page as a pricing comparison (Free, Starter, Pro; current marked,
  lower greyed, Upgrade above, none on Pro; Annual first); everyone on Free; Manage billing
  now (`billing_customer`); `dodopayments` 2.66.0; the `subscription` table moved into this
  slice so e2e tests can put a workspace on a paid plan (DECISIONS 2026-12-16).
- Billing is per account, not per workspace (owner, 2026-12-16): `billing_customer` and
  `subscription` are keyed by `user_id`; a workspace's plan is its owner's plan. Plans gain
  account-wide `workspaces` and `invites` limits (Free 1/0, Starter 3/3, Pro 5/5) and an
  extra invite price ($10 a month) in `plans.ts` and PRODUCT.md. Not enforced or sold yet:
  more than one workspace and invites are a separate feature with no phase file.
- New: core `billing.ts` (BillingProvider, CheckoutChoice, planOf, checkoutRefusal), db
  `billing.ts` and migration `0022_billing` (applied locally), `apps/app/lib/billing`
  (config, Dodo adapter, checkout and portal logic), Plan page picker and Manage billing.
  Plan reads are async in the pages and jobs Workers. Deleting a workspace keeps the
  subscription; the new empty workspace has the same plan. Upgrade elsewhere links to the
  Plan page. vinext advisories checked: none new.
- Evidence: `pnpm check`, `typecheck`, `test` 1496/1496 (was 1374), `test:db` 314/314
  (billing isolation A/B per person for both tables, plan from the owner's subscription, a
  member's workspace has the owner's plan, plan kept after deleting a workspace), `build`
  (exit 0; vinext's usual warnings). App Worker JavaScript +20.7 KB gzipped against
  `3d5ac4f`, server only. Full `pnpm e2e` with `pnpm dev` stopped: with the default 4
  workers two runs timed out under load (144/147, 138/147; different tests each time, no
  server errors, load average up to 28 on 8 cores; every failing spec passed alone). With
  `--workers=2`: 146/147 in 7.0 min; the failure (the New waitlist dialog not opening on
  Enter) passed alone 3/3. The owner's plan query takes under 1 ms on indexes. After that,
  Playwright runs 2 workers, `pnpm e2e:quick` exists and 6 duplicate tests were removed
  (DECISIONS 2026-12-16): full `pnpm e2e` 142/142 (141 tests and sign-in setup) in 7.1 min.
  New or changed e2e: the plan comparison (Annual first, keyboard to Monthly, 390 px without
  sideways scroll), Starter offers only Pro, Pro offers nothing, sidebar Upgrade; specs of
  paid features subscribe their user through SQL.
- Real Dodo test mode, local dev server (owner's test key and products), run again after the
  move to account billing: Upgrade to Pro opened `test.checkout.dodopayments.com` ("Pro
  Annual", 1.5 s); back on the page Manage billing opened `test.customer.dodopayments.com`;
  one `billing_customer` row for the user. The key first had only `customers:write` (403 on
  checkout); the owner added Checkout Sessions write. Dodo showed INR with GST for an Indian
  location and the business name "PaperTwig".
- Not tested: paying (no test card entered), anything after payment (slice 2), a deployed
  Worker, a screen reader. Left in Dodo test mode: a few test customers with
  `@example.test` addresses from these checks.
**Phase 5:** Slice 7 (form analytics) is done: PRs #49, #50 and #51 merged
(`32eac32`), deployed to preview and checked there (below). Slice 8 (templates) moved
to Phase 7b (owner, 2026-12-16). Production was not deployed for slice 7; its next
deploy (owner starts and approves) applies migrations 0015 to 0019.
Slice 6 (themes, fonts and logo), PR #46, merged (`ccdde28`). The jobs
Worker's `vite dev`, broken since about 2026-12-10, starts again (PR #47, merged `5b86580`;
DECISIONS 2026-12-14, jobs dev server fix). Stop `pnpm dev` before `pnpm e2e` (COMMANDS):
its jobs Worker now really runs and clears the tests' outbox links. Full `pnpm e2e` on
`5b86580` with `pnpm dev` stopped: 127/127 on 2026-12-14. Slices 4 (webhooks, PR #44) and 5
(QR codes, PR #45) are merged. Preview runs `903f3a1` (the PR #45 merge) on all three
Workers: deploy run 49213315765 on 2026-12-14 applied migration 0018 to the preview
database and passed its smoke check (pages `APP_URL` is set on `papertwig-pages-preview`
and `papertwig-pages` since 2026-12-14). Production was last deployed on 2026-12-13
(`94b42ed`).
Still open from slice 5: the owner's scan of a QR code with a phone on preview; the logo
in a PNG on a deployed pages host waits for a paid workspace (Phase 6).
Slice 1 (loader, PR #41; allowed sites, PR #42) is
merged and its checks are done. Workers is on the Free plan until just before launch
(owner, 2026-12-14): large exports need Paid. Still open from the waitlist link change: the
owner's check of a real confirmation email on preview. Still open from Phase 3 slice 9:
owner's check of a real summary on preview.

## Phase 5 exit gate: loader rollback, 2026-12-16

- Preview pages Worker: a marked loader (local build of db97959, never committed) deployed,
  then rolled back to `0c80fd4e`. Fresh browsers switched within 8 s; a browser with the
  stub cached switched after its 5 minutes; the customer test page worked throughout
  (DECISIONS 2026-12-16). Preview is back on the `main` version.

## Phase 5 exit gate: customer docs, 2026-12-16

- Branch `phase-5-exit-gate`. New app `apps/docs`: Starlight 0.43.3, Astro 7.5.1 (owner
  approved Starlight; DECISIONS 2026-12-16). Pages: Introduction, Embed a form, Allowed
  sites, Receive webhooks, Verify signatures. Colour tokens moved to
  `packages/ui/tokens.css` (identical values; `theme.css` imports it). Links from the Share
  tab and Webhooks › Headers and retries. Deploy workflow builds and deploys the docs as a
  fourth Worker and smoke-checks it; production attaches `docs.papertwig.com`.
- Evidence: `pnpm check`, `typecheck` (docs included), `test` 1374/1374 (new: the example
  body equals what we send, both verify examples accept our signature and refuse tampering,
  the linked docs pages exist), `build` (docs: 6 pages, search index, sitemap). `cf deploy
  dist --dry-run` in both modes: `papertwig-docs-preview` with no domain,
  `papertwig-docs` with `docs.papertwig.com`. Full `pnpm e2e` with `pnpm dev` stopped:
  144/145; the failure (shell "keyboard reaches the project's pages") passes alone 3/3.
  New e2e: the two docs links and their addresses.
- Looked at in Chromium (local preview, dark system setting): every page light, 1440 and
  390 px, no sideways scrolling, no console errors; search for "signature" finds Verify
  signatures and Receive webhooks; unknown address 404.
- Not checked: the deployed preview Worker (after merge), the custom domain (next
  production deploy; the deploy token already attaches `papertwig.com`), a screen reader.

## Phase 5b item 7: Account and New form, 2026-12-15

- Branch `account-and-new-form` from `main` after PR #55 (plants, shell, settings) was
  merged and deployed. Account renamed; the sidebar shows the person's name; buttons
  point; sidebar hover fades. New form: Name only, with a live address; no templates or
  waitlist in Forms; "New waitlist" (then "Open waitlist") on Overview (DECISIONS
  2026-12-15, item 7). `template-cards.tsx` deleted (unused). `freeSlug` moved to core.
- Evidence: `pnpm check`, `typecheck`, `test` 1357/1357 (the list grows 719 to 720 with
  the `freeSlug` test; it passes), `build`. Full `pnpm e2e` with `pnpm dev` stopped:
  143/145; the two failures (form-renderer steps layout, exit gate) pass alone (17/17).
  New or changed e2e: Account title, h1, email text and the sidebar name; the waitlist
  started from Overview by keyboard with the address following the name and "Open
  waitlist" afterwards; `?new=1` with the name focused and `contact-2` past a taken
  `contact`. The six waitlist specs start from Overview.
- Screenshots looked at: Forms empty state and the dialog at 1440 px, the dialog at 390
  px, Overview with the sidebar's truncated email and Log out hovered.
- Webhooks page made to fit (owner): one row per webhook with a ⋯ menu, the log in a
  scrolling box about five lines tall, "Headers and retries" folded, shorter copy.
  `webhooks.spec` 6/6; screenshots at 1440 and 390 px with three deliveries looked at, no
  sideways scrolling at 390 px.
- Not checked: a screen reader reading the address line, or the scrolling log.

## Phase 5b item 6: plants instead of birds, 2026-12-15

- Pitcher Forms, Acorn Feedback and Dandelion Testimonials replace Magpie Forms, Owl Board
  and Parrot Wall in page titles, the top bar, the form settings hint, `/dev/ui`, tests
  and docs (DECISIONS 2026-12-15). Routes, tables and code words are unchanged.
- Bird drawings, their WebP files, the `Bird` component and the bird marks are deleted.
  `PlantMark` (line drawings from the owner's references) is used in tool tiles, empty
  states and tool placeholders. New fixed artwork tokens `--plant-*`. No dependencies.
- Evidence: `pnpm check`, `typecheck`, `test` 1357/1357, `build`. `/dev/ui` screenshots at
  390 and 1440 px looked at (marks, badges, tool accents, empty state, drawings at 64 to
  256 px), no console errors.
- Tool tiles: the plant now fills its tile (20, 22 and 28 px marks; owner).
- Full `pnpm e2e` with `pnpm dev` stopped: 135/145; rerun of the 10 failures alone: 9 pass
  (timing under load). Still failing: shell "390px: the menu opens as a sheet, Escape
  closes it and focus returns" (focus does not return to Open menu). It fails the same
  without this branch's changes, on `67b2323` (sidebar header), so it is not from the
  rename; not fixed here.
- Signed-in screenshots at 390 and 1440 px looked at: overview Tools card, top bar tiles,
  the Forms empty state, the Feedback and Testimonials placeholders.

## Phase 5b item 5: dashboard shell with projects in the sidebar, 2026-12-15

- The owner's sidebar design: workspace menu (Invite people, Switch workspace and New
  workspace are "coming soon" placeholders), Search ⌘K, Projects as a tree with stars and
  recents, the responses meter (orange from 70%, red when used up) with Upgrade, Account
  settings and Log out. Each project's pages live under `/dashboard/projects/<slug>`
  (Overview, Forms, Feedback, Testimonials, Settings); the old addresses redirect to the
  project used last. Breadcrumb in the top bar; each page's header holds its h1. Profile
  is on Account settings. Every workspace is on Starter until billing (owner).
- Migration 0021 (`project_star`), applied locally only. The next production deploy
  applies it and gives every workspace Starter; the owner decides before deploying. No
  dependencies or env variables added.
- Found while testing: a page's `redirect()` or `notFound()` under the dashboard's
  loading boundary answered 200 and redirected in the browser. The old addresses are now
  route handlers (307), and the loading skeleton sits below `projects/[slug]/layout.tsx`,
  which checks the project (another workspace's address: 404). DECISIONS 2026-12-15.
- Evidence: `pnpm check`, `typecheck`, `test` 1358/1358, `test:db` 295/295 (new
  `project-star.db.test.ts`), `build`. Full `pnpm e2e` with `pnpm dev` stopped: 144/145;
  the one failure was `form-renderer` timing out on the dev server's first compile again
  (a different test this time); `form-renderer` and `exit-gate` alone: 17/17. New shell
  tests cover the tree, breadcrumb and titles, old addresses, the 404, stars, the
  workspace menu, ⌘K, meter colours, focus, hiding the sidebar and 390 px. Screenshots at
  390, 1024 and 1440 px looked at.
- Follow-up (owner, 2026-12-15): page names only in the top bar (its last crumb is the
  h1), page actions at its right; the sidebar button inside the sidebar's header; the
  Papertwig mark and a DiceBear Sprouts workspace picture there. `check`, `typecheck`,
  `test` 1359/1359, app build; screenshots at 1440 and 390 px looked at (overview,
  forms, settings, webhooks, account, empty projects, menu, hidden sidebar, phone menu).
  E2E specs updated but not run: the owner's `pnpm dev` was running (AGENTS: e2e only
  with it stopped).
- Not tested: the e2e tests that checked Free's gates now check Starter's (Free stays
  covered by unit and db tests); the builder's back arrow is a plain link now (a full page
  load to `/dashboard/forms?form=<id>`); no test clicks it.

## Phase 5b item 4: Settings and Projects redesign, 2026-12-15

- Settings in tabs (General, Plan and usage, Webhooks) with grouped rows; names save on
  Enter or blur. Projects as cards with a site preview; a create card with a live preview
  and an address that fills from the name; deleting asks for the name. Upgrade
  placeholders on Plan and usage, at the project limit and on Webhooks for Free.
- Evidence: `pnpm check`, `typecheck`, `test` 1341/1341; full `pnpm e2e` 141/142 with
  `pnpm dev` stopped. The one failure, `form-renderer` "steps layout, by keyboard alone",
  timed out on the dev server's first compile of its page (no dashboard code involved);
  not yet rerun alone. Screenshots at 390, 1024 and 1440 px looked at.

## Phase 5b item 3: webhooks per form, 2026-12-15

- Each webhook sends all forms (default) or only those chosen: Settings › Webhooks shows
  "Forms: …" per webhook and a "Choose forms" dialog (an "All forms" switch, then a
  checkbox per form). Each form's Settings has a new Webhooks section: every webhook of
  the workspace with a switch for this form, a hint, and "Manage webhooks". Owner only;
  other members see the switches but cannot change them.
- Migration 0020: `webhook_endpoint.all_forms` and the tenant table
  `webhook_endpoint_form`. Repository `packages/db/src/webhook-forms.ts`; fanout and the
  submit path's check follow the choice; core `WebhookFormsInput` and `WebhookFormInput`.
  No env variables or dependencies added.
- Evidence: `pnpm check`, `typecheck`, `test` 1333/1333 (new: the two inputs), `test:db`
  289/289 (new `webhook-forms.db.test.ts`: choosing and going back, one form in or out,
  out of all forms keeps the others, another workspace's endpoint or form changes nothing,
  a row pairing two workspaces is refused, rows go with a deleted form or endpoint, the
  fanout job only when a receiving endpoint is on, deliveries only to receiving endpoints
  within the plan's oldest), `build`. `pnpm e2e e2e/webhooks.spec.ts` 6/6, including a new
  test across both pages, and `form-builder` plus `exit-gate` 13/13 (full `pnpm e2e` not
  run); screenshots at 390 and 1440 px looked at (a long URL overflowed
  at 390 px and now wraps).
- Not tested: real deliveries on a paid plan (every workspace is on Free until Phase 6;
  the db tests cover the fanout).

## Phase 5b item 2: sign-in email, 2026-12-14

- The sign-in email is the owner's design: the logo, "Sign in to Papertwig", the ink
  button, "Expires in 10 minutes" with a clock, the link in a box to paste, "Didn't ask for
  this link?", and a footer with the grey logo, "This email was sent to {address}…" and
  `support@papertwig.com`. Subject "Sign in to Papertwig", inbox preview "Your one-time
  sign-in link."; the text part has the same words. `packages/email/src/magic-link.ts`.
- Logo and clock are PNGs attached inside the email (`cid:`), made by `pnpm --filter
  @papertwig/email images` into `src/images.ts`. Hosting them on the app showed no images
  in an email sent from `vite dev` (localhost); attached, they show from anywhere.
- Sign-in page, after the owner's look: the "Link sent" pill is gone; the address wraps
  whole, never split; the line now says "It expires in 10 minutes".
- `MAGIC_LINK_MINUTES` now lives in core `sign-in.ts`. No env variables or dependencies
  added.
- Evidence: `pnpm check`, `typecheck`, `test` 1329/1329 (new tests: link in button, box and
  text; subject, preview and minutes; recipient and support address; every attached image
  used by the HTML and nothing loaded from the web; escaping of link and address), `build`.
  `pnpm e2e e2e/auth.spec.ts` 19/19 before the fixes; after them the layout tests pass 8/8
  with a new one (the address stays on one line at 390px), but the link-reading tests were
  not rerun because the owner's `pnpm dev` was running. Looked at the rendered email at 720
  and 390 px, and with images blocked.
- Not tested: a real email with the attached images in Gmail, Apple Mail or Outlook,
  dark-mode inboxes, and a test message to the support address (routing set up by the
  owner, 2026-12-14).

## Phase 5b item 1: sign-in restyle, 2026-12-14

- `/sign-in` is the owner's design: the wordmark, one white card on a dot grid, a tile of
  paper sheets, "Sign in", the Email field with one fixed message line, the ink button,
  "or", Continue with Google, and "By continuing, you agree to the Terms and Privacy
  Policy." (plain text, no links, owner). After sending, the button turns green ("Link
  sent") and the same card becomes "Check your inbox" with the address, a "Resend in 0:30"
  countdown and "Use a different email"; the URL becomes `/sign-in?sent=1` (the address is
  never in it). `/sign-in/check-email` is removed.
- Field: live checks with the reason under the field ("Enter your email to continue.",
  "Add an “@”…", "That address looks incomplete…"), a red ring and one shake, a green tick
  when valid, the ↵ chip on the button, a "Did you mean …?" fix for common domain typos on
  leaving the field (never blocks), read-only while sending. Core `email-hint.ts`.
- Without JavaScript both forms are plain posts; the email route redirects to
  `/sign-in?sent=1` or `?error=`. The page's script posts with `accept: application/json`
  and the route answers `{ ok }` or `{ ok: false, error }` (200, 400, 429, 502).
- Fits the window: on windows under 860px tall the tile shrinks and gaps tighten; under
  700px the tile is left out (`short:` and `tiny:` variants, `apps/app/app/globals.css`).
- Theme: `--success` and `--success-soft` (contrast-tested), soft auth shadows, spring and
  soft easings, a one-time entrance (`animate-rise`, `animate-card-in`); nothing loops.
  Title stays Bricolage; 52px fields and buttons with 12px corners on this page only
  (DESIGN.md, Sign-in). No dependencies added.
- Evidence: `pnpm check`, `typecheck`, `test` 1326/1326 (was 1290; new
  `email-hint.test.ts`, contrast pairs for success), `pnpm e2e` of `auth`, `badge`,
  `security-headers`, `exit-gate`: all pass. Full `pnpm e2e` with `pnpm dev` stopped: 138
  of 139; the one failure, `form-renderer.spec.ts` "steps layout … scored ending" (the
  dev-server sample form not ready in 5 s), passed 40 of 40 when rerun alone three times
  (not touched by this change). New e2e: the JSON answer, the field's
  messages, typo fix and fixed button position, "Use a different email", the no-JavaScript
  path, and no scrolling at 1440×900, 1280×720, 966×644, 390×844 and 390×667 with an
  error showing. Looked at screenshots at 1440, 966 and 390 px: default, error, typo,
  valid, "Link sent", "Check your inbox".
- Fixed on the way: an address typed before the page's script loads is kept (it was
  cleared).
- Not tested: a real email on preview (needs a deploy, owner approves); Safari's
  `linear()` easing (falls back to no easing on older versions).

## Phase 5 slice 7: form analytics, 2026-12-14

- Form › Analytics (forms and waitlists): views, starts, completions, completion rate
  (completions out of starts) for 7, 30 or 90 days, and drop-off per question ("Saw it",
  "Went on", "Left here" with a bar; questions no longer live show as "Removed question").
  Empty states for a draft and for no visits. DECISIONS 2026-12-14; ARCHITECTURE (Views and
  form funnel).
- Events: Analytics Engine points with IDs only. The public page sends view, start, seen
  and passed to the pages host's `POST /api/events` (origin, live form and question IDs
  checked, 120 a minute per IP, always 204); the submit route writes complete. The
  builder's preview sends nothing. The dashboard's "Open the form" links go through
  `/dashboard/forms/<id>/open` → pages `GET /api/self` (signed 5-minute link) → `pt_self`
  cookie; that browser is not counted.
- Rollup: jobs minute task at minute 7 of each hour reads yesterday and today with the
  `analyticsSql` binding and replaces those rows in `stats_daily` (core `form-events.ts`,
  db `stats-rollup.ts`, jobs `stats-rollup.ts`). Deleting a form, project or workspace
  deletes its rows.
- Database: migration 0019 adds `stats_daily` (unique per workspace, resource and day;
  checks on counts and the questions object). Applied locally only.
- Env and secrets: new secret `SELF_VISIT_KEY` for the app and pages Workers (32 random
  bytes, base64; `secrets/.env` has a local value, `.env.example` the names
  `SELF_VISIT_KEY`, `PREVIEW_SELF_VISIT_KEY`, `PRODUCTION_SELF_VISIT_KEY`; CI generates
  one). New bindings, no secrets: pages `EVENT_LIMIT` (rate limit) and `FORM_EVENTS`
  (dataset `papertwig_form_events` or `_preview`); jobs `FORM_EVENTS_SQL` and
  `FORM_EVENTS_DATASET`. No dependencies added.
- Evidence: `pnpm check`, `typecheck`, `test` 1290/1290 (was 1243), `test:db` 283/283 (was
  275), `build` (only the known vinext SOURCEMAP_BROKEN lines). New unit tests: core
  `form-events.test.ts` (body schema incl. hostile keys and limits, data points, rollup SQL
  and dataset name check, row parsing, funnel maths), `self-visit.test.ts` (link expiry,
  forged and other-workspace links and cookies), pages `events.test.ts` (host, origin, rate
  limit, size, unknown form, foreign questions dropped, owner cookie, `/api/self`), submit
  tests (complete only for accepted non-spam, non-duplicate, not the owner), jobs
  `stats-rollup.test.ts` (paging, cut-short drop, query errors). DB `form-stats.db.test.ts`
  (replace not add, wrong workspace or form dropped, caps, checks, tenant guard, cascades).
  E2E new `analytics.spec.ts` (3): the live page's event sequence and none from the
  preview; the owner's link (clean URL, cookie flags, forged link no cookie, off-site 404);
  the Analytics tab's states, periods by keyboard with focus ring, no sideways scroll at
  390 and 1440 px. `form-publish.spec.ts` and `qr.spec.ts` updated for the `/open` link.
  Looked at at 390, 1280 and 1440 px (with data, empty, focus).
  A waitlist's 7 form tabs fit at 1024, 1280 and 1440 px. Full `pnpm e2e` with `pnpm dev`
  stopped: 130/130. The first full run failed `form-uploads.spec.ts` "a typed signature"
  (2 in 3 alone, the same with main's renderer and public form): it typed before React
  hydrated. It now waits for `form[data-ready]` like its neighbours; 6/6 alone, then the
  full run.
- `pnpm dev`: all three servers start; at minute 7 the local jobs Worker logs a
  `stats.rollup` error (`analyticsSql` is remote only) and the webhook sweep still runs.
- Not tested: real Analytics Engine writes and `analyticsSql` reads (needs a preview
  deploy, owner approves); `SELF_VISIT_KEY` not yet set on the four deployed Workers (app
  and pages, preview and production). The acceptance box in the phase file is left for
  after the preview check.

- Preview deploy of #49 (run 49238307978, 2026-12-14): migration 0019 applied, smoke
  check passed; a visit to the live preview waitlist got 204 for view, seen and start and
  the points are in `papertwig_form_events_preview`. The 08:07 rollup failed
  (`AnalyticsSQLAPIError`, 422): the SQL API drops a plain column given an alias and
  refuses the alias in GROUP BY. Fix (branch `rollup-sql-aliases`): the query selects
  `blob1`-`blob4` as they are, `dailyStats` and the cut-short check read those names, and
  the log keeps the API's message. The generated query, run with `cf sql query` on the
  preview dataset (times written in; the CLI cannot send `$since`/`$until`), gave one
  entry through `dailyStats`. After #51 deployed (`32eac32`), the 09:07 UTC rollup logged
  `stats.rollup` ok (3 rows read, 1 written, none dropped), so the binding takes
  `$since`/`$until`; preview `stats_daily` has the waitlist's row (2 views, 1 start, `q1`
  seen 2, passed 0), and the owner saw the same on the preview Analytics tab. Slice 7's
  acceptance box is ticked.
- Follow-up (branch `self-link-referrer`): on preview, `/api/self` answered
  `referrer-policy: strict-origin-when-cross-origin`: the proxy's headers replace a route's
  own, so the route's `no-referrer` was lost. Nothing leaked (the signed URL is never a page,
  so never a referrer), but the code claimed otherwise. `securityHeaders` now gives
  `/api/self` `no-referrer`; unit test, and `analytics.spec.ts` checks the header as sent
  (failed without the fix). `check`, `typecheck`, `test` 1291/1291, `build`, e2e analytics
  and security headers pass.

## Phase 5 slice 6: themes, fonts and logo, 2026-12-14

- Build tab › Design (was "Coming soon"): presets (Default, Midnight, Forest, Sand, Lilac),
  background and button colours (picker and `#rrggbb` text), a font (Inter, DM Sans, Space
  Grotesk, Nunito, Lora, Playfair Display, Fraunces), a logo (a form picture, wide ones
  kept in shape, on every page and the ending) and "Back to default" (keeps the logo).
  Free on every plan (owner). Saved in the draft's `settings.theme`, live at the next
  publish; the preview shows it at once. The hosted page, the embed, the password, closed,
  full and answered screens, select lists and the date picker all follow it. DECISIONS
  2026-12-14; ARCHITECTURE (Themes).
- Core `form-theme.ts` (no Zod): presets, fonts, `themeColours` (every colour worked out
  from the two choices, text at 4.5:1 or more, nothing refused; the button colour may move a
  little and the builder says so). `form.ts` schema (hex only, fonts from the list, logo a
  uuid); the logo is in `formPictures`, so publish checks it is the form's own. ui
  `theme-style.ts`, `theme.tsx` (context for portaled popups), `form-fonts.css`, `FormLogo`.
- Dependencies (owner approved): `@fontsource-variable/` dm-sans, space-grotesk, nunito,
  lora, playfair-display 5.3.1 and fraunces 5.3.2, OFL-1.1, in `packages/ui`. About 1.7 KB
  gzipped of `@font-face` CSS on the pages and app; font files load only when used.
- Database: no change. Env and secrets: nothing new for any Worker.
- Evidence: core `form-theme.test.ts` 35 (every preset, 3,000 random background and button
  pairs and 1,000 single colours by fast-check, mid greys and extremes: every text pair at
  4.5:1 including muted fills, button hover and text on the text colour, edges and ring at
  3:1; colours refused unless `#rrggbb` lower case, incl. CSS injection attempts; unknown
  fonts and prototype keys; settings round trip; logo in the publish picture check). ui
  `form/theme.test.ts` (each font's family matches its package's CSS, `form-fonts.css`
  imports only the list and nothing remote, `themeStyle` output, no red fills on themed
  pages). E2E new `theme.spec.ts` (2): preset by keyboard with a visible focus ring, font,
  a typed colour (a bad one refused with a message), logo; preview at once; live page
  unchanged until publish; then the page, the embed and the dropdown's portaled list in the
  theme, computed text readable (title, badge, buttons, error), focus ring by keyboard, only
  Fraunces' files requested among the choices, screens at 390 and 1440 px with no sideways
  scroll; a closed form's message in the theme with the logo; back to default. Builder
  Design panel looked at at 1440 and 390 px. `form-builder.spec.ts` updated (Design tab).
  `pnpm check`, `typecheck`, `test` 1243/1243, `test:db` 275/275, `build`.
- E2E at first ran with a scratch config without the app dev server (a stale one held
  :5173): 94/94. After the jobs fix, the full `pnpm e2e` (with `pnpm dev` stopped) passed
  127/127, `design`, `form-renderer` and `shell` included.
- Not tested: a real phone, Safari and Firefox (Chromium only), right-to-left text, very
  tall logos (they are capped at 40 or 48 px high), anything on preview or production.

## Phase 5 slice 5: QR codes, 2026-12-14

- Share tab › QR code, for published forms and waitlists: a preview, downloads as SVG and
  as a 1024 or 2048 px PNG. Free gets the plain black-on-white code. Starter and up
  (`qrStyle`, new in `PAID_FEATURES`) design it: four presets, dot shapes (square,
  rounded, dots, classy), corner shapes (square, rounded, circle), dot, corner and
  background colours, a caption band (24 characters) and a logo uploaded like other form
  pictures. Colours that would not scan show a message, Save turns off and the preview
  keeps the last design that scans. "Back to plain" clears it. Saved at once, not
  versioned; a saved design is not drawn on Free. DECISIONS 2026-12-14; ARCHITECTURE (QR
  codes, Upload).
- Core `qr-rules.ts` (no Zod; drawing) and `qr.ts` (schema, `checkQrSave`,
  `effectiveQrStyle`); `contrast.ts` moved from ui to core (ui re-exports it). Migration
  0018 (`form.qr_style`), applied locally. Db `form-qr.ts`. Pages `/files/<id>` sends
  `Access-Control-Allow-Origin: <APP_URL>` on pictures only, so the builder can embed the
  logo in a PNG.
- Changed from the approved plan: contrast floor 7:1, not 4.5:1, and timing and alignment
  modules always square, both because the decoder sweep failed without them (DECISIONS).
  No warning about slugs: they never change.
- Dependencies (owner approved): `qrcode` 1.5.4 (core; encoder only), `@types/qrcode` 1.5.6
  and `jsqr` 1.4.0 (dev). Client cost: about 10 KB gzipped (qr-rules with the encoder,
  measured with esbuild), in the builder's chunk only; Zod stays out of it.
- Env and secrets: nothing new for any Worker. The pages Worker reads `APP_URL`, which it
  already has; without it pictures still serve, only the logo in a PNG fails.
- Evidence: core `qr.test.ts` 37 (presets, light on dark, 7:1 edge both sides, any colour
  pair by fast-check, hex, shapes, caption, the plan check, Free ignores a saved design,
  logo data URLs only (no SVG), error correction M and H, logo within 22% and dots under
  it left out, quiet zone, caption escaped, every shape pair). Db `form-qr.db.test.ts` 5
  (save, read, null; own picture as logo; another form's or workspace's picture, an answer
  file or a made-up id refused with the old design kept; another workspace cannot read or
  change it; missing form). Pages `files.test.ts` 3 new (the app may read a picture; never
  a visitor's file; no header without APP_URL). E2E new `qr.spec.ts` (4): every preset and
  every dot × corner pair at the lowest contrast, with a caption, with and without a dark
  logo, at 300 to 2048 px, decodes to the link (jsqr); Free: a draft says publish first, a
  published form's preview, SVG and 2048 px PNG all decode to its link, no designer,
  keyboard focus with a visible ring, screens at 390 and 1440 px; a design saved in SQL
  is not drawn on Free; a waitlist's code decodes to its link. `pnpm check`, `typecheck`,
  `test` 1165/1165, `test:db` 275/275, `build`.
- Starter checked by hand: `PLAN` set to `starter` locally and a throwaway spec (deleted,
  `PLAN` reverted): preset saved and kept on reload, white and grey dots refused with the
  message and the old preview kept, a logo uploaded and drawn after reload (read from the
  pages host), caption, PNG at 2048 px and SVG both with the logo decode to the link, dots
  and circle corners decode, preset by keyboard, back to plain. Screens at 390 and 1440 px
  (again after the full run, same way).
- Full `pnpm e2e`: 124/125; the one failure was an older test (`form-uploads` typed
  signature, waiting for the `/uploads` reply, the same file as last slice's flaky run),
  which passed alone (7/7). Not a clean full run.
- Not tested: a real phone camera (jsqr only), printing, anything on preview or
  production, the logo on a deployed pages host (CORS checked locally between :4301 and
  the project's :4302 host only).

## Phase 5 slice 4: outgoing webhooks, 2026-12-14

- Settings › Webhooks (owner only): add an https endpoint (within `plans.ts`; Free has
  none, so every workspace today sees "Webhooks come with Starter and Pro"), signing
  secret shown once, new secret, turn off or on, delete, and each endpoint's last 50
  deliveries with "Send again". Event `form.response.created` for accepted responses to
  forms and waitlists, signed with Standard Webhooks (`standardwebhooks` 1.3.0, owner
  approved). Submit writes a `webhook.fanout` outbox row only on a plan with webhooks and
  an active endpoint; the jobs Worker's minute task sends up to 12 due deliveries and
  retries after 1, 5, 30 min, 2 h, 8 h, then `failed`. Private and local addresses are
  refused on save, before each send, and after a DNS over HTTPS lookup of every address;
  redirects are never followed. Migration 0017 (`webhook_endpoint`, `webhook_delivery`).
  DECISIONS 2026-12-14; ARCHITECTURE (Outgoing webhooks).
- Env: new secret `WEBHOOK_ENCRYPTION_KEY` (32 random bytes, base64) for the **app** and
  **jobs** Workers only; read on its own, so a missing key breaks only webhooks. Local:
  added to `secrets/.env` (generated, value never shown); CI writes a throwaway one;
  `.env.example` and COMMANDS list it. Deployed: set with `cf` on 2026-12-14 (owner
  approved) on `papertwig-app-preview`, `papertwig-jobs-preview`, `papertwig-app` and
  `papertwig-jobs`; one new value per environment, shared by its app and jobs Workers;
  the owner's copies are `PREVIEW_`/`PRODUCTION_WEBHOOK_ENCRYPTION_KEY` in `secrets/.env`.
  `cf workers secrets list` shows the name on all four.
- Evidence: core `webhook.test.ts` 77 (URL rule incl. hex, octal, one-number and short
  loopback, mapped and NAT64 IPv6, our domains; public-address ranges; retry waits;
  secret format; the reference library verifies our signature and rejects another secret
  or a changed body; body shape). Jobs `webhook-send.test.ts` 17 (DNS answers and CNAME,
  a 302 to 127.0.0.1 never followed, a host resolving to any private address never
  called, a stored address no longer allowed sends nothing, 5xx, 410, timeout, network,
  retry a minute later, failed after the sixth try, plan, off, deleted response, deleted
  endpoint, a read failure not stopping others, no URL, token or answer in logs) and 2
  fanout handler tests; pages `submit.test.ts` 2 (no key on Free, key and enqueue on
  Starter). db `webhook.db.test.ts` 12 (limits 0/1/5, two creates at once take one place,
  secret sealed and bound to its endpoint, rotate, another workspace cannot list, change,
  delete or replay, cascade with endpoint and workspace, fanout job only when plan and
  endpoint allow and not for spam or over the cap, one delivery per active endpoint within
  the limit and once, claims never overlap across two connections, response read as it
  is now, a stale outcome never overwrites a replay, 30-day cleanup keeps pending ones);
  the tenant guard covers both tables. E2E new `webhooks.spec.ts` (4): Free page and no
  add form; an SQL endpoint's log, "Not sending on Free", turn off, delete with its log,
  another workspace sees nothing, keyboard focus; a real submit on Free writes no job;
  signed out to sign-in. Screens at 390 and 1440 px. `pnpm check`, `typecheck`, `test`
  1123/1123, `test:db` 270/270, `build`.
- Paid UI checked once by hand: `PLAN` set to `starter` locally, a throwaway spec (deleted)
  added a webhook (four private or own addresses refused with the field kept), saw the
  secret once (gone on reload), made a new secret, replayed a failed delivery; then
  reverted. It found a bug, now fixed: adding the last allowed webhook re-rendered the page
  as full and dropped the secret before it showed.
- Full `pnpm e2e`: 119/121, then 120/121; each run failed one different older test
  (`waitlist-owner` with `net::ERR_NETWORK_CHANGED`, then `form-uploads` signature with
  display-link errors), and each file passed alone on rerun (3/3, 7/7). Not a clean full
  run.
- Not tested: a real delivery to a real receiver (the jobs Worker does not start under
  `vite dev`, open issue below; e2e does not run it); anything on preview or production;
  DNS over HTTPS from Workers; the Free plan's 50-requests-per-run limit in practice.

## Phase 5 slice 3: streamed CSV exports, 2026-12-14

- Responses › Export CSV (new): the Inbox, oldest first, one column per question across
  versions (removed ones marked), hidden fields, file names; on the unsearched Inbox only.
  The waitlist export now streams too, in joining order. Both in batches of 500 through
  `lib/csv-download.ts` and platform `streamFromDb` (its own connection, closed at the end,
  on cancel or on failure; a failure errors the download). Core `csv.ts` holds the formula
  rule, now shared. Migration 0016: `upload (workspace_id, submission_id)` index.
  DECISIONS 2026-12-14; ARCHITECTURE (CSV exports).
- Env and secrets: nothing new for any Worker. No new dependency.
- CPU: 1.7 s per 100,000 responses (24 MB) measured locally. Fine on Workers Paid (30 s
  default); on Free (today) only a few hundred responses fit in 10 ms, so a bigger export
  fails with 1102 until the move to Paid. Not measured on Workers itself.
- Evidence: core `response-export.test.ts` 16 (columns across versions, every formula
  start in answers, hidden fields and labels, quotes, line breaks, emoji, address,
  contact, signature, files) and the waitlist's 15 (byte-identical output); platform
  `db.test.ts` 5 (pieces in order, nothing read before asked, a failure errors the
  stream and closes once, cancel closes); db `response-export.db.test.ts` 8 (versions,
  Inbox only, every row once across batches, rows a microsecond apart, own files, other
  workspace) and the waitlist's tests now read in batches (10,000 entries, every one once).
  E2E new `response-export.spec.ts`: 1,200 SQL responses plus one through the form
  download as one file (header, 1,201 rows in order, the one in Spam left out, the
  formula escaped, no `content-length`, so streamed), no button on Spam, a search or an
  empty form; another workspace 404; signed out to sign-in. `waitlist-owner.spec.ts`
  passes unchanged. Screens at 390 and 1440 px. Full `pnpm e2e`: 117/117 on the first run.
- Not tested: an export on Workers itself (preview), a browser cancelling part way (unit
  test only), opening the files in Excel or Numbers.

## Phase 5 slice 2: badge and signup attribution, 2026-12-13

- The "Made with **papertwig**" text already in the renderer's corner (owner's mockups) is
  now the badge: a link to `APP_URL/?utm_source=badge&utm_medium=form`, new tab,
  `rel="nofollow noopener noreferrer"`. On the form, its ending, embeds, and the password,
  closed and full screens; plain text in the builder's preview. Every plan for now; hiding
  it is Phase 6 (builder hints say so). PRODUCT.md's "Powered by Papertwig" now matches.
- Signup attribution without a cookie: landing `?utm_source=badge` → `/sign-in?from=badge`
  → both sign-in forms (and "Send it again") carry it → Better Auth's `newUserCallbackURL`
  `/sign-in/welcome?from=badge`, used only for an account it just created → welcome sets
  `user.signup_source` once, within an hour of signup, then the dashboard. Migration 0015
  (nullable column). Signups by source: query in COMMANDS. Privacy notice says so.
  DECISIONS 2026-12-13.
- Env: `APP_URL` is new to the **pages** Worker (the jobs Worker already has it; not
  secret). Dev: fixed `http://localhost:5173`. Local build and e2e: `secrets/.env`
  `APP_URL=http://localhost:4301` (added locally; CI writes it too). Deployed: owner sets it
  with `cf` on the preview and production pages Workers, value = that environment's app
  origin. App Worker: nothing new.
- Evidence: core `badge.test.ts` 34 (source allow-list, callbacks, APP_URL origin rules,
  link), db `signup-source.db.test.ts` 5 (once, never overwritten, one hour, own row only),
  `auth.db.test.ts` 2 new (Better Auth sends only a new account to `newUserCallbackURL`; a
  foreign one is refused). `pnpm check`, `typecheck`, `test` 999/999 (one fewer than
  mid-slice: the contrast scan runs once per source file and one was removed),
  `test:db` 250/250, `build`. E2E new `badge.spec.ts` (2): badge link, rel, new tab and
  accessible name on the hosted form, its ending, an embed and the password screen; keyboard
  focus with a visible ring; plain text in the preview; landing → `/sign-in?from=badge`; a
  new account via the badge gets `badge`, an existing account signing in via it does not, a
  made-up source is ignored, signed out welcome goes to sign-in. `embed.spec.ts` checks the
  badge inside the frame and that the frame still fits. Screens at 390 and 1440 px
  (`test-results/badge-*.png`). Contrast: muted text on card is covered by the token test.
  Full `pnpm e2e`: 116/116 on the first run.
- Not tested: Google sign-in through the badge (no test covers the Google route's new
  `from`; Better Auth's OAuth callback uses `newUserCallbackURL` only for a new account, read
  in its 1.7.29 source); the closed and full screens (same frame as the password screen,
  which is tested); anything on preview or production.

## Waitlist link confirms on opening, 2026-12-13

- Owner's request: the emailed link confirms by itself, no button press. The confirm page
  posts its own form once it runs in a browser; a plain fetch (mail scanners) confirms
  nobody; without JavaScript the button stays. A failed try comes back `status=failed`
  and the page waits for the button, so it never loops. No migration, no email change, no
  new env. DECISIONS 2026-12-13 (reverses Phase 4 slice 2's button); ARCHITECTURE.
- Evidence: `verify.test.ts` 20/20 (a dead link now returns `failed`). E2E: every test in
  the five waitlist specs passed in the full run (see slice 1 below): a request like a scanner's leaves the entry unconfirmed, opening the
  link in a browser confirms and shows "Thanks for confirming", a second email confirms by
  the button by keyboard with JavaScript off; the other specs now confirm by opening the
  link; "Didn't sign up? Remove this email" runs with JavaScript off.
- Not tested: a real mail scanner, and the `failed` message on the page (unit-tested route
  only); anything on preview or production.

## Phase 5 slice 1: embed loader, 2026-12-13

- Customers paste a snippet from the Share tab: `<div data-papertwig-form="slug">` (inline)
  or `<button data-papertwig-popup="slug">` (dialog), plus `<script src="<project
  host>/w.js" async>`. `/w.js` is a stub (cached 5 min) that loads `/w/<hash>.js` (cached
  a year); a rollback of the pages Worker brings back the old pointer and file. The loader
  (`apps/widget`, built by a Vite plugin in pages' config, so `cf build` gets it too) makes
  an iframe of `/embed/<slug>`, the hosted form without its full-window layout, and sizes it
  from the form's height messages. ARCHITECTURE (Deployables); DECISIONS 2026-12-13.
- Allowed sites (owner; PR #42, after PR #41 had merged; checked by the owner on preview): Settings › Access, "Allowed sites for
  embedding", up to 10 (`example.com`, `*.example.com`; `http://` only for localhost).
  Empty means any site. The pages proxy reads the live form for `/embed/<slug>` and sends
  `frame-ancestors` with those sites (`'none'` for unknown forms or a failed read), so
  browsers refuse the embed elsewhere. Live from the next publish; no migration. The Share
  tab says where embeds may show. Only `/embed/*` may be framed; every other pages path is
  still DENY. A form with a password shows "Open this form" (new tab) when
  embedded, and "one response per browser" holds only on the hosted page (the site's
  `SameSite=Lax` cookies do not reach a cross-site frame). An ending's redirect becomes a
  "Continue to" link (`target="_top"`) inside a frame.
- Env and secrets: nothing new for any Worker. New dev dependency `vite` 8.3.8 in
  `apps/widget` (owner approved; same version pages uses).
- Evidence: `pnpm check`, `typecheck`, `test` 951/951 at the commit (16 new in this slice: widget messages 7, pages
  loader 3 and security headers 3, core snippets 3),
  `pnpm build`. Loader 1,421 bytes gzipped (budget 5,120; the build fails above it,
  checked by lowering the budget). vinext advisories checked: none new. `pnpm e2e` with the
  waitlist change: 111/113 on the full run; the two failures (`projects` row menu, and
  the first `form-renderer` steps test, which also failed in the first full run) passed
  22/22 on rerun. That renderer test is the first to load the app dev server's
  `/dev/form`; a warm-up flake is likely but not proven. New `embed.spec.ts` (4): inline embed
  fits its form before and after submitting, a forged height message is ignored, the
  response is stored, a password form links out; popup from a button added after the
  loader ran (single-page app), Escape inside the form and the backdrop close it, focus
  returns, the close button by keyboard; a blocked `/w.js` or a 500 bundle leaves the page
  with no errors and no frame, a throwing bundle leaves the page's own script running, two
  copies of the script make one frame. Screens at 390 and 1440 px (inline and popup on a
  page with hostile CSS, which does not reach the popup).
- Allowed sites evidence: core `embed-sites.test.ts` 8 (entries as typed, 32 refused
  ones including `;`, quotes, spaces, `'none'`, IPs, paths, `http://` on public hosts;
  the header value; the 10-site cap), pages `embed-policy.test.ts` 3 and two more
  `security-headers` cases. E2E `embed.spec.ts` 5/5, new: a bad entry is flagged; with
  `example.com` and `*.example.org` the customer's page gets Chrome's refusal while the
  hosted link still loads; adding `customer.localhost:4399` shows it; emptying gives `*`.
  Gates after this change: `check`, `typecheck`, `test` 964/964, `build`; full `pnpm e2e`
  113/114, the one failure (`form-uploads` typed signature: it clicks before the page is
  ready) passed 7/7 twice on rerun.
- React app on preview (owner, 2026-12-13, an online React sandbox; the loader added from
  `useEffect`): the inline form showed at its full height, a form React rendered after a
  click showed, and the popup opened and closed. Not supported: sites that send
  `Cross-Origin-Embedder-Policy` (StackBlitz previews do). Checked locally against preview:
  with `require-corp` the browser blocks `/w.js`, so nothing shows; with `credentialless`
  it blocks the form's frame. Making the frame load would need that header on `/embed/*`,
  and Turnstile and other outside resources would have to allow it too; not now.
- Google Sites on preview (owner, 2026-12-13, Insert › Embed › Embed code, inline and
  popup snippets): the form showed and the owner reported it works. Google Sites puts
  the code in its own frame, so the form ran one frame deeper than on a normal site.
- Not tested: a redirect ending inside a frame (paid plans only; code path untested);
  Firefox and Safari; anything on preview or production.

## Phase 4 exit gate: abuse test on production, 2026-12-13

Black-box probes against our published waitlist (`test-project.papertwig.link/papertwig`)
from the owner's machine with curl. No entry was stored and no email sent: every join
used a fake Turnstile token, which is refused before anything is written.

- Production checks first: both deploys ran on `94b42ed`. `papertwig.com` serves the app
  (home, `/privacy`, sign-in). Live tails of both pages Workers showed
  `test.papertwig.link` reaching only `papertwig-pages` and `test--preview.papertwig.link`
  only `papertwig-pages-preview`, so the production route does not take preview hosts.
  Google sign-in redirects with the production client and
  `https://papertwig.com/api/auth/callback/google`. A sign-in link for an address not in
  `SIGNUP_EMAILS` shows the usual "check your email" page and logs `auth.signup_closed`
  (nothing sent).
- Join (`POST /submit`): cross-site Origin 403, no Origin 403, bad form slug 400, unknown
  form 404, 2 MB body 413, broken JSON 400, missing email 400 naming the question, fake
  Turnstile token 403, Cloudflare's always-pass test token 403 (production checks the
  real secret). Page headers: CSP `frame-ancestors 'none'`, `X-Frame-Options: DENY`,
  `nosniff`, no-store; real Turnstile site key; no analytics beacon.
- Confirm and leave: cross-site POST 404 on both; a made-up token goes back to its link
  without changing anything; a malformed token gives `status=invalid`; `GET
  /verify/leave` is 405 (opening a link deletes nothing). The status page for a made-up
  token says only "This link no longer works".
- A `<script>` in `?ref=` is not echoed into the page.
- **Finding: the per-IP rate limit never refused anything.** 12 sequential and 40
  parallel joins (limit 10 a minute) all reached Turnstile and got 403, none 429; 25
  quick confirm POSTs on production and on preview all went through, none `status=busy`.
  Cloudflare documents the binding as approximate and per location, but 0 refusals in
  over 100 requests from one machine is more than that. The deployed version's bindings
  are right (`cf workers versions get latest`: `SUBMIT_LIMIT` namespace 3603, 10 per 60 s;
  `UPLOAD_LIMIT` 3601, 20 per 60 s) and the join, confirm and leave routes all pass
  `allowSubmit` keyed by `cf-connecting-ip`. Cause unknown. The binding was never tested
  deployed before (Phase 3 slice 7 used a stand-in). Impact is limited (joins still need Turnstile;
  confirm and leave tokens are 256-bit), but there is no throttle on load or on the
  confirm and leave endpoints. Mitigated the same day: the owner added a zone
  rate-limiting rule on `papertwig.link` (more than 8 POSTs to those paths in 10 s from
  one IP: blocked 10 s; DECISIONS 2026-12-13). 30 parallel confirm POSTs then gave 15
  redirects and 15 Cloudflare 429s. The binding's failure is still unexplained.
- One of 25 confirm POSTs returned no redirect once; a repeat of 25 with a live tail gave
  25 redirects and no errors. Not reproduced.
- Our published waitlist first had no privacy link; the owner set
  `https://papertwig.com/privacy` and republished, and the live page now links it.
- Owner, in a browser: a real join on production, and the confirmation email from
  `hello@mail.papertwig.com` arrived. Not tested yet: duplicate email, self-referral and plus-address tricks
  (unit and database tests cover them), leaving on production.

## Phase 4 slice 7: dogfood (privacy, leaving, production), 2026-12-13

- Any form can link to its owner's privacy notice: Settings › General, "Privacy notice
  link" (https only), shown under the public form in a new tab (`noopener noreferrer`).
  Papertwig's own short notice is the app's `/privacy` (contact `privacy@papertwig.com`),
  linked from the home page. A waitlist member can leave from their link: the status page's
  "Leave the waitlist" and the confirm page's "Didn't sign up? Remove this email" open a
  question (`?leave=1`); its button posts to `/verify/leave`, which deletes the response
  and, by cascade, the entry. No migration. ARCHITECTURE (Leaving a waitlist); DECISIONS
  2026-12-13 (slice 7).
- Production, brought forward by the owner: the app's custom domain `papertwig.com` and the
  pages route `*.papertwig.link/*` in config (production mode only), email from
  `Papertwig <hello@mail.papertwig.com>` (domain verified in Resend, EU), and production
  sign-up only for the addresses in `SIGNUP_EMAILS`. The remaining production steps are
  under Open.
- Env and secrets: new `SIGNUP_EMAILS`, app Worker, production only (cf secret; blank in
  `secrets/.env`, `.env.example` and CI's throwaway file, meaning anyone, because the local
  production-mode build asks for the name). `EMAIL_FROM` stays a text binding in the jobs
  config. Nothing new for pages.
- Evidence: `pnpm check`, `typecheck`, `test` 929/929 (core: privacy link https only and
  `settingsOf`; sign-up allowlist parsing 3; pages `handleLeave` 8: removes by hash and
  redirects without the token, dead link back to its page, bad token, token from the body
  only, rate limit back to the question, foreign origin, no origin, the app's host),
  `test:db` 243/243 (`waitlist-leave.db.test.ts` 5: a member leaves, response and entry go,
  version moves, link dead, email can join again; live unconfirmed yes, expired no; another
  project's host, unknown link and a second press do nothing; a leaving referrer keeps
  friends, a leaving friend comes off the count; two presses at once remove once.
  `auth.db.test.ts` 4 new: listed address signs up, unlisted new address gets no link with
  the same answer, an existing account still signs in, a link sent before the list makes no
  account). e2e: new `waitlist-leave.spec.ts` 2/2 (notice page; https error in the builder,
  the link on the form with its attributes, leave by keyboard from the status page, "Keep
  my place" changes nothing, link dead afterwards, remove from the confirm page, opening
  `?leave=1` alone removes nobody). Full run 110/110, build warnings only vinext's known
  ones. Screens at 390 and 1440 (leave question) and 390 (notice): no sideways scroll.
- Not tested: Google sign-up refused off the list (same user hook as the magic-link test),
  the production route's precedence over preview's (check after deploy), the custom domain
  attach by the CI token (it may need zone permissions on papertwig.com), real delivery
  from `mail.papertwig.com`, a screen reader. Known gaps: preview sign-up stays open; a
  confirmation email already queued for someone who left still goes out (dead link).

## Phase 4 slice 6: waitlist owner view, 2026-12-13

- A Waitlist tab on waitlist forms (top bar, between Share and Responses): joined,
  confirmed and to-confirm counts, the boost line, the top 10 referrers (counted, to
  confirm), and everyone in the order they get in, 50 a page (`?after=<join number>`),
  with Remove behind a confirm dialog and Export CSV. Remove deletes the person's response;
  the entry goes with it, positions are re-ranked by the job, and they can join again.
  No migration. ARCHITECTURE (Waitlist owner view); DECISIONS 2026-12-13.
- New: core `waitlist-owner.ts` (inputs, CSV, file name), db `waitlist-owner.ts`
  (`readWaitlistPage`, `readWaitlistExport`, `removeWaitlistEntry`), db `dropSubmissions`
  (split out of `deleteSubmissions`), app `forms/[formId]/waitlist/` (page, loading,
  leaderboard, remove dialog, action, `export` route). `FormBar` takes the form's `kind`;
  `listSubmissions` returns it.
- New dependency: `papaparse` 5.7.1 (MIT, owner approved) and `@types/papaparse` 5.5.2
  (dev), in `packages/core` only. Only the app Worker carries it (~25 KB, 9 KB gzipped).
- Env and secrets: nothing new for any Worker.
- Evidence: `pnpm check`, `typecheck`, `test` 915/915 (core waitlist-owner 15 new:
  columns, empty list, formula starts including `=` then a line break, quotes and line
  breaks, labels escaped, cursor and Remove inputs, file name), `test:db` 234/234
  (`waitlist-owner.db.test.ts` 11: order and paging, confirmed but unplaced with the
  waiting, gone cursor and empty waitlist, plain form and B's waitlist not found, leaderboard
  order, ties and size, refused referrals in neither count, export rows with answers and
  referrer, remove re-ranks and frees the email and kills the status link, remove twice or
  across forms and workspaces does nothing, remove from Spam, 10,000 entries: two list
  pages ~50 ms and export ~80 ms on a table with no statistics yet), `build` (known vinext
  warnings only). e2e: new `waitlist-owner.spec.ts` 2/2 (empty state, three joins on a
  phone, counts, leaderboard and order, CSV download with an escaped `=HYPERLINK` name and
  `no-store`/`nosniff`, keyboard Remove through the dialog, response gone, B gets Not found
  for page and export; a plain form has no tab, page or export). Full e2e run: 108/108.
  Screens at 1440 and 390 (list, remove dialog, after remove): no sideways scroll; the
  people table scrolls inside its card on a phone, Joined hidden there.
- Found while testing: a Server Component cannot call a function exported from a
  `"use client"` file (`tabHref` threw on render); the page writes the Share link itself.
- Not tested: Excel and Numbers opening the file (checked by reading it back with
  papaparse and in the e2e); a screen reader; the positions job re-ranking after a remove
  in a running jobs Worker (the trigger's version bump is tested). Known gap: a
  confirmation email already queued for a removed person still goes out (its link is dead).

## Phase 4 slice 5: waitlist status page, 2026-12-13

- The confirmation email's link is now also the person's status link (owner chose option
  A). Before confirming it shows the button; afterwards, with no expiry: position (or
  "working out your place" until the job runs), own link (`?ref=`) with Copy, share links
  (X, LinkedIn, Facebook, WhatsApp, email) and the phone's share sheet, counted
  referrals, places moved, friends still to confirm. An unpublished form keeps the place
  and drops the link. Migration 0014 drops `waitlist_entry_verified_clears_token`;
  confirming keeps the token. The query name is now `token` (was `t`; Cloudflare blanks
  `token` in its logs). Email text: "Confirm within 7 days. After that, this link shows
  your place...". ARCHITECTURE (Waitlist status); DECISIONS 2026-12-13, which
  also records the docs conflict found while planning (`?t=` against "never put secrets in
  query strings").
- New: core `waitlist-status.ts`, db `public-waitlist-status.ts` (`findEntryLink`, listed
  in the tenant guard's public modules), `apps/pages/app/verify/share-panel.tsx`. No new
  dependency.
- Env and secrets: nothing new for any Worker.
- Evidence: `pnpm check`, `typecheck`, `test` 893/893 (core waitlist-status 8, email 1,
  pages verify 1 new), `test:db` 223/223 (`waitlist-status.db.test.ts` 12: button then
  status with no expiry, position after the job, expired and replaced links dead, unknown
  token, unpublished, counted and pending at the waitlist's boost, refused referrals in
  neither count, a deleted friend drops out, per form, A's links dead on B's host and on
  A's other project, B's joins with A's code count nowhere, deleted entry and form),
  `build` (known vinext warnings only). Migration applied to the local dev database. e2e:
  new `waitlist-status.spec.ts` (phone: confirm, no place yet, own link, keyboard Copy to
  the clipboard, share links encoded with `noopener noreferrer`, a friend confirms and one
  does not, place and counts after one SQL statement standing in for the positions job,
  unpublished), plus waitlist-verify (old `?t=` link reads dead), -referral and -template:
  6/6. Full e2e run: 105/106; the one failure was the known flaky exit-gate file download
  timeout (files path, not touched), which then passed 2/2. Page sends
  `cache-control: private, no-cache, no-store`, noindex, referrer `strict-origin`.
  Screens at 390 (new member, placed) and 1440 (placed): no sideways scroll.
- Not tested: the real positions job filling in the place (jobs Worker `vite dev` still
  fails at start, see Open issues); that a deployed Worker's logs really blank `token`;
  the share sheet (`navigator.share`; headless Chromium has none); the share links on the
  real networks; a screen reader. Entries confirmed before 0014 (local and preview) have
  no status link.

## Phase 4 slice 4: waitlist positions, 2026-12-12

- Migration 0013 adds the `waitlist` table (one per waitlist form: `next_seq`,
  `referral_boost` default 5, positions version and queued version and time) and
  `join_seq` and `position` on `waitlist_entry`, with a backfill (`join_seq` by
  `created_at`, every waitlist due) and a delete trigger. A join takes the next
  `join_seq`; only confirmed entries get a position (`join_seq - boost * counted
  referrals`, then `join_seq`, core `rankEntries`). A confirm or a deletion of confirmed
  entries marks the waitlist; the jobs Worker's minute task queues a `waitlist.positions`
  job at most once a minute per waitlist, and the job writes only changed positions.
  ARCHITECTURE (Waitlist position); DECISIONS 2026-12-12.
- Change from the plan: ranking runs in core on the entries the job reads, not as one SQL
  window query. On a freshly filled 10,000-entry table the SQL plan turned into nested
  loops (30.7 s); now 327 ms, 30 ms when nothing changed. Debounce uses version numbers
  instead of the planned `positions_changed_at`, so a change committing just after a
  waitlist is queued is not missed.
- Env and secrets: nothing new for any Worker (jobs uses its HYPERDRIVE, QUEUE and
  OUTBOX_KEY).
- Evidence: `pnpm check`, `typecheck`, `test` 882/882 (core positions 10 new, including a
  property test; jobs handler 3 new), `test:db` 211/211 (`waitlist-position.db.test.ts`
  17: numbers from 1 per waitlist, five joins at once, rolled-back joins give theirs back,
  a repeat takes none; joining order, unconfirmed none, an unconfirmed invitee moves no
  one, ties, boosts 0/1/2/100 and out of range refused, refused referrals; a mixed list
  matches core; a join queues nothing, a confirm one job, again only after a minute and a
  change; the queued job ranks under the row's workspace; deleting an invitee or a
  referrer, unconfirmed deletes mark nothing; form delete cascades; B cannot recalculate
  A's or take its row; checks; 10,000 entries), `build` (known vinext warnings only).
  Migration applied to the local dev database: 12 waitlists, `join_seq` in
  `created_at` order for all 16 entries, every waitlist due. e2e: waitlist-template,
  -verify and -referral 6/6 (join and confirm still work).
- Not tested: the minute task and the job in a running jobs Worker. `vite dev` in
  `apps/jobs` fails at start ("Failed to load url .../core/src/index.ts") on main as
  well; `pnpm build` works. Not tested on Hyperdrive or preview. No UI here: positions
  show with the slice 5 status page.

## Phase 4 slice 3: waitlist referrals, 2026-12-12

- Migration 0012 adds to `waitlist_entry`: `ref_code` (unique), `referred_by` (same form;
  cleared if the referrer goes), `email_canonical`, `referral_counted_at` (one inbox counts
  once per waitlist), with a backfill for existing entries. `?ref=` on the form link goes
  with the join; a referral counts when the invitee confirms, unless it is the referrer's
  own inbox (plus tags, Gmail dots) or a disposable or alias domain (`mailchecker`, new
  dependency, MIT). ARCHITECTURE (Waitlist referrals); DECISIONS 2026-12-12.
- Env and secrets: nothing new for any Worker.
- Evidence: `pnpm check`, `typecheck`, `test` 869/869 (core referral 12 new, pages submit
  3 new), `test:db` 194/194 (`waitlist-referral.db.test.ts` 12: codes, same-form
  attribution, A cannot reach B, repeat join keeps referrer, unconfirmed does not count,
  self, plus and dots, disposable and relay, one inbox once, four variants confirming at
  once, deletions both ways, checks), `build` (known vinext warnings only; the list is in
  the pages confirm route only, 869 KB, 325 KB gzipped). Migration applied to the local
  dev database: the backfill matched core for plus, Gmail dots, googlemail and empty-local
  cases. e2e: `waitlist-referral.spec.ts` 1/1 (join on a phone, invitee through an
  upper-case code, not counted until confirmed, counted after, unknown code ignored), with
  waitlist-verify, waitlist-template and exit-gate (keeps `?ref=` through the password
  unlock) 9/9. Full e2e run: 104/105; the one failure was the exit-gate upload test
  timing out on the owner's file download (files path, not touched here, flaky on full
  runs before), which then passed 2/2.
- No visible UI change: a person's own link appears with the slice 5 status page.
- Not tested: a real deployed Worker's size and cold start with the list. Known gaps in
  DECISIONS (catch-all domains, many real inboxes, no IP check).

## Phase 4 slice 2: waitlist join and verify, 2026-12-12

- Migration 0011 adds `waitlist_entry` (one per form and normalised email; token hash,
  sent and verified times). A waitlist publishes only with a required, always-shown email
  question that no jump skips. A join stores the entry and a sealed
  `waitlist.verify_email` outbox row; a repeat stores nothing, answers 201 like a first
  join, and gets a new link at most every 10 minutes while unconfirmed. The jobs Worker
  sends from the monthly email allowance. `/verify?t=` shows "Confirm my email"; the
  button posts to `/verify/confirm`. ARCHITECTURE (Waitlist join and verify); DECISIONS
  2026-12-12.
- New for the pages Worker: secret `OUTBOX_KEY` (same value as app and jobs; secrets/.env
  locally, cf deployed) and the `QUEUE` producer binding. Preview and production need
  `cf workers secrets update OUTBOX_KEY --worker <pages worker> --type secret_text`
  before this deploys. Nothing new for app or jobs.
- Evidence: `pnpm check`, `typecheck`, `test` 855/855 (core waitlist 8, email 2, jobs
  handler 4, pages submit 6 new and verify 11), `test:db` 182/182 (`waitlist.db.test.ts`
  15: join, repeat with another case, cooldown and new link, confirmed gets nothing,
  five joins at once with one email, spam and over-quota, link once/expired/other
  host, A cannot reach B, cascade, checks, allowance under concurrency, publish rule),
  `build` (known vinext warnings only). e2e: `waitlist-verify.spec.ts` 2/2 (join on a
  phone, sealed link to the project's host, page changes nothing, keyboard confirm,
  link then dead, repeat join with another case shows the same page and stores
  nothing). Full e2e run: 3 failures (form-publish project table, exit-gate upload, typed
  signature) that passed 33/33 when those specs and form-submit ran twice each. Screens
  of the confirm page (confirm, busy, invalid, confirmed) at 390 and 1440.
- Not tested: a real email through Resend (jobs test uses a fake sender), the deployed
  queue binding, a mail scanner opening the link. Not checked with a screen reader.

## Navigation: plain names in the sidebar, 2026-12-12

- Sidebar: Forms, Feedback, Testimonials, Projects, Settings. Top bar: the page's h1
  (tool tile and bird name, or Projects, Settings; none on Home). No big heading under
  the bar; Home's tool cards and tab titles keep the bird names. AGENTS.md, PRODUCT.md
  and DESIGN.md say so now; DECISIONS 2026-12-12.
- Evidence: `pnpm check`, `typecheck`, `test` 822/822 (`titleFor` and the names in
  `nav.test.ts`), `build`. `e2e` 101/102 on the full run: the one failure was the typed
  signature upload timing out (form-uploads, not touched here); that spec then passed
  12/12 (each test twice). `shell.spec.ts` checks the plain names, one h1 in the top bar
  on each page, none there on Home, and the title following client navigation.
  Screens at 1440, 834 (collapsed rail) and 390: no sideways scroll.
- Not tested: the dashboard error page's h2 (no way to make a dashboard page fail in the
  e2e build). Not checked with a screen reader.

## Phase 4 slice 1: Waitlist template, 2026-12-12

- vinext advisories checked at the start of the phase: none new since 2026-10-14; we
  run vinext 1.4.7, `@vinext/cloudflare` 1.5.0, `@vitejs/plugin-rsc` 0.5.41.
- `core/form-templates.ts`: `blank` and `waitlist` give a kind and a fresh draft.
  Waitlist: email (required), name (optional), ending "You're on the waitlist!" with
  confetti and share links. `CreateFormInput` takes `template`; `createForm` stores
  `kind`; `listForms` returns it. No migration (the column is from 0004).
- Forms page: Blank form and Waitlist cards in the empty state (header "New form"
  hidden until a form exists); the New form dialog starts with the same two choices;
  "Waitlist" tag on list rows. DECISIONS 2026-12-12.
- Evidence: `pnpm check`, `typecheck`, `test` 820/820, `test:db` 167/167, `build`
  (known vinext warnings only), `e2e` 102/102 including the new
  `waitlist-template.spec.ts` (keyboard pick from the empty state, name swap, builder
  questions, kind in the database, publish, a visitor joins on a phone and sees the
  thank-you page, list tag; top bar `?new=1` with no form). Screens checked at 1440 and
  390 (empty state, dialog, list, live form, thank-you page); no sideways scroll.
- Not done here: slices 2 to 7. Not checked with a screen reader or on a real phone.

## Arrow keys between questions, 2026-12-12

- Visitor's form and Preview dialog: down and right go on (checked like OK, never
  submit), up and left go back; radios, dropdowns, slider and long text keep their
  arrows; one-line text boxes give up up and down only. Builder preview: the arrows walk
  the question list and the list and settings follow; corner arrows and OK there now
  move the selection too. DECISIONS 2026-12-12, Arrow keys move between questions.
- Evidence: `arrow-keys.test.ts` (4 tests); e2e renderer, builder and exit-gate specs
  26/26 with a new arrow-key test in each of the first two; `pnpm check`, `typecheck`,
  `test` 807/807, `build` pass. Not checked with a screen reader or on a real phone.

## Logic tab matched to the owner's mockups, 2026-12-12

- Layout at 1440: 264px question list ("With logic" filter, type tile, red "!" for a
  problem, blue rule count, eye for show-if, endings below), Map | List switch with the
  "N rules jump backwards" warning (opens the first one), and on the map a 380px panel.
  Below 1280px: a question menu, the map (60vh) and the panel under it; phones open the
  map at 70% at least and pan it.
- Map: own HTML/SVG on the dotted canvas; question cards are buttons (selected has an
  ink border), grey next steps, blue jumps on the right with what they check, dashed red
  backward jumps on the left ("ignored"), endings side by side, legend, zoom −/+/fit and
  drag to pan. Arcs widen so their labels clear the cards. `@xyflow/react` removed.
- Panel: question header; "After this question" rule cards (Rule N with ⋯ Move up, Move
  down, Duplicate, Add a calculation, Delete; Go to; when, and | or, + Condition; Also
  calculations), Add rule, "All other cases go to"; "Show this question" with its
  conditions; "On answer" calculations, or a link to add a variable in Settings. Values
  that are formulas are built from compact menus under the line.
- List: rules table by question (Shown, Rule N, Other cases, On answer; Go to pills with
  "Backwards · ignored" or "Never jumps"; Also in words; ⋯ Edit and Delete), then the
  variables table (Starts at, Changed by). Empty state when no question has logic.
- Core: `form-logic-view.ts` (rule slots, fallback, on-answer helpers) and
  `form-logic-text.ts` (conditions and calculations in words), with tests; graph edges
  carry their rule index.
- Evidence: `pnpm check`, `typecheck`, `test` 802/802, `build` (known vinext warnings
  only). e2e: builder and exit-gate specs 13/13 with the new controls (rule, option
  picker, fallback, List view, Edit); full suite 94/99, the 5 failures being four
  renderer tests whose dev-server page load was aborted while I edited core files during
  the run, and the phone file test timing out; those two specs then passed 16/16. Screens compared with the mockups at 1440 (map,
  panel, list), 834 and 390 (map, panel, list); no sideways scroll at 390, 834 or 1440;
  a map card picked by keyboard; every panel edit saved with no page errors (scratch
  checks, not in the suite).
- Not done: "ends with" (no such operator; DECISIONS), drag to reorder cards (Move up and
  down instead). Long conditions on another question wrap to a second line in the 380px
  panel. Not checked on a real phone or with a screen reader.

## Builder matched to the owner's mockups, 2026-12-12

- Build at 1440: 264px list (number turns into the drag handle, type tile, title), the
  preview on a canvas with Desktop/Mobile and Restart, a 340px panel (Question | Design,
  then Question N with Duplicate and Delete, type menu, switches, list editor, button
  label, prefill, logic summary with Then go to and Add rule, recall hint). Add-question
  palette in four columns with search, arrow keys and Enter.
- Tablet (768 to 1279px): a bar with the Questions drawer, ‹ the selected item › and
  Add; the preview (560px tall at most); the panel below it in two columns. Phone (under
  768px): chips 1…N, endings and +; the preview fills the screen; a short panel names the
  selection with Edit, which raises the full panel (Question N | Design, Duplicate,
  Delete, Done) and returns focus to Edit on Done.
- Visitor's form (also the preview): the mockups' stage (560px column, number and arrow
  before the title, underline inputs, lettered choice rows, OK button with "press Enter",
  corner arrows, "Made with papertwig"). Choice inputs are invisible and stretched over
  their row, so a tap anywhere hits the real control.
- Settings tab: 248px nav, an 820px column of white cards with 56px rows (General,
  Display, Emails placeholder, Access, Hidden fields & variables, Link preview with a
  preview card). PRO and STARTER tags on paid rows, explanations in (?) tooltips.
  Workspace settings (`/dashboard/settings`) now use the full width.
- Core: `changeType`, `duplicateEnding`, `usesOf` in `form-edit.ts`, with tests.
- Evidence: `pnpm check`, `typecheck`, `test` 775/775, `build` (known vinext sourcemap
  warnings only), `e2e` 99/99 (two runs: the first failed 6 on hidden radios and a
  too-broad label locator, both fixed, then the suite passed). Screens compared by
  screenshot against the mockup HTML at 1440 (question, add question, ending, settings),
  834 (question, ending, drawer) and 390 (collapsed and editing). No new dependencies.
- Not done: themes in the Design tab (Phase 5), emails (Phase 6), verify email, loading
  screen, hiding the badge, the @ recall picker, letter-key shortcuts for choices, the
  logo and cover placeholders on the stage. Not checked on a real phone or with a screen
  reader.

## Builder refresh and exit gate, 2026-12-12

- Full-screen builder: route groups `(app)` (sidebar shell) and `(builder)` (builder and
  responses), URLs unchanged; dashboard pages full width (1080px cap removed). Top bar:
  back, name, Draft/Live, tabs Build, Logic, Settings, Share, Responses, Saved, Preview
  (dialog with the visitor's view), Publish. Tabs switch in place; `?tab=` follows.
- Build: question rows (number, type icon, title, logic and problem marks, ⋯ menu with
  Duplicate and Delete, drag handle), endings below with Make default; add-question
  palette (20 types in four groups, search, arrow keys and Enter); live preview is the
  public renderer in `editing` mode (titles and descriptions and ending text edited in
  place, Desktop/Mobile width, Restart, answers not saved); right panel Question | Design
  or Ending | Design (Design: themes placeholder). Below 1280px: see the section above.
- Logic tab: replaced on 2026-12-12 (see the Logic tab section above).
- Settings tab: General (name, layout, sections), Display (progress bar, auto-advance,
  arrows; privacy note; branding placeholder), Access (accept responses, close on a date,
  close after N, one per person, password with the Starter badge, verify email
  placeholder), Emails (placeholder), Hidden fields & variables, Link preview (title,
  description, share image and favicon with the Starter badge, a preview card). No
  Language. Share tab: link with copy and open, share links once live, embed and QR
  placeholders.
- Question settings: button label (steps), prefill from link, only business emails.
  Endings: cover picture, button or redirect (Starter), confetti, share buttons.
- Public page and submit: password prompt (plain HTML form to `/unlock`, rate limited,
  HttpOnly cookie; questions never sent while locked), closed, full and already-answered
  states, prefill from the link, link-preview metadata, paid features dropped for plans
  without them. Submit checks the unlock cookie, closed and answered (after the
  idempotency check), the cap inside the store's transaction, and sets the answered
  cookie. Migration `0010_form_password` (applied locally).
- Evidence: `pnpm check`, `typecheck`, `test` 768/768 (one run of five had one failing
  test that did not repeat in four reruns; not identified), `test:db` 166/166 (response
  cap race across three connections, password isolation, ending covers), `build` (known
  vinext sourcemap warnings only), `e2e` 95/95 (one earlier full run failed the
  access test on a too-broad alert locator and then on the 30s timeout; both fixed in the
  test, the spec then passed three repeats and the full suite passed). Screens checked by screenshot at
  1440, 834 and 390 px: build, palette, ending, logic, settings (access, link preview),
  share, phone and tablet sheets. No new dependencies.
- Not done: Design/themes, loading screen, badge, embed, QR (Phase 5); emails and the
  responder email (Phase 6); verify email (Phase 4). Password, redirect, share image and
  favicon cannot be turned on from the UI until billing (every workspace is Free); e2e
  sets the password in the database to test the visitor's side. Not checked on a real
  deployment or by a screen reader.

## Phase 3 exit gate, 2026-12-12

- End-to-end, sign up to reading a response on a phone viewport:
  `e2e/exit-gate.spec.ts` "exit gate: sign up, create, publish, submit on a phone, read".
- End-to-end, branching with a file upload, right path, owner opens the file: same file,
  "a branching form with a file upload…" (the skipped required question is not stored;
  the file link redirects to the pages host and serves the PDF bytes).
- Budgets, local production build (`vite preview` in workerd, local Postgres), Chrome at
  4x CPU slowdown, 150 ms RTT and 1.6 Mbps (mobile "Slow 4G"), 390 px: LCP 1,264 to
  1,280 ms over five cold loads (budget 2.5 s). Submit, request to response, ten
  visitors: 43 to 120 ms (budget p95 800 ms). Our JS: 13 scripts, 222.6 KiB gzipped
  (`gzip` of each script the page loads; Turnstile not included), against 144.2 KiB on
  the Phase 0 spike; no limit set (owner, Phase 0). Not measured on Cloudflare: the
  deployed numbers add the real network and the Hyperdrive round trip.

## UI refresh

Slices: 1 tokens and brand, 2 shell, 3 home, 4 sign-in, 5 404, 6 forms list, 7 projects,
8 settings. Each shown at 1440, 834 and 390 px.

- Slice 1, tokens and brand, 2026-12-12. Handoff stored in `docs/design/ui-refresh/` and
  `docs/design/brand/`. Theme: quiet neutrals (`--subtle-foreground`, `--divider`,
  `--sidebar`, `--tool-tint` per tool), 8px radius, 12px cards, 30px page title (24 on
  phones). Components restyled to the quiet default: button (36px, 44 on touch), input,
  textarea, select, card, badge, alert, tabs, menus, dialog, sheet, toast, tooltip,
  checkbox, calendar, empty state; loud stays opt-in. App hand-rolled controls and builder
  panels moved off pills and 2px ink edges. Logo: new wordmark (`Logo`, glyphs in
  `packages/ui/src/wordmark.ts`) and Sprout (`LogoMark`); favicon `apps/app/app/icon.svg`.
  DESIGN.md rewritten for the two volumes. No new dependencies.
  Evidence: `pnpm check`, `typecheck`, `test` 690/690 (+15 contrast checks: subtle text on
  every surface and the sidebar, input edge on the sidebar, ink and tool ink on each tint),
  `build` (only the known vinext warnings), `e2e` 90/91: the one failure is "a typed
  signature is saved as a PNG", which also fails 1 run in 3 on unchanged `main` (same rate
  on this branch; pre-existing flake, not fixed here). Screens at 1440, 834 and 390 px
  (sign-in, home, forms, builder, projects, settings, not found, `/dev/ui`).
  Not done here: shell layout, page layouts (their slices); public form renderer look.

- Slices 2 to 8, shell, home, sign-in, 404, forms list, projects, settings, 2026-12-12
  (done together at the owner's request).
  - Shell: sidebar fixed to the viewport (workspace and plan, Tools from `toolItems`,
    Workspace: Projects and Settings, counts for forms and projects, responses meter,
    account and sign out); top bar sticky with "New" (form or project). 768 to 1023 px:
    a 64px icon rail with tooltips that opens as an overlay (`useIsTablet`); below 768 a
    sheet. Content up to 1080px.
  - Home: greeting from the visitor's clock, range select, "Latest activity" (accepted
    responses, `packages/db/src/activity.ts`), "Your tools" (forms: responses in the
    range and the busiest form; Owl Board and Parrot Wall "Coming soon").
  - Sign-in: email first, then Google with its "G"; check-email with the configured expiry,
    "Send it again" (this tab's address from sessionStorage, else back to the form) and
    "Use a different email".
  - 404: shared `NotFoundPage` (torn-paper illustration, requested URL, "Back to home") in
    the app and on the pages host; status 404 and noindex from vinext.
  - Forms list: status filter with counts, filter box, table (cards on phones) with live
    link copy and a ⋯ menu; "New form" dialog; empty state with "Blank form".
  - Projects: "New project" card with the address suffix inside the field, table (cards on
    phones) with copy, open and a ⋯ menu for rename and delete.
  - Settings: rows (stacked on phones) for profile, workspace, plan meters, export; danger
    zone. Owl Board and Parrot Wall placeholders in the same empty layout.
  - Evidence: `pnpm check`, `typecheck`, `test` 710/710 (6 new in
    `packages/core/src/dashboard.test.ts`), `test:db` 163/163 (2 new in
    `activity.db.test.ts`: spam and over-quota left out, workspace isolation, order and
    limit), `build` (known vinext warnings only), `e2e` 91/91 (specs moved to the new UI:
    menus, tables, the hydration-safe "New project" and "New form" openers in
    `e2e/form-helpers.ts`, sign-in tab order and 44px+ controls at 390px, 404 text and
    requested URL). Screens at 1440, 834 and 390 px of sign-in, check-email, 404, home,
    forms (empty and with a form), projects (empty and with one), settings, Owl Board.
  - Untested: the tablet rail's overlay by hand (e2e covers desktop collapse and the phone
    sheet only); "Send it again" posting from the check-email page (the route itself is
    covered); reduced motion.

## Done (Phase 3)

- Slice 9 on preview, 2026-12-10: with the owner's OK, `APP_URL` set on
  `papertwig-jobs-preview` with cf (the preview app's origin; `cf workers secrets list`
  then printed an empty list, but the deployed version's bindings show every secret).
  PR #25 merged (`5d888c1`); CI and Deploy run 48572518402 green: migrate
  (`0009_submission_alerted` applied to the preview database), deploy jobs (crons
  `* * * * *` and `0 8 * * *`), pages and app, smoke check. Read-only check of the preview
  database: 10 migrations, `submission.alerted_at` and `submission_unalerted_idx` present,
  no responses and no summary jobs yet. Not checked on preview: a real summary (needs a
  response before 08:00 UTC; Resend's test sender delivers only to the Resend account's
  address).

- Slice 9, email alert, 2026-12-10 (merged, PR #25). Owner chose a daily summary at
  08:00 UTC for every plan, uncounted; instant alerts for paid plans in Phase 6
  (DECISIONS). Migration `0009_submission_alerted.sql`: `submission.alerted_at`
  (backfilled with `created_at`; partial index on waiting accepted responses). Core: topic
  `workspace.response_digest`, payload `{ day }`, `RESPONSE_DIGEST_CRON`. DB: submit marks
  spam and over_quota as already summarised (no outbox row); `insertResolvedOutbox` for
  job code; `response-digest.ts` (`queueResponseDigests`: one sealed row per workspace
  with waiting responses unless one is waiting to run; `claimResponseDigest`: marks the
  workspace's waiting responses, returns counts per form, names and verified owners).
  Email: `responseDigestEmail` (forms with counts and links, at most 20 then "and N more",
  names escaped and one line; no answers); `concurrent_idempotent_requests` retried. Jobs:
  second cron `0 8 * * *` writes the rows and enqueues them in batches of 100; handler
  claims in a savepoint, one send per owner keyed `response-digest/<job>/<user>`, a used
  key counts as sent, a refused address is skipped if another owner got it, else
  permanent with the responses put back. New variable: `APP_URL` on the jobs Worker (not
  secret; `pnpm dev` sets it). No new dependencies; pages Worker unchanged.
  Evidence: `pnpm check`, `typecheck`, `test` 675/675 (+12: summary wording, links,
  20-form cap, escaping, blank and long names, `oneLine`, 409 codes; handler sends per
  owner in a savepoint, nothing waiting or nobody to tell, temporary failure rolls back,
  used key counts as sent, one refused owner skipped, all refused permanent and rolled
  back, bad payload or no workspace), `test:db` 161/161 (+9: submit leaves accepted
  waiting, marks spam and over_quota, writes no outbox row; one sealed row per waiting
  workspace, none for a quiet one, none twice while waiting, again after it ran; claim
  per form with verified owners only, once; only its own workspace; deleted, Spam and
  restored honeypot left out; rollback puts them back; two concurrent jobs split 5 and 0;
  through the outbox a retry and a permanent failure keep the responses and the next
  day's email takes all five; migration 0009 backfill), `build` (only the known vinext
  warnings; built jobs config has both crons), `e2e` 91/91 (submit spec checks the
  response waits for the summary, spam and over_quota do not, no digest row on submit).
  Deliberate breaks caught: claim without the workspace or status filter; queueing twice;
  spam not marked; claim outside the savepoint; a used key not counted as sent.
  Not tested: the cron firing and real delivery through Resend (no jobs Worker in e2e;
  preview, owner); the sweeper re-sending a lost summary job; Safari, Firefox.

- Slice 8 on preview, 2026-12-10: PR #23 merged (`2d4ab52`). CI on `main` and Deploy run
  48550302448 green: build, migrate (`0008_submission_counted` applied to the preview
  database), deploy jobs, pages and app, smoke check. Checked from outside: the responses
  route on the preview app redirects to `/sign-in` when signed out. Read-only check of the
  preview database: 9 migrations, `submission.counted` NOT NULL, `submission_counted`
  check present; no responses there yet, so the backfill had nothing to fill. Not checked
  on preview: the inbox itself (needs a signed-in owner and a submitted response).
- Slice 8, inbox, 2026-12-10 (merged, PR #23). Migration
  `0008_submission_counted.sql`: `submission.counted` (filled from status: accepted and
  over_quota true, spam false; then NOT NULL; check only spam may be false); submit
  writes it. Core: `inbox.ts` (URL query that falls back instead of failing, bulk input
  1 to 50 ids, messages, table columns = first 3 questions of the live version, answer
  display for every question type, mismatched answers as plain text). DB: `submission.ts`
  tenant repository (`listSubmissions` keyset by `(created_at, id)` with an id cursor,
  ILIKE search over answer and hidden values with `%` `_` `\` escaped, count of hidden
  over_quota; `getSubmission` with its own version and files; `deleteSubmissions`
  detaches files for the sweep; `markSubmissionsSpam`; `restoreSubmissions` counts only
  uncounted ones, under row locks, past the cap as over_quota). App: Builder | Responses
  nav, `/dashboard/forms/<id>/responses` (Inbox and Spam, search, 50 a page, row
  checkboxes and select all, Move to Spam / Not spam, Delete after a dialog, empty states
  for none, no match, no spam and end of list, hidden notice), `.../responses/<id>`
  (answers under the answered version's questions, files open by `/dashboard/files`,
  hidden fields, actions; leaving after delete), Responses link in the forms list. UI:
  shadcn `table` (markup only). No new dependencies, no new variables.
  Evidence: `pnpm check`, `typecheck`, `test` 663/663 (+21: query fallbacks, bulk input,
  messages, columns, display of every type and of mismatched answers), `test:db` 152/152
  (+15: Inbox and Spam apart, newest first, hidden counted; other workspace's or missing
  form null; five responses in one millisecond page without repeats; unknown cursor
  empty; search case, `%`, `_`, `\`, hidden values, not keys; detail with v1 after a
  republish and its files; over_quota, other workspace's and other form's not found;
  delete takes keys, detaches files, the sweep then removes them, usage kept; hidden,
  other workspace's and other form's not deleted or moved; restore twice counts once;
  three round trips count once; past the cap oldest first; five concurrent restores count
  once; the migration fills `counted` on a database at 0007; the `counted` check), `build`
  (only the known vinext warnings), `e2e` 91/91 (+3: search, detail, Spam, restore of
  honeypot spam counts, delete keeps the count; over the cap hidden and its detail "Page
  not found"; on a phone the table scrolls in its card, a file opens by a 303 to the pages
  host, another workspace gets "Page not found"), responses spec 9/9 over 3 repeats.
  Deliberate breaks caught: restore ignoring `counted`, no search escaping, delete
  without the workspace filter, restore without row locks, over_quota detail shown.
  Screens at 390 and 1440 px: table, detail, builder with the new nav.
  Existing e2e changed: `visit`, `humanChecked`, `formIdOf` and `PHONE` moved from the
  submit spec to `e2e/form-helpers.ts`. A first full e2e run had 3 timeouts under load:
  the new main test (now 60 s; three Turnstile submits) and, once, two existing builder
  tests waiting for the Add question menu; the rerun passed 91/91.
  Not tested: Server Actions called directly by another workspace (the repository
  refuses, database tested; pages tested by e2e); search speed on large forms; Safari,
  Firefox, real phones, screen readers.

- Slice 7 on preview, 2026-12-09: PR #22 merged (`35e6bf5`). The first Deploy run
  (48351082964) applied migration `0007_submission` to the preview database and deployed
  jobs, then stopped: cf refused the pages Worker without its Turnstile secrets (pages
  and app stayed on slice 6, which works with the added tables). With the owner's OK, a
  managed Turnstile widget `papertwig-preview` (hostname `papertwig.link`) was created
  with `cf turnstile widgets create`, both keys set on `papertwig-pages-preview`
  (`--type secret_text`; copies in `secrets/.env` as `PREVIEW_TURNSTILE_*`), and the run
  re-run: migrate, deploy and smoke check green. Checked from outside: `/submit` on a
  preview host answers 403 without the form's Origin and 400 for an empty body. Not
  checked on preview: a real response (needs a signed-in owner and a published form).
  Production widget waits for launch (owner).
- Slice 7, submit, 2026-12-09 (merged, PR #22). Migration
  `0007_submission.sql`: `submission` (key workspace, created_at, id; form and version by
  composite FKs with cascade; answers, hidden, email null, status accepted, over_quota or
  spam; index workspace, form, created_at), `submission_key` (key form, idempotency key;
  points at its submission), `upload.submission_created_at` with a composite FK to the
  submission (no cascade) and a both-or-neither check. Core: `submit.ts` (body and query
  schemas, 96 KB cap, errors, problems by question, uploads by question, honeypot),
  `turnstile.ts` (siteverify, fails closed, host check except test secrets), `submit`
  reserved as a form slug. DB: `public-submission.ts` (the version the page showed on that
  host, key lookup, one transaction: usage, submission, key, attach uploads). Platform:
  `submitRateLimitNamespace`. Pages: `POST /submit` (host, Origin, query, 10 a minute per
  address, body, version, server walk, key before Turnstile, Turnstile, honeypot, store),
  public form sends version, key, token and honeypot, Turnstile widget on the last page
  (explicit render, reset after a failed send). UI: renderer slot `beforeSubmit`. No
  outbox row yet (slice 9, owner). New variables (pages Worker only): `TURNSTILE_SITE_KEY`
  (not secret; text test key in dev) and `TURNSTILE_SECRET_KEY` (secret); `secrets/.env`
  has Cloudflare's always-pass test keys, CI writes the same. No new dependencies.
  Evidence: `pnpm check`, `typecheck`, `test` 642/642 (+60: Turnstile success, other
  host, ports and case, test secrets, rejected, missing or long tokens, no secret, 500,
  redirect, broken body, network error; submit helpers; handler: stores with the plan's
  limits, skipped question dropped, invalid answers 400 with problems and no Turnstile,
  stored key 200 without Turnstile, duplicate 200, Turnstile fail 403, honeypot spam and
  still checked, host, origin, query, rate limit, body shapes, over the cap, unknown
  version, store refusals, database error; rate-limit namespaces), `test:db` 137/137 (+18:
  target lookup incl. older version after republish, other project, other form, draft,
  deleted; stored, counted and keyed; republish keeps the old response on v1; ten
  concurrent with one key store and count one; over the cap `over_quota` and counted;
  spam not counted; files attached; other form's, other question's, taken, missing and
  half-missing files refused with nothing stored; bytes per response; form delete takes
  responses, keys and files; form gone; A cannot store in or attach B's, cannot see B's
  keys, cannot point rows across workspaces; checks), `build` (only the known vinext
  warnings), `e2e` 88/88 (+3: phone submit with a file, double click and replay store one
  and count one, version and upload attached, foreign origin 403; over the cap the
  visitor sees Thank you and the row is `over_quota`; filled honeypot stored as spam, not
  counted), submit spec 9/9 over 3 repeats. Deliberate breaks caught: no unattached check,
  no duplicate rollback, no question filter, spam counted, no bytes check, key looked up
  after Turnstile, no Origin check. Not caught: dropping the `published` filter (a form
  with a version is always published until unpublish exists). No Zod in pages client
  assets; Turnstile's loader is its own chunk. Screens at 390 and 1440 px: widget, error
  after a failed send (widget resets and the retry succeeds), Thank you.
  Existing e2e changed: helpers moved to `e2e/form-helpers.ts`; the publish test's
  request listener now ignores other hosts (Turnstile's requests outlived the test); the
  uploads test waits for hydration (a parallel run set the file before React) and its
  tampered signature now always differs (it set "A", which matched 1 time in 64).
  Not tested: real Turnstile keys and siteverify with a real secret (test keys only); the
  rate limiter binding itself (stand-in); submit p95 on preview; Safari, Firefox, real
  phones, screen readers.

- Slice 6, uploads, 2026-12-08 (merged, PR #20). Migration
  `0006_upload.sql`: table `upload` (workspace, form with composite FK and cascade,
  purpose `answer` or `picture`, question id for answers, served name, size, sniffed type,
  `submission_id` without FK until slice 7; checks; global partial index for the cleanup
  sweep, listed in the tenant guard's new global-index list). Core: `file-sniff.ts` (types
  from bytes, ZIP central directory for DOCX, ODT `mimetype`, text that is not markup,
  served names), `file-link.ts` (HMAC links, 5 minutes), `upload.ts` (query schema, rules
  per question and for pictures, `storeUpload` shared by both Workers), caps in
  `form-rules.ts`, topic `files.delete`, picture options may wait for their picture in a
  draft and `FormDefinition` flags them ("Add a picture to option N"). Platform: `files.ts`
  (R2 wrapper, keys `w/<ws>/f/<form>/<id>`, delete by form prefix), bucket and rate-limit
  names. DB: `public-upload.ts` (record within storage under a per-workspace advisory lock,
  file by host, cleanup sweep), `upload.ts` (pictures, link lookup, `files.delete` job),
  delete results carry `jobIds`, publish refuses pictures that are not the form's own,
  `workspacePlan`. Pages: `POST /uploads` (origin, host, query, rate limit, live form and
  question, size, bytes), `GET /files/<id>` (pictures public on their own host; answers
  by signed link; attachment, nosniff, sandbox CSP), proxy leaves those headers to the
  route, public form wired to upload and show pictures. App: `POST /api/forms/<id>/images`
  (origin, session), `GET /dashboard/files/<id>` (owner check, 303 to a signed link),
  picture choice back in Add question with a picture slot per option, builder preview
  shows pictures. Jobs: `files.delete` handler, unattached-file sweep every ten minutes.
  App, pages and jobs share one local state folder. New variable `FILE_LINK_KEY` (secret,
  app and pages; `secrets/.env` has a local value, CI makes its own). No new dependencies.
  Evidence: `pnpm check`, `typecheck`, `test` 582/582 (+51: sniffing of every format,
  SVG/HTML/XML with BOM and spaces, executables, broken text, JAR and XLSX ZIPs, broken
  archives, a property test that no bytes throw; served names; links expired, tampered,
  other id, other key; rules per question and plan; upload handler: origin, host, query,
  rate limit, not live, wrong question, declared and actual size, empty, type, storage and
  deleted form remove the stored file, database error; file handler: link, picture,
  hosts, headers; R2 wrapper paging and prefix guard; jobs `files.delete`), `test:db`
  119/119 (+16: record, storage limit, six uploads at once take turns, A cannot add to B's
  form, checks, pictures only in own form, links only in own workspace, files only on
  own host, sweep takes only old unattached answers and keeps rows when R2 fails, deletes
  of form, project and workspace add `files.delete` for forms with files only, B cannot
  delete A's, publish refuses missing, foreign and answer-file pictures), `build` (only
  the known vinext warnings), `e2e` 85/85 (+6: upload on a live page, SVG named .pdf
  refused, no file without a link, other host 404, dashboard 303 to a signed link that
  downloads with the headers above, tampered link 403, signed out goes to sign-in;
  uploads from another origin or none 403, to a text question 400, unknown form 404, SVG
  415; typed signature stored as PNG; pictures uploaded in the builder, SVG refused,
  problems until both have pictures, preview and live page load them from the pages
  host; picture slots at 390 px without sideways scroll; picture cards in the builder's preview at
  1440 px at least 10rem wide, which failed at 81 px on the old viewport-based grid), uploads spec 3/3 repeats.
  Deliberate breaks caught: no advisory lock, no type check, no link check, no origin
  check; the e2e caught the proxy replacing the files' CSP. No Zod in pages client
  assets. Screens checked by screenshot at 390 and 1440 px (builder picture slots and
  error, live picture page). Picture cards now take their columns from the form's width
  (auto-fill, 10 to 12rem a card): one in the builder's preview, two at 390 px, three on a
  wide live page; long words in labels wrap.
  Not tested: the rate limiter binding itself (unit tested through a stand-in); the
  cleanup cron and `files.delete` job in a running Worker (no jobs Worker in e2e;
  database and unit tested); real R2 (Miniflare only; buckets now exist, nothing deployed); uploads
  near 25 MB; Safari, Firefox, real phones, screen readers.

- Slice 5, publish, 2026-12-08 (branch `phase3-slice5`, in review). Migration
  `0005_form_version.sql`: table `form_version` (workspace, form, number unique per form,
  schema; composite FK to `form(workspace_id, id)`, cascade; trigger refuses UPDATE);
  `form` gains `published_version_id` (FK to one of its own versions), status
  `published`, check that status and version agree. Repository: `publishForm` (lock,
  revision check, core `publishProblems` against the plan, next number, outbox
  `form.snapshot`; unchanged draft makes no version), deletes of form, project and
  workspace add a `snapshot.delete` job with their version ids; `public-form.ts` (global
  module: `findLiveForm`, `readLiveDefinition`, `readSnapshotSource` with FOR SHARE);
  versions in the export. Core: `pages-url.ts` (`PAGES_URL` parse, host to project,
  addresses), `form-publish.ts`, reserved form paths, two outbox topics. Platform:
  `snapshots.ts` (KV by version id), `snapshotsKvId`. Jobs: handlers for both topics,
  handlers get the outbox transaction. Pages: `/[formSlug]` (Postgres says which version
  is live, KV or Postgres gives it; renderer; submit says "not taking responses yet"),
  not-found and error pages, security headers, Hyperdrive, KV, Frankfurt placement. App:
  Publish button, live version and link, "Unpublished changes", Live badge in the list,
  addresses from `PAGES_URL`. KV namespaces `papertwig-snapshots-preview` and
  `papertwig-snapshots` created with cf (owner approved). New variable `PAGES_URL` (app
  and pages, not secret; `secrets/.env` has the local value, CI writes its own). No new
  dependencies.
  Evidence: `pnpm check`, `typecheck`, `test` 531/531 (+28: pages-url, publish checks,
  snapshots, jobs handlers, pages loader, resources), `test:db` 103/103 (+18: versions 1
  and 2, unchanged draft, stale revision, empty form, concurrent publishes, trigger and
  constraints, live reads, delete waits for a snapshot job's lock, delete jobs list
  versions, export, A cannot publish or read B's), `build` (only the known vinext
  warnings), `e2e` 79/79 (+4: publish, live page on `<project>.localhost:4302`, no app
  cookie there, security headers, edit keeps v1 live, republish v2; draft, unknown
  project and slug 404; delete takes the page down; 390 and 1440 px no sideways scroll),
  publish spec 3/3 repeats. Deliberate breaks caught: no revision check, no share lock,
  always a new version, lock not scoped by workspace, no plan file check, serving an
  unpublished form, KV keyed by form. The concurrent-publish test found a real bug
  (duplicate version 3), fixed. No Zod in pages client chunks. Screens checked by
  screenshot at 390 and 1440 px. Existing e2e updated: addresses now come from
  `PAGES_URL` (projects, export); the stale-tab test waits for the list after reload
  (it raced the streamed page 3 times in 5).
  Not tested: the KV path end to end (no jobs Worker in e2e; unit tested), the preview
  deploy and its routes, Safari, Firefox, real phones, screen readers.

- Slice 4 on preview, 2026-12-08: PR #17 merged (`d0ee62f`); CI (run 48088724069) and
  Deploy (run 48089417584, migration `0004_form` applied to the preview database by its
  migrate step) green. Checked signed out from outside on the preview app: `/api/health`
  200; `/dashboard/forms` and `/dashboard/forms/<random id>` 307 to `/sign-in`;
  `/dev/form` and `/dev/ui` 404. Not checked on preview: building a form signed in.
- Slice 4, builder, 2026-12-08 (merged, PR #17). Table `form`
  (migration `0004_form.sql`: workspace, project, kind, name, slug unique per project,
  status `draft`, `draft_schema`, `draft_revision`; composite FK to `project(workspace_id,
  id)`, cascade on project or workspace delete). Repository `packages/db/src/form.ts`
  (list, get, create with a free slug, save with a revision check, delete); forms are in
  the workspace export. Core: `form-edit.ts` (add, edit, move, duplicate, delete,
  sections, endings, variables, hidden fields, rename; deleting removes every reference),
  `form-refs.ts`, `form-graph.ts` (the logic as nodes and edges, same rules as `walk()`),
  `form-meta.ts` (inputs, slug), `FormDraft` and `formProblems`. App: Magpie Forms list
  (create, edit, delete), builder at `/dashboard/forms/[formId]` with three panes (tabs
  on a phone): questions (drag, or keyboard with Space and arrows, announced), settings
  (per type, show-if, rules with conditions, calculations and jumps; form settings),
  preview (the slice 3 `FormRenderer`), autosave (800 ms, one save in flight, retries,
  stops on a stale tab), problems list, and a read-only logic map (xyflow, lazy) with a
  text list of every path. Drafts that break logic are saved and flagged (owner: allow
  and flag); publish (slice 5) will refuse them. Picture choice is not in Add question
  until uploads (slice 6). New dependencies in app (owner approved, MIT, exact pins):
  `@dnd-kit/core` 6.3.1, `@dnd-kit/sortable` 10.0.0, `@dnd-kit/utilities` 3.2.2,
  `@xyflow/react` 13.0.3. No new variables or secrets.
  Evidence: `pnpm check`, `typecheck`, `test` 503/503 (+69: form-edit property tests that
  delete leaves no reference, move keeps the questions and rename keeps the form valid;
  every blank question passes its schema; graph examples and a property test that every
  walk's path and ending are edges of the graph; slug), `test:db` 85/85 (+12: create, slug
  clash and racing creates, revision conflict and concurrent saves, delete, cascades,
  database checks, workspace A cannot list, read, save, delete or create in B's project),
  `build` (warnings only the known vinext lines), `e2e` 75/75 from a cold dev cache (+8:
  signed out, no project, build with keyboard reorder and reload, logic with map and a
  flagged move, stale tab refused, other workspace sees Not found and a replayed save
  gets `not_found`, phone panes and no sideways scroll at 390 and 1440 px, delete from the
  list). Deliberate breaks caught: no revision check, save not scoped by workspace, delete
  keeping jumps, graph dropping the skip edge, the definition skipping the logic check.
  No Zod in any client chunk; xyflow only in its lazy chunk (84.5 KB gzip); builder chunk
  with dnd-kit about 30 KB gzip. Screens checked by screenshot at 390 and 1440 px.
  Not tested: Safari, Firefox and real phones; dragging with a pointer (e2e uses the
  keyboard); screen readers (accessibility tree only); preview deploy. Another
  workspace's builder URL is a soft 404 (status 200, "Page not found"), as in Next.js,
  because the dashboard has a loading boundary.

- Slice 3 on preview, 2026-12-08: PR #16 merged (`28262c8`); CI (run 48071673026) and
  Deploy (run 48072306552) green. Checked signed out from outside on the preview app:
  `/api/health` 200; `/dev/form` (with and without `?form=every`) and `/dev/ui` 404. The
  renderer has no public page yet (slice 5), so nothing else to check there.
- Slice 3, renderer, 2026-12-08 (merged, PR #16). `packages/ui/src/form/`
  (`@papertwig/ui/form`): `FormRenderer` (single, steps and sections; walks the logic with
  core's `walk()` on every change; Enter or Ctrl/Cmd+Enter in long text continues; focus
  moves to the new page's first control; progress; Back; ending with recall; submit button
  disabled until hydrated), one component per question type. Date, phone, signature and file
  load with `React.lazy`. Ranking uses up and down buttons. Radios are native inputs
  (DECISIONS). Submit, upload and picture-choice image URLs are props (slices 6 and 7 wire
  them). Core: `form-check.ts` (Zod-free answer checks, `validAnswers`), `form-flow.ts`
  (pages per layout, page problems, progress); `jsonBytes`, `isWhole` and `REQUIRED_MESSAGE`
  moved to `form-rules.ts`. shadcn calendar, popover, progress and slider added by hand.
  Dev-only `/dev/form` with four samples. New dependencies in ui (owner approved):
  `react-day-picker` 10.0.2, `libphonenumber-js` 1.13.18, `signature_pad` 5.1.8 (all MIT).
  No migration, no new variables.
  Evidence: `pnpm check`, `typecheck`, `test` 434/434 (new: 12 core, form-check property tests
  agree with `buildAnswerValidator` and `readAnswers` on valid, wrong, blank and random
  values for every type; form-flow; +3 ui import-graph test), three more runs of the new
  property tests pass, `test:db` 73/73, `build` (warnings: the known vinext SOURCEMAP_BROKEN
  lines and 4 vinext INEFFECTIVE_DYNAMIC_IMPORT lines, also present on HEAD before this
  slice), `e2e` 67/67 (+12: steps by keyboard alone with recall, score and hidden field;
  jump to an ending; required message announced and focused; Tab into a question mounted
  after page 1; back and change path; sections jump; recall shown as text; heavy chunks not
  requested on a light form; every type answered and submitted; no sideways scroll at 390
  and 1440 px; `/dev/form` 404 in production). Deliberate breaks caught: skipping the
  required-row, required-part, phone-compaction, range or NUL checks in form-check; a
  runtime import of core's root in the renderer. Screens checked by screenshot at 390 and
  1440 px. No Zod in any client chunk of the app build. Gzipped client chunks (app build):
  renderer 18.7 KB, phone 36.3 KB, date 24.6 KB, signature 5.8 KB, file 1.6 KB (React and
  shared Base UI chunks not counted). Not tested: Safari, Firefox and real phones; drawing a
  signature with a pointer (e2e uses the typed name); screen readers (checked only through
  the accessibility tree); JavaScript disabled; real uploads and submit (stubs).

- Slice 2, logic, 2026-12-08 (merged, PR #15). In
  `packages/core/src`: `form-logic.ts` (no Zod: condition operators per answer kind,
  expression evaluator over a JSON tree, `walk(def, answers, hidden)` returning path,
  path answers, variables and ending), `form-recall.ts` (no Zod: `recall`, `hiddenFromLink`),
  `form-logic-schema.ts` (Zod schemas, `checkLogic`: references exist, jumps forward,
  conditions and recall backward, operator and value fit the answer, sections grouped),
  `form-submission.ts` (`checkSubmission`: lenient `readAnswers`, server walk, then
  `buildAnswerValidator(def, path)`). `form.ts` gains `sections`, `hiddenFields`,
  `variables`, `endings`; questions gain `section`, `showIf`, `rules`. New `sections`
  layout. Subpaths `./form-logic`, `./form-recall`. No migration, env or dependency.
  Evidence: `pnpm check && pnpm typecheck && pnpm test && pnpm build` exit 0; 394 tests
  pass (39 new, 7 of them property tests over random forms with logic); five more runs
  with fresh seeds pass. In 1,000 generated forms 370 end by a jump, 425 change a
  variable, 327 use sections. Property: a client walking one question at a time gets the
  server's path, and answers it holds for unshown questions change nothing. Mutation
  check: allowing a jump to the same question, requiring skipped questions, ignoring
  showIf, or letting a condition use its own question each fails the tests. Build
  warnings are only the known vinext lines. Not done here: the builder's menus for
  conditions and calculations (slice 4), storing hidden values (slice 7).
- Slice 1, schema, 2026-12-08. In `packages/core/src`: `form-rules.ts` (types, layouts,
  caps, id rule; imports only `plans.ts`, no Zod, for client code), `form-questions.ts`
  (one schema per type, 20 types), `form.ts` (`FormDefinition`: layout and questions,
  unique ids, 256 KB cap), `form-answers.ts` (`buildAnswerValidator(def, shown)`; slice 2
  passes `shown`). `plans.ts` gains `storageBytes`, `fileBytes`, `submissionFileBytes`.
  Dev dependency `fast-check` 4.11.0 in core (owner approved).
  Evidence: `pnpm check && pnpm typecheck && pnpm test && pnpm build` exit 0; 355 tests
  pass (37 new form tests, 10 of them property tests); five more runs with fresh seeds
  pass. Mutation check: removing the required check, letting a ranking skip options or
  allowing duplicate option ids each fails the tests. Build warnings are only the known
  vinext SOURCEMAP_BROKEN lines. vinext advisories checked: two known, both fixed in our
  versions (vinext 1.4.7, `@vinext/cloudflare` 1.5.0, `plugin-rsc` 0.5.41); none new.
  Not done here (later slices): publish-time checks (at least one question, file size
  within the workspace's plan), upload ids belonging to the form, logic.

## Done (Phase 2)

- Exit gate on preview, 2026-12-07: PR #12 merged (`3a1716f`); CI and Deploy preview (run
  47889042891) green. Checked signed out from outside: the four security headers on `/`,
  `/sign-in`, `/sign-in/check-email`, `/api/health`, `/api/auth/ok`, a 404 and the Google
  start's 303; `/dashboard` and the export 307 to `/sign-in`; `/sign-in/email`,
  `/sign-in/google` and `/sign-out` 403 for a foreign, `null` or missing Origin; Google state
  cookie `__Secure-`, HttpOnly, Secure, SameSite=Lax, 5 minutes, no Domain; per-IP limit
  holds (sixth link request and sixth bogus verify from one IP get 429). A client-sent
  `cf-connecting-ip` is refused at Cloudflare's edge (403, error code 1000; the Worker
  never runs), so it cannot be used to dodge the per-IP limit; `x-forwarded-for`,
  `x-real-ip` and `true-client-ip` are not read. Not checked on preview (need the owner
  signed in): session cookie flags, the per-address limit (a fourth link within 15 minutes
  should not arrive), rename, export and delete.
- Exit gate, 2026-12-07: security review (report in chat). No high findings: 2 medium, 3
  low, 4 info. Owner approved fixing all (DECISIONS, "Phase 2 security review").
  Fixes: security headers on every app response (`proxy.ts`: CSP `frame-ancestors 'none'`
  and more, `X-Frame-Options: DENY`, referrer policy, nosniff); at most 3 sign-in emails
  per address per 15 minutes from any IP (HMAC key in Better Auth's `rate_limit` table, no
  migration; check-email page states it); Better Auth database hooks hold `/update-user`
  and new users to our name and image rules (core `isProfileImage`, `newAccountName`), and
  a magic-link request's `name` is ignored; Vite 8.3.0 to 8.3.8; notes on the preview
  same-site issue (DECISIONS) and on `pnpm dev`'s jobs Worker consuming e2e links
  (COMMANDS). Confirmed by running, before the fixes, on the local build: cross-workspace
  project rename and delete and workspace delete refused; foreign, `null` and missing
  Origin refused on the form routes (Server Actions allow a missing Origin, as recorded);
  open redirects refused; unused Better Auth endpoints off; no secret values in any build
  output; vinext, plugin-rsc, @vinext/cloudflare and better-auth versions have no
  advisories. Evidence after the fixes: `pnpm check`, `typecheck`, `test` 318/318 (+4
  core), `test:db` 73/73 (+7: address limit across IPs, letter case, window reset and 8
  parallel connections; `/update-user` refusing 9 bad bodies and accepting good ones;
  ignored magic-link name; Google profile cut), `build`, `e2e` 55/55 (+3: headers on pages,
  route handlers, Better Auth, redirects, dashboard and export; Chrome refuses to frame
  `/sign-in`). Deliberate breaks caught: limit off (3 tests), case-sensitive key, update
  hook off, requester name kept, create image check off, headers removed (3 e2e tests).
  Check-email page checked by screenshot at 390 and 1440 px. `pnpm audit`: 3 left, dev
  tools only (esbuild, ws, fflate). Not checked: anything on preview (headers, cookie
  flags, Cloudflare's `cf-connecting-ip`), real Google sign-in, Host-header poisoning and
  link reuse by hand (read from code; db tests cover reuse). A running `pnpm dev` keeps
  Vite 8.3.0 until restarted.

- Slice 5 follow-up (local, `phase2-slice5-wrapup`, not pushed), 2026-12-07: export is
  JSON only, one "Export everything" button (owner); per-table CSV, the `format` and
  `table` query and `papaparse` removed. Evidence: `pnpm check`, `typecheck`, `test`
  314/314 (CSV tests gone), `test:db` 66/66, `build`, `e2e` 52/52 (export test now also
  checks that user B's export has none of A's data). 390 px screenshot checked.
- Slice 5 on preview, 2026-12-07: PR #11 merged (CI green; one earlier run was cancelled
  by the workflow's concurrency rule when a second run started), deploy run green at
  `07f9fca` (no migration in this slice). Checked signed out from outside: `/api/health`
  200; `/dashboard/settings` and both export formats 307 to `/sign-in`; a bad export
  format 404. Not checked on preview: anything signed in (rename, export download,
  delete, avatar).
- Slice 5 (local), 2026-12-07: settings. `/dashboard/settings` has Profile (avatar, email,
  name), Workspace (name, plan), Export and Delete workspace. Owner decisions: deleting
  keeps the account (a new empty workspace follows); export as JSON plus one CSV per
  table; DiceBear Thumbs avatars (DECISIONS). `packages/core/src/workspace.ts` (name
  schemas, `canManageWorkspace`, `deleteConfirmed`, `buildExport`, `exportCsv` with our
  formula rule), `packages/db/src/workspace-data.ts` (tenant module: `renameWorkspace`,
  `readWorkspaceExport`, `deleteWorkspace`), `settings/actions.ts`, `settings/export/
  route.ts`, `lib/avatar.ts`, sidebar shows the avatar, name (or email) and workspace.
  `withWorkspace` now also gives `user`, `auth` and `headers`. Shared form parts moved
  from `projects/` to `dashboard/`. `buttonVariants` merges classes (fixes borderless
  outline links). New dependencies (owner approved): `papaparse` 5.7.1 (+ `@types`),
  `@dicebear/core` and `@dicebear/styles` 11.2.0. AGENTS.md allows CC0 for artwork. No
  migration, no new variables.
  Evidence: `pnpm check`, `typecheck`, `test` 319/319 (+11 core, +2 ui), `test:db` 66/66
  (+8: A/B isolation for rename, export and delete; cascade; outbox rows; freed slug;
  create waiting on a delete fails with no orphan), `build`, `e2e` 52/52 (+9 settings:
  names and sidebar, email fallback, JSON and CSV export with a formula cell, bad export
  query 404, signed-out export redirects, delete with wrong then right name, B replaying
  A's rename and delete, foreign-Origin delete 403, 390 and 1440 px with no sideways
  scroll). Deliberate breaks caught: outbox delete removed and rename without the
  workspace filter (db tests), server confirm check skipped (2 e2e tests). Screens checked
  by screenshot at 390 and 1440 px. The browser bundle has neither papaparse nor DiceBear.
  Not tested: JavaScript disabled; a Google account's photo (e2e has no Google sign-in);
  opening the CSV in Excel or Numbers; a role other than owner (none exists yet);
  anything deployed.

- Slice 4 (local), 2026-12-07: entitlements. Research first (owner asked):
  `docs/research/limits-and-costs.md` (competitors' free tiers, cost per view, response
  and email, a 1,000-user model with 10 payers: about +$52/mo expected, break-even about
  6 payers per 1,000). Owner set the limits (PRODUCT.md "Plans"; DECISIONS).
  `packages/core/src/plans.ts` (prices, limits, email pack, extra-domain price, monthly
  metrics, `currentPeriod` in UTC), `entitlements.ts` (`can(plan, action, used)`).
  Migration `0003_usage_counter` (workspace, metric, period, count; checks on all three;
  cascade). `packages/db/src/usage.ts` (`getUsage`, atomic `addUsage`). Workspaces carry
  `plan` (always `free` until Phase 6). `createProject` takes the plan and refuses at the
  limit under a per-workspace advisory lock. Projects page: "1 of 1 project on the Free
  plan." and the limit message in the form (shared `form-error.tsx`). AGENTS.md path to
  `plans.ts` corrected. No new dependencies or variables.
  Evidence: `pnpm check`, `typecheck`, `test` (301: +30 core, every limit at limit - 1,
  limit and limit + 1 on every plan, UTC month boundary), `test:db` (58: +6 project
  limit, +8 usage including 20 concurrent adds and A/B isolation; the tenant check
  covers `usage_counter` and `usage.ts` by itself), `build`, `e2e` 44/44 (+1 limit test;
  the "taken" test now uses a second user's address). Deliberate breaks caught: lock
  removed (concurrency test, 3 of 3 runs), action passing `pro` instead of the
  workspace's plan (e2e limit test). Screens at the limit checked by screenshot at 390
  and 1440 px, no sideways scroll.
  Not tested: anything on preview yet (the migration runs on deploy); the limit with
  JavaScript off; a screen reader.
- Slice 4 on preview, 2026-12-07: merged as PR #9 (`11490df`). CI green; Deploy preview
  (run 47861363998): build, "Migrate the preview database" ("Migrations applied to
  preview"), deploy and smoke check all success. Not checked: that `usage_counter`
  exists on the preview database (needs a read-only query), and the project limit by
  hand on the preview dashboard.
- Slice 3 on preview, 2026-12-07: merged as PR #8 (`a0933aa`). CI green; Deploy preview
  (run 47832164835): build, migrate (no new migration), deploy, smoke check all success.
  Not clicked through on preview (types-only change).
- Slice 3 (local), 2026-12-07: tenant guard. Most of the slice came with slice 2 (scoped
  project repository, `withWorkspace`, A/B tests); this slice enforces the rule.
  `packages/db/src/tenant.ts`: branded `WorkspaceId`, made only in `workspace.ts`;
  `project.ts` and `insertOutbox` take it first; `withWorkspace` passes it on.
  `tenant.test.ts` (unit, no database): every table not on its global list has a
  non-null `workspace_id` referencing `organization` with cascade delete and non-unique
  indexes led by it; every exported function in a repository module takes
  `workspaceId: WorkspaceId` first (no exported arrows); no `as WorkspaceId` outside
  `workspace.ts` in app or package code (tests may cast); stale exemptions fail; each
  check has fixtures proving it catches a break; a `@ts-expect-error` shows a plain string
  is refused. `biome.json`: `noRestrictedImports` in `apps/` for `drizzle-orm(/*)`, `pg`,
  `@papertwig/db` and `test-database`, except `apps/app/lib/auth.ts` and `*.db.test.ts`.
  e2e: user B replaying A's held-back delete gets "That project no longer exists." and
  A's project stays. No schema change, dependencies or variables.
  Evidence: `pnpm check`, `typecheck`, `test` (271: +11), `test:db` (44), `build`, `e2e`
  43/43 (+1). Deliberate breaks on real code, each caught then reverted: a repository
  function taking `id` first (source check), `as WorkspaceId` in `lib/server.ts` (cast
  check), a schema table without `workspace_id` (schema check), `deleteProject` fed a form
  field (tsc), drizzle and schema imports in `apps/app/lib` (Biome, 3 errors), and
  `deleteProject` without the workspace filter (new e2e test failed).
  Build also prints `FILE_NAME_CONFLICT` for fonts and CSS (not listed before); this
  slice touched no CSS, fonts or UI, so it is not from here, but not compared with a
  build of `main`.
  Not tested: anything on preview (no runtime change beyond types); the source check
  against unusual formatting (multi-line generics, overloads).
- Slice 2 (local), 2026-12-07: workspaces and projects. A first dashboard visit creates
  "My workspace" with the user as owner (`packages/db/src/workspace.ts`, our own rows in
  Better Auth's `organization` and `member`; plugin not enabled, owner chose this).
  `project` table (`0002_project`: uuid id, workspace_id cascade, name 1-60, slug unique
  with a format check). Slug rules in `packages/core/src/project.ts` (Zod) and
  `project-rules.ts` (constants, no Zod, for client components): 3-40 characters, `a-z`
  `0-9` and single inner hyphens, 20 reserved words, fixed once created. Tenant
  repository `packages/db/src/project.ts`. App: `withWorkspace` in `lib/server.ts`
  (session, redirect, workspace) used by the dashboard layout, the page and every action;
  `/dashboard/projects` with create form, rename and delete dialogs, empty state; nav item
  "Projects". No new dependencies or variables.
  Evidence: `pnpm check`, `typecheck`, `test` (260: +16 core), `build`, `test:db` (44:
  +17), `e2e` 42/42 (+6: create, errors keep input, rename and delete, foreign-Origin
  action 403 with no row, user B replaying A's rename gets "no longer exists" and A's row
  is unchanged, 390 px no overflow). Deliberate breaks caught: rename without the
  workspace filter (isolation test), no advisory lock (concurrency test, 3 of 3 runs).
  Browser assets hold no Zod. Screens checked by screenshot at 390 and 1440 px.
  New build warning, from vinext itself: `INEFFECTIVE_DYNAMIC_IMPORT` for
  `vinext/dist/shims/slot.js`, appeared with the first Server Action page; harmless
  notice, not fixable in our code.
  Not tested: no-JavaScript use of the dialogs (they need JavaScript), a screen reader,
  Safari, Firefox, real phones.
  Not done here: plan limits on projects (slice 4), the shared tenant guard (slice 3),
  showing or renaming the workspace (slice 5; the UI does not name it yet).
- Slice 2 on preview, 2026-12-07: merged as PR #6 (`3c5085f`). CI green; Deploy preview
  ran build, "Migrate the preview database" (`0002_project`; 3 migrations applied),
  deploy and smoke check, all success. In the owner's Chrome, signed in on
  `papertwig-app-preview.<subdomain>.workers.dev/dashboard/projects`: reserved address
  `admin` refused with the field error and input kept; project created (address shown
  as `<slug>.papertwig.link`), renamed (address unchanged), deleted through the dialog;
  page back to the empty state. Read-only query on the preview database: one user, one
  workspace "My workspace" with that user as `owner`, created at the first dashboard
  visit after the deploy, 0 projects. Not checked on preview: 390 px, "address taken".
  Production not deployed (no production sign-in yet).
- Slice 1 (local), 2026-12-05: magic link and Google sign-in. `apps/app`: `lib/auth.ts`
  (Better Auth 1.7.29, magic link 10 min hashed, Google, rate limits in Postgres,
  unverified-email users refused, Google tokens encrypted), `lib/server.ts` (env check,
  `withAuth`, `getSession`, outbox enqueue), `lib/forward.ts` (Origin check, form post to
  `auth.handler`, 303 with cookies); routes `/api/auth/[...all]`, `/sign-in/email`,
  `/sign-in/google`, `/sign-out`; pages `/sign-in`, `/sign-in/check-email`; dashboard
  layout redirects signed-out visitors (replaces the production 404); sign-out in the
  sidebar. Outbox: `0001_outbox` migration, `packages/db/outbox.ts`, `packages/core`
  (seal, topics, sign-in input), `packages/email` (template, Resend send), `apps/jobs`
  queue consumer and per-minute sweeper. `packages/platform`: `withDb`, resource names
  per mode. CI e2e job now has Postgres and throwaway env values. Our own form instead of
  Better Auth UI (owner). Dependencies: better-auth 1.7.29, resend 6.41.0 (approved in
  Phase 0); existing pg, drizzle-orm, uuidv7, zod, @types/node added to more packages.
  Evidence: `pnpm check`, `typecheck`, `test` (244), `build`, `test:db` (27: +16 auth,
  +11 outbox), `e2e` 36/36 (owner ran it after restarting `pnpm dev`). On the
  local build with curl: foreign or missing Origin 403 on all three form routes; bad email
  back with an error; outbox row sealed (no plain email or token); link signs in (302,
  `__Secure-` cookie, HttpOnly, Secure, SameSite=Lax, no Domain, 7 days); reused link
  `INVALID_TOKEN`; sign-out clears the cookie and the old cookie no longer opens the
  dashboard; Google start redirects to accounts.google.com with our callback, PKCE and a
  5-minute state cookie; no email or token in the server log; secret values absent from
  the build output. Deliberate breaks caught: row lock removed (concurrency test), plain
  token storage, no unverified-user hook, origin check off (one test each).
  Not tested: the sweeper re-sending a stuck row deployed; Safari, Firefox, real phones, a
  screen reader.
- Slice 1, 2026-12-07: local env is now one `secrets/.env` plus `secrets/.env.example`
  (owner); the per-Worker folders are gone. Vite `envDir`, the database scripts, e2e
  helpers and CI read the one file; `vite dev` sets `BETTER_AUTH_URL` to :5173 in the
  app's config. Cloudflare resources for preview are created (Hyperdrive with caching
  off, queue and dead-letter queue, `RESEND_API_KEY` on the jobs Worker).
- Slice 1 checked with real keys, 2026-12-07 (owner, in Chrome). Google project
  `papertwig-dev` (consent screen in Testing) with clients `Papertwig local` and
  `Papertwig preview`; preview Worker secrets set with `cf`, owner's copies in
  `secrets/.env`. Local `pnpm dev`: Google sign-in lands on the dashboard; a magic link
  arrived in Gmail through Resend and the jobs Worker and signed in; database shows one
  user for both methods, a Google account row with an encrypted access token, and the
  outbox row processed with its payload cleared. Merged as PR #5 (CI green), which
  deployed preview; Google and email-link sign-in both work on
  `papertwig-app-preview.<subdomain>.workers.dev`.

## Done (Phase 1)

- Slice 6 fix on preview, 2026-12-04 (`f972b90`): `x-request-id` equals `cf-ray` without
  its suffix on app and pages (health, home, 404). A client-sent `cf-ray` is replaced by
  Cloudflare before the Worker sees it, and a client `x-request-id` is ignored.

- Slice 6 on preview, 2026-12-04 (`78c6eab`): `/api/health` 200 with `no-store` on app and
  pages, HEAD 200; a forged `x-request-id` or `cf-ray` is replaced; 404s carry an ID. Bug:
  every ID was a UUID, because a Worker receives `cf-ray` as 16 hex digits without the
  `-MRS` suffix the response shows (seen in the invocation log). Fix: suffix optional,
  test added; deployed in `f972b90` (entry above). CPU time from Workers Logs (25 requests, all `ok`): warm
  3-13 ms, the first request on a fresh isolate 21-141 ms (above the Free plan's 10 ms;
  no errors seen). Cloudflare's invocation log stores the full URL and request headers:
  it redacts `Cookie`, `Authorization` and the query values `token` and `email`, but keeps
  other query values (`code`, `q`) and the visitor IP (`cf-connecting-ip`, `x-real-ip`).
  `cf observability tail --worker` received nothing twice; `--all` worked. Not tested:
  a `request.error` line on Cloudflare (no erroring route in a build).

- Slice 6, 2026-12-04: observability. `packages/platform`: `requestId`/`cfRay`
  (`cf-ray` if well formed, else UUID), `log` (one JSON line; primitives only, strings cut
  at 200, sensitive keys redacted), `logRequestError`. App and pages: `proxy.ts` sets
  `x-request-id` on request and response (client value replaced); `instrumentation.ts`
  `onRequestError` logs `request.error` (cf-ray, method, route pattern, error name,
  digest; no message, stack or path); `GET /api/health` `{"status":"ok"}`, `no-store`;
  Workers Logs on; `VINEXT_QUIET=1` in built Workers so vinext stops printing raw errors.
  Deploy smoke also checks `/api/health`. No new dependencies or secrets. Evidence:
  `pnpm check`, `typecheck`, `test` (187: +16 platform), `build`, `e2e` (29: +6) pass.
  On a local build (workerd) with two temporary throwing routes, since deleted: error lines
  carried route, `TypeError`/`RangeError` and the digest shown on the page; the error text,
  an email, and a `?token=` value appeared nowhere in the log; a sent `cf-ray` became both
  the response `x-request-id` and the logged `requestId`. Found on the way: vinext gives
  `onRequestError` the raw headers, so the first version logged a client's forged
  `x-request-id` (seen in the log); fixed by reading only `cf-ray`, then re-checked.
  Deliberate break: dropping `email` from the redaction list failed its test. Not tested:
  anything on Cloudflare (Workers Logs entries, `cf-ray` overwriting a client's value,
  `VINEXT_QUIET` on a deployed Worker), `onRequestError` for server actions, and the
  local dev line for `/dev/error` (the owner's dev server held :5173, so its console was
  not visible).

- Slice 5 deploys, 2026-12-04: PR #1 merged (`6c960ef`). CI on `main` green, then preview
  deployed by itself (run 47347397041, 70 s): migrate, three Workers, smoke 200/404 all
  passed; app-preview and pages-preview `/` 200, unknown path 404, `/dashboard` 404.
  Production started by the owner (run 47348194979, 70 s), same checks on `papertwig-app`
  and `papertwig-pages`. Owner saw the auth tables in both Neon databases. Found: the
  `production` environment had no required reviewer, so that run did not wait; the owner
  added it and the API now shows `required_reviewers: Bhavesh2k4`. The approval gate itself
  has not yet held a run. Rollback tried once on preview: after a re-run (second version
  `468d759a`), `cf workers deployments create --strategy percentage` pointed
  `papertwig-app-preview` at `7de98da8` (3 s, `/` 200 at once), then forward to `468d759a`
  (`/` 200, `/nope` 404). The first attempt failed: `--strategy` is required. Both versions
  are the same commit, so the rollback proves the pointer moves, not a visible change. Not
  tested: rollback in production, rolling back pages or jobs, a deploy that fails halfway.

- Slice 5 step 2, 2026-12-04: `workerName` (`packages/platform`) gives each
  `cloudflare.config.ts` a `-preview` name in preview mode and throws on unknown modes;
  app and pages set `workersDev: true`. `db:migrate:remote` (`packages/db/src/remote.ts`,
  `scripts/migrate-remote.ts`): CI only, `MIGRATE_TARGET` preview or production, pinned
  Neon endpoint per target, direct host, `sslmode=verify-full`; messages never hold the
  URL. `runMigrations` split so the local guard and the remote guard are separate.
  `.github/workflows/deploy.yml`: preview after green CI on a push to `main`, production by
  hand with approval; build, migrate, deploy jobs/pages/app, smoke 200/404. Docs: COMMANDS
  (CI, environments, rollback), ARCHITECTURE (environments, placement). No new
  dependencies. Evidence: `pnpm check`, `typecheck`, `test` (172: +3 `workerName`, +7
  remote guard), `build`, `test:db` (5) pass. `cf build --mode preview` gives
  `papertwig-{app,pages,jobs}-preview`, `production` the plain names, `--mode prod` fails;
  `cf deploy --prebuilt --dry-run` passes for all three in preview; a preview build deployed
  with `--mode production` is refused. Remote migrate refused outside CI and against
  localhost. Deliberate break: host pin removed, 2 tests failed (swapped secrets,
  look-alike host). Deploys, migrations and rollback: see the entry above.

- Slice 5 databases, 2026-12-04 (owner): Neon projects in Frankfurt, Postgres 18.
  Preview = endpoint `ep-jolly-darkness-bgkt7d7l`, production = `ep-restless-sunset-bhfp72yh`.
  Direct hosts with `sslmode=verify-full`, stored only as `DATABASE_URL` in the GitHub
  environments `preview` and `production` (production needs the owner's approval, both
  limited to `main`), with `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`.

- Slice 5 step 1, 2026-12-04: `.github/workflows/ci.yml`. Three jobs on Ubuntu 24.04 for
  every pull request and push to `main`: lint, types, unit tests, build; database tests
  (`postgres:18` service on 5434, passwordless `trust`, migrate, seed, `test:db`); e2e
  (Playwright Chromium `--with-deps`). No secrets, `contents: read`. Actions pinned by SHA
  (owner approved, all MIT): checkout v7.0.1, setup-node v7.1.0 (v7.2.0 was two days old),
  pnpm/action-setup v6.1.1. Evidence on PR #1: all three jobs green on Linux on `1973e9b`
  and `91f859e`; a deliberately failing unit test (`bbaec3b`) failed only the unit job with
  `expected 2 to be 3`, then reverted. Owner created a `main` ruleset (PR required, the
  three checks required, no force push or deletion, no bypass) and saw the PR show merging
  blocked. GitGuardian (owner's GitHub app, not required) flagged the CI Postgres password
  in `1973e9b` as a generic password: false positive, password removed in `91f859e`;
  GitGuardian passed on `289b923`. Not tested: CI on a fork PR.

- Slice 5 step 0, 2026-12-04: database region test (`spikes/03-region`, results in its
  README). Three Neon test projects (Singapore, Frankfurt, US East), one Worker and one
  Hyperdrive config (caching off, direct host) each, measured from the owner's machine in
  India with placement off and with targeted placement (`placement.region`). Placement cut
  each query from 24-144 ms to about 5 ms in every region; the region then only changes
  the hop from the visitor's entry point (MRS for the owner) to the Worker. Owner chose
  Frankfurt (DECISIONS). Deleted after the test, confirmed: the three Workers (URLs 404),
  the three Hyperdrive configs (`cf hyperdrive list` empty), the local `.env`; the owner
  deleted the spike Neon database before the test. Not tested: visitors entering at other
  locations (Mumbai, Delhi, US, Europe), Smart Placement (`mode: "smart"`).

- Slice 4, 2026-12-04: app shell. `packages/ui`: `sidebar` and `sheet` (shadcn base-nova,
  copied by hand, sidebar trimmed, existing tokens), `hooks/use-mobile`,
  `lib/sidebar-state` (cookie), `page-header`, `empty-state`. `apps/app`: `/dashboard`
  layout (sidebar, collapsible to icons with tooltips, a sheet below 768 px, 44 px trigger
  and rows on mobile), Home (three tool cards), `/dashboard/forms|feedback|testimonials`
  (their `data-tool`, sketch, honest "coming soon" empty state with a disabled action),
  `/dashboard/settings`, `loading.tsx`, `error.tsx` (root and dashboard), `global-error.tsx`,
  `not-found.tsx`, `/dev/error` (throws; 404 in production). `/dashboard` is a 404 in
  production until Phase 2 (owner). Root title template `%s · Papertwig`. No new
  dependencies, no schema change, no new env variables. Evidence: `pnpm check`,
  `typecheck`, `test` (162: +2 cookie, +4 nav, rest the contrast and raw-hex scans picking up the new
  components), `build` and `e2e` (23: +16 in `shell.spec.ts`) pass; shell spec also passed
  twice more on its own. Deliberate breaks caught: production guard removed (3 e2e),
  `error.message` rendered (1 e2e), Home matching every page (1 unit). The e2e run also
  caught `Button nativeButton={false}` giving links `role="button"`; fixed with
  `buttonVariants`. Headless Chromium on the dev server at 390, 768 and 1440 px (dark mode
  emulated): no sideways scroll, no console errors on shell pages, collapsed tooltip shows,
  Escape closes the sheet and focus returns to the trigger. A temporary throw and delay in
  Settings (reverted) showed the skeleton and the dashboard error page with the sidebar
  kept and no message shown. Not tested: `global-error.tsx` (needs the root layout to
  fail), real phones, Safari and Firefox, a screen reader, the shell in a production build
  (it is a 404 there by design), Cmd/Ctrl+B conflicting with editors later (Phase 3
  builder).

- Slice 3, 2026-12-04: design system, rebuilt on the
  owner's landing design (`docs/design/landing-reference.html`, see DECISIONS).
  `packages/ui`: `theme.css` (ink, cream, blue/yellow/pink/orange 50-900 OKLCH scales,
  `data-tool` accents, hard shadows, viewport type scale, Inter + Bricolage Grotesque +
  Instrument Serif self-hosted, reduced motion); 17 shadcn components on Base UI restyled
  (pills, 2px ink edges, card variants default/flat/loud, `ButtonArrow`); new `typography`,
  `sticker`, `section`; `marks` (twig logo, three bird marks); `Bird` sketches
  (pre-made WebP, empty states only). `apps/app` `/dev/ui` shows colours and scales,
  the three tools side by side (quiet), a loud sample, type, marks, every component and
  state (404 in production). Added @base-ui/react 1.9.0, class-variance-authority 0.7.1,
  cn 0.5.2, lucide-react 1.86.0, sonner 2.0.8, tw-animate-css 1.4.0, shadcn 4.23.1 (dev),
  @fontsource-variable/inter, @fontsource-variable/bricolage-grotesque and
  @fontsource/instrument-serif 5.3.0 (owner approved); Geist removed. Evidence: `pnpm
  check`, `typecheck`, `test` (108, of which 92 contrast/hex, including every tool's
  accent pairs), `build` and `e2e` (7) pass. Deliberate breaks caught: Forms link colour
  set to blue-500 (4 contrast fails); earlier: weaker muted text, raw hex in a component,
  faded focus ring, production guard removed. Headless Chromium on `/dev/ui` in dev at 390
  and 1440 px: no horizontal overflow, no console errors, all sketches load, ink focus
  ring on every control, dialog opens with Enter and Escape returns focus, reduced motion
  collapses animation. Follow-ups from the owner's review: light only enforced (inputs had
  gone grey under macOS dark mode; checked again with dark mode emulated), beak outlines on
  the bird marks. Not tested: real phones, Safari and Firefox, a screen reader,
  768 px on `/dev/ui`, page weight after the font change (not re-measured).
- Slice 2, 2026-12-03: local data. `docker-compose.yml` runs
  `postgres:18` (18.7, same as Neon) on 127.0.0.1:5434. `packages/db`: Better Auth tables
  (option A, owner) with `timestamptz`, migration `0000_auth`, `migrate` and `seed`
  (two users, two workspaces, one owner each), both refusing non-local hosts.
  `packages/platform`: `parseEnv` (Zod; error lists names only). Env lives in
  `secrets/<worker>/` (`.env.example` committed with names only, `.env` git-ignored);
  each app's Vite `envDir` points there. Added drizzle-orm 0.45.4, pg 8.23.1, zod 4.6.7,
  uuidv7 1.2.1, drizzle-kit 0.31.11, @types/pg 8.23.1 (owner approved). Evidence: `pnpm
  check`, `typecheck`, `test` (16), `test:db` (5), `build` and `e2e` (4) pass. Migrate and
  seed each run twice by hand: 1 row in `__drizzle_migrations`, 2 users, 2 workspaces,
  2 members. Deliberate breaks caught: loose host match (unit), duplicate members on
  re-seed (db), a value in an `.env.example` (unit). Missing `.env`, a non-postgres URL,
  a Neon-like host and Docker stopped each give a one-line error with no secret in it.
  Not tested: that a Worker actually receives a value from `secrets/<worker>/.env` (no
  Worker reads a variable yet; checked by reading `@cloudflare/vite-plugin` 2.0.0-rc.8,
  which loads `.env` and `.env.local` from `envDir`). Linux or CI (slice 5).
- Slice 1, 2026-12-03: pnpm workspace with the full `ARCHITECTURE.md` layout. `apps/app`
  and `apps/pages` (create-vinext-app 1.1.0, then pinned to the Phase 0 versions, demo
  content and `/api/hello` removed, placeholder page), `apps/jobs` (Worker, `fetch` -> 404,
  no bindings), and empty stubs with a README for `apps/widget`, `packages/core`, `db`, `ui`,
  `email`, `platform`. `packages/config`: strict tsconfigs (`noUncheckedIndexedAccess`).
  Added Biome 2.6.9, Vitest 5.1.2, Playwright 1.65.1 (owner approved). vinext advisories
  rechecked: still only GHSA-8969-277p-8rrm and GHSA-2956-r8mj-w5c4, both fixed below our
  floor. Evidence: `pnpm check && pnpm typecheck && pnpm test && pnpm build` pass; a planted
  lint error (`any`, `!`, `==`, `debugger`), a type error and a failing test each made the
  command exit non-zero; `pnpm e2e` 4/4 (each app: home 200 with its heading, unknown path
  404), also while `pnpm dev` was running; `pnpm dev` served 200/200/404 on 5173/5174/5175.
  Fresh copy (tracked and new files only, no `node_modules`) in a temp folder: frozen
  install, check, typecheck, test, build and e2e all pass. Not tested: Linux or CI (slice 5).

## Done (Phase 0)

- Slice 0: git repo, `.gitignore`, doc fixes from the Phase 0 review.
- Slice 1: `spikes/01-hello-workers` deployed to
  https://papertwig-spike-01.bhavesh-oct2k4.workers.dev. Server Component, route
  handler and Server Action (Zod validation, valid/empty/over-length) PASS deployed
  and locally in workerd. Typecheck and build pass. Installed: vinext 1.4.7,
  @vinext/cloudflare 1.5.0, Vite 8.3.0, React 19.3.1, TypeScript 6.0.3, Zod 4.6.7,
  cf 1.0.0-rc.7, @cloudflare/vite-plugin 2.0.0-rc.8. Server bundle 100 KB gzipped
  (method not recorded).
- Slice 2: same spike, `/api/ping` through Hyperdrive (caching disabled, confirmed
  with `cf hyperdrive get`) to Neon (Postgres 18.7, ap-southeast-1). Migration
  `0000_spike_ping` ran locally (Docker Postgres 17) and on Neon; a second run applied
  nothing (one row in `__drizzle_migrations` on each). Insert then immediate read PASS
  locally and deployed; 20/20 read-after-write fresh deployed, two runs. Validation,
  401 and 404 checks PASS. `db/checks.ts`: tenant isolation and input checks, 14/14
  PASS locally. Added drizzle-orm 0.45.4, pg 8.23.1, uuidv7 1.2.1, drizzle-kit 0.31.11,
  @types/pg 8.23.1. Server JS gzipped (all bundle `.js`, `gzip -9`): 326 KB at slice 1,
  373 KB now (+47 KB).
- Slice 3: Better Auth 1.7.29 magic link + organization, Resend 6.41.0. Migration
  `0001_auth` ran locally and on Neon; a second run applied nothing (two rows in
  `__drizzle_migrations` each). `db/auth-checks.ts` 41/41 PASS locally: input, link host
  from `BETTER_AUTH_URL`, hashed token, single use, expiry, email case, cookie flags,
  rate limit (6th request 429), B cannot read, list, activate, rename or delete A's
  workspace, sign-out. `db/checks.ts` still 14/14. Deployed preview with curl: dashboard
  redirects to sign-in, invalid link shows the error, 6th link request in a minute is 429
  (requests 1.0-1.5 s each including Resend). Bundle JS (same method): 608 KB (+235 KB).
  Owner's manual pass on the preview, 2026-12-02: sign up, create workspace, sign out,
  sign in again, reused link rejected. PASS.

- Slice 4: outbox (`0002_outbox`, sealed payloads), queue consumer
  and cron sweeper in `spikes/02-jobs`; sign-in email moved to the outbox.
  `db/outbox-checks.ts` 40/40 PASS locally, including forced failure after the effect
  (retry, one effect) and two consumers at once (one effect); removing the row lock makes
  the concurrency checks fail. `checks.ts` 14/14, `auth-checks.ts` 41/41. Typecheck and
  build pass for both spikes. Local `vite dev` of the jobs Worker: sweep -> consume ->
  forced failure -> queue retry after 30 s -> done, 1 effect, 2 attempts, payload cleared.
  A real sign-in request wrote a sealed `auth.magic_link` row (no plaintext email or
  token); the local jobs Worker decrypted it, Resend rejected the dummy key (401) and
  the job was marked `permanent:validation_error` without retries. Jobs bundle 147 KB
  gzipped (Vite report).

  Deployed 2026-12-02: queues `papertwig-spike-outbox` and `-dlq` created; consumer
  confirmed with DLQ, 5 retries, 30 s delay, batch 10. `0002_outbox` on Neon (a second
  run applied nothing). Jobs Worker `papertwig-spike-jobs` (Workers Logs on, no
  workers.dev URL); secrets confirmed `secret_text`. Forced failure deployed, second
  run: first attempt at +46 s (cron), retry at +76 s, done, 1 effect, 2 attempts,
  payload cleared; logs show `outbox.sweep` and `outbox.consume` retry then done. Magic
  link deployed to `delivered@resend.dev`: request 200 in 2.0 s, processed 5.7 s after
  the row was written, 1 attempt, no error, payload cleared. Owner signed in on the
  preview with a real inbox, 2026-12-02: link arrived via the queue and worked. PASS.

- Slice 5: KV snapshot, Turnstile, Analytics Engine (option A: no Postgres fallback).
  `POST /api/publish` -> outbox `spike.snapshot` -> jobs Worker writes KV
  `snap:v1:<host>:<slug>` (same version no-op, older never replaces newer) -> `/p/<slug>`
  reads KV, writes one AE data point (IDs only), shows Turnstile; Server Action verifies
  (fails closed). KV namespace `papertwig-spike-snapshots` shared by both Workers; AE
  dataset `papertwig_spike_views`. `db/edge-checks.ts` 50/50 (two deliberate breaks
  caught); `checks.ts` 14/14, `auth-checks.ts` 41/41, `outbox-checks.ts` 40/40; typecheck
  and build pass for both. No new dependencies, no migration. Deployed 2026-12-02:
  publish rejects missing/wrong token (401) and bad body (400); job processed 6.2 s after
  the row (1 attempt, payload cleared); page served v1 58.3 s after publish (the earlier
  404 reads cached the miss in KV for about 60 s) and v2 34.0 s after publish. AE: 21 views
  sent, query showed 21/21 (no sampling) within about 45 s of the last view. Turnstile
  deployed in Chrome with Cloudflare test keys: always-pass "Verified." (twice, widget
  reset between), always-fail rejected. Locally the server logged `ok` for two submits.
  Workers Logs then turned on for the web Worker; deployed spent-token key (`3x`) logged
  `rejected` with `timeout-or-duplicate`, and after restoring `1x` the log showed `ok`.
  Secret changes took up to about 2 minutes to reach the edge.

- Slice 6 (local): `lib/host.ts` sorts requests by `Host`; `proxy.ts` keeps app routes off
  `*.papertwig.link` and `/p/*` off the app host; `/p/<slug>` resolves the project from the
  subdomain in Postgres (`0003_spike_project`, local only so far) and serves the KV
  snapshot only if its workspace matches. Publish derives workspace and host from the
  project row. `db/host-checks.ts` 63/63 PASS; three deliberate breaks tried, the first
  run missed one (loose app-host match), a check was added and now catches it.
  `checks.ts` 14/14, `auth-checks.ts` 41/41, `outbox-checks.ts` 40/40, `edge-checks.ts`
  51/51; typecheck and build pass for both spikes. Local `vite preview` with `Host`
  headers: `demo.papertwig.link/p/launch` 200 (also uppercase plus port); unknown project,
  unknown page, `www`, nested name, pages `/`, `/dashboard`, `/sign-in`, `/api/auth/*`,
  `/api/publish`, app-host `/p/launch`, unknown host and both `X-Forwarded-Host` spoofs
  404; no `Set-Cookie` on any pages-host reply; CSS loads on the pages host. Publish: 401
  without token, 202 for `demo`, 404 unknown project, 400 bad body, body
  `workspaceId`/`host` ignored. No new dependencies.

  Deployed 2026-12-03 (owner approved): `0003` on Neon (4 rows in `__drizzle_migrations`
  after two runs), `demo` project row, proxied `AAAA *.papertwig.link -> 100::` and route
  `*.papertwig.link/*` to `papertwig-spike-01` (workers.dev kept as the app host). HTTPS
  certificate valid on `demo.papertwig.link` at once. Live publish of `demo` -> queue ->
  jobs Worker -> KV: page served 63 s after publish. Same checks as locally, live: 200 for
  the page (also uppercase host); 404 for unknown page, unknown project, `www`, pages `/`,
  `/dashboard`, `/sign-in`, `/api/auth/*`, `/api/publish`, app-host `/p/launch` and both
  `X-Forwarded-Host` spoofs; no `Set-Cookie` on any reply; a `Host` header naming the app
  on the pages address got Cloudflare's 403 before the Worker. `a.demo.papertwig.link`
  fails TLS (free certificate is one level), as designed. Turnstile Server Action on
  `demo.papertwig.link` in Chrome: "Verified." Bundle upload 585 KB gzipped (wrangler-style
  report, not the earlier `gzip -9` method).

  Also checked 2026-12-03 on `demo.papertwig.link/p/launch` (headless Chrome, page inside a
  frame of exact width, because desktop Chrome will not size a window below about 500 px):
  390 px and 1440 px with JavaScript on, and 390 px with JavaScript off (profile setting):
  all content server-rendered and styled, nothing overflows. JavaScript off: no Turnstile
  widget; the form still posts as plain HTML (the same fields sent with curl) and the server
  answers "Verification failed" (fails closed); the same post from a foreign `Origin` gets
  403. Gap for Phase 3: a visitor without JavaScript cannot pass Turnstile and is not told
  why until they submit; add a `<noscript>` note.

- Slice 7 (local): Dodo test-mode probe. `lib/billing/` holds the `BillingProvider`
  interface (createCheckout, verifyWebhook), the Dodo adapter and the webhook handler;
  `POST /api/billing/webhook` reads the body once as text, verifies it with
  `standardwebhooks`, then in one transaction inserts `billing_event` (unique provider +
  event id) and upserts `subscription` only if the event is newer. Dashboard "Test
  checkout" uses the session's active workspace. Migration `0004_spike_billing` on local
  and Neon (5 rows in `__drizzle_migrations` after two runs). `db/billing-checks.ts`
  49/49; three deliberate breaks (no timestamp guard, ignore duplicates, skip signature)
  failed 4, 2 and 13 checks. Other suites: `checks` 14, `auth-checks` 41, `outbox-checks`
  40, `edge-checks` 50 (slice 6 entry said 51; the file is unchanged since slice 5's
  50/50, so 51 was a typo), `host-checks` 63, all PASS; typecheck and build pass for both
  spikes. Local workerd via `vite preview`: tampered, re-serialised and unsigned bodies
  401; valid 200 (stored once); replay 200 duplicate; valid signature with bad payload
  400; GET 405; foreign `Origin` still 200 (server to server; the signature is the only
  check). A test checkout session was created with the scoped key (Checkout Sessions
  write, Subscriptions and Products read) in 247 ms. Added dodopayments 2.63.1,
  standardwebhooks 1.3.0. Bundle upload 607.76 KiB gzipped (+23 KiB on slice 6).

  Deployed 2026-12-03 (owner approved): `0004` on Neon, secrets `DODO_PAYMENTS_API_KEY`
  and `DODO_PAYMENTS_WEBHOOK_KEY` set, endpoint added in Dodo test mode. Live checks with
  the real secret: tampered, re-serialised and unsigned bodies 401; valid 200 stored once;
  replay 200 duplicate; bad payload 400; GET 405; `demo.papertwig.link/api/billing/webhook`
  404; dashboard and `/p/launch` unchanged. Owner's test checkouts: the international card
  4242 fails for an Indian billing address (Dodo test mode wants its Indian test card, which
  opens a simulator); two failed attempts sent `subscription.updated`, `subscription.failed`
  and `payment.failed`; the successful one sent `payment.succeeded`, `subscription.renewed`,
  `subscription.updated`, `subscription.active`, all within about 0.6 s, each received
  0.4 to 1.5 s after the event. Checkout metadata reached the subscription webhook: the
  workspace's row went `failed` -> `active` with period end a month out. 10 real events,
  10 rows. Dodo "Replay this message" reuses the same `webhook-id` (`msg_...`); Dodo shows
  the replay attempt Succeeded (our 200), with no new row and subscription `updated_at`
  unchanged.
  Found: Dodo gives every event from one action the same `timestamp`, so the same-timestamp
  rule keeps whichever arrives first. Correct here (same snapshot), but Phase 6 should
  refetch the subscription on equal timestamps. Dodo's dashboard IDs (`evt_...`) differ
  from the `webhook-id` (`msg_...`) we key on.

- Slice 8 (budgets): `/p/<slug>` is now a sample form (email, name, topic, message,
  Turnstile). The Server Action does Zod, then Turnstile, then host lookup and insert into
  `spike_submission` (`0005_spike_submission`, local and Neon, 6 rows in
  `__drizzle_migrations` after two runs). `db/submission-checks.ts` 25/25. One deliberate
  break (no workspace check on insert) failed 5 checks. Other suites unchanged and PASS
  (14, 41, 40, 50, 63, 49). Typecheck and build pass for both spikes. Local HTTP: foreign
  `Origin` 403 with no row; invalid input shows an error with no row; a `workspaceId` form
  field is ignored; unknown project 404 (`no_project`); logs hold timings only. No new
  dependencies. Owner chose "measure, fix, measure": the first deploy shipped Zod to the
  browser through a shared import, then `lib/topics.ts` fixed it (one file not in the plan).

  Deployed 2026-12-03, measured from India against `demo.papertwig.link/p/launch`:

  | Item | Budget | Result | Verdict |
  |---|---|---|---|
  | Worker bundle | none set | upload 608.57 KiB gzipped (2173 KiB raw), +0.8 KiB on slice 7; startup 62 ms (42 ms on the first deploy) | recorded |
  | Worker CPU (Analytics API, sampled) | none set | page p50 15.2 ms, p99 31.5 ms (49 req); submit p50 18.1 ms, p99 27.8 ms (100 sent) | recorded |
  | Our JS, gzip -9 of the scripts loaded | none (150 KB dropped by owner) | 144.2 KiB (147.7 kB); 166.0 KiB before the Zod fix. Wire (zstd plus headers): 153.8 KiB | recorded |
  | Third-party JS (wire) | not counted | Turnstile 27.6 KiB, Cloudflare beacon 10.2 KiB (zone-injected) | recorded (~182 KiB total) |
  | LCP, Lighthouse 13.6.0 mobile, median of 5 | < 2.5 s | 966 ms (915-1876); 958 ms before the fix | PASS |
  | Submit, 100 plain-HTML posts one at a time | p95 < 800 ms | p50 631, p95 722, max 845 ms; 100/100 stored | PASS, 78 ms margin |

  Where the submit time goes (Workers Logs, 100 events): server total p50 304 ms, p95 326;
  host lookup p50 150 ms, insert p50 147 ms, Turnstile (test keys) 4 ms. The rest (~330 ms)
  is the network: requests from India run in Marseille (`colo=MRS`), and Neon is in
  Singapore, so every query is a ~150 ms round trip. Page TTFB (curl, 50) p50 631 ms. This
  also explains the `/api/ping` latency noted in slice 2. Our JS is ~145 KiB of vinext and
  React runtime (react-dom 66, vinext runtime and router 68, RSC client 8) plus 1 KiB of
  form, so the framework alone sits at the budget.
  Not measured: a true cold start (the first submit, 663 ms, came minutes after the deploy);
  a real phone (Lighthouse simulates one). The demo page is tiny, so LCP is a best case.

## Next

Owner, on preview: publish a form with a file question on
`<project>--preview.papertwig.link`, submit it (the Turnstile widget should pass by
itself or with one click), then in Responses search for it, move it to Spam and back,
open its file and delete it. After that, measure submit p95 on preview. Production
`PAGES_URL`, `FILE_LINK_KEY`, a production Turnstile widget and its keys, and the
`*.papertwig.link/*` route wait for launch. Then slice 9 (email alert) plan.

Owner: on preview, sign in and check the session cookie flags, the per-address limit,
and rename, export and delete. Still to place in Phase 2: a database readiness check next to `/api/health`. Preview pages get
their own site (`*--preview.papertwig.link`) in slice 5 (DECISIONS, slice 5).
Open with the owner: the logo (twig mark is a placeholder),
"Start free" routing (DECISIONS, design direction). Phase 7 builds
the landing page from the reference, with the flock selector above its panel.

Spike resources deleted 2026-12-03 (owner ran the commands): Workers `papertwig-spike-01`
and `-jobs`, queues `papertwig-spike-outbox` and `-dlq`, KV `papertwig-spike-snapshots`,
Hyperdrive `papertwig-spike-01`; re-listed, the account has none of these left. Owner also
deleted the AE read token, the Dodo test webhook and the Dodo test subscription. Kept: the
Neon database (slice 2 region test), the AE dataset (no delete command; test data only),
and `spikes/` for reference.
The Resend key was rotated by the owner on 2026-12-13. (The Neon spike database whose
password leaked was deleted by the owner on 2026-12-04.)

Cleanup done 2026-12-03 (owner approved): `/api/ping` route and `smoke-db.mjs` removed and
redeployed (GET and POST now 404; `SPIKE_TOKEN` kept for `/api/publish`); 100 Neon and 21
local `spike_submission` rows deleted; `RESEND_API_KEY` deleted from the web Worker.

## Open issues and blockers

- `vite dev` for the jobs Worker stops at start ("Failed to load url
  .../packages/core/src/index.ts ... Does the file exist?"), on main too (seen 2026-12-12,
  after "Re-optimizing dependencies because lockfile has changed"). `pnpm build` works.
  Not yet looked into; a stale Vite dependency cache is a guess.
- `pnpm test:db` prints one pg warning ("client.query() when the client is already
  executing a query"); it was there before the security review fixes. Find which test
  shares a client across parallel queries.

- Production launch (Phase 4 slice 7, owner brought it forward on 2026-12-13). Done: the
  Resend domain `mail.papertwig.com` (verified, EU), the Google client `Papertwig
  production`, the app's custom domain and the pages route in config. Done before the
  first production deploy of this code (2026-12-13, with the owner's approval): production
  queues `papertwig-outbox` and `-dlq` created with cf, and every production Worker secret
  set from the owner's `secrets/.env` (app: `BETTER_AUTH_URL`, `BETTER_AUTH_SECRET`, Google
  pair, `OUTBOX_KEY`, `PAGES_URL`, `FILE_LINK_KEY`, `SIGNUP_EMAILS`; pages: `PAGES_URL`,
  `FILE_LINK_KEY`, `OUTBOX_KEY`, Turnstile pair; jobs: `OUTBOX_KEY`, `RESEND_API_KEY`,
  `APP_URL`), plus the new Resend key on the preview jobs Worker (both keys were reset);
  `cf workers secrets list` shows every name. Hyperdrive and KV exist. Owner, same day:
  production Turnstile widget, R2 bucket `papertwig-uploads` exists,
  Email Routing for `privacy@papertwig.com` (test mail arrived), Web Analytics off on
  papertwig.link and on for papertwig.com (disclosed in the notice), Google consent
  screen published (home page and privacy links set, no logo, so no review needed).
- Sign-in UI and the logo are a bare working version; refactor both later (owner,
  2026-12-07).

- Invocation logs (visitor IPs, seven days): decided, kept on and disclosed in the
  `/privacy` notice (DECISIONS 2026-12-13). Never put secrets in query strings.
- Cold-start CPU (21-141 ms) is above the Free plan's 10 ms per request. Watch for error
  1102 on preview; a reason to move to Workers Paid before launch (DECISIONS).

- Build prints warnings from inside vinext (INEFFECTIVE_DYNAMIC_IMPORT,
  SOURCEMAP_BROKEN). Not from our code; recheck on vinext upgrades.
- The first Server Action call right after the first deploy took tens of seconds;
  every later call, including after reload, took about 200 ms. Not explained.
- Not tested: the Server Action form with JavaScript disabled.
- Requests from India run in Marseille (MRS). Resolved for the database by Frankfurt plus
  targeted placement (slice 5 step 0, ~5 ms per query). Submit p95 not re-measured yet.
- `*.papertwig.link/*` route removed 2026-12-03 (owner deleted it in the dashboard; `cf`
  has no zone-route command and deploy does not delete routes). Checked: subdomains now get
  Cloudflare 522/523, the app host still serves. The domain and its DNS record stay.
- Workers plan not confirmed. If it is Free, CPU p50 15-18 ms is over the 10 ms limit
  (no errors seen so far).
- `drizzle-kit` 0.31.11 depends on deprecated `@esbuild-kit/core-utils` and
  `esm-loader` (pnpm warns; dev only). Its esbuild install script is denied
  (`esbuild: false`) and `generate` works. Recheck on drizzle-kit upgrades.
- Neon spike password leak (2026-12-02): closed; the owner deleted that database on
  2026-12-04, and `spikes/01-hello-workers/.env.neon` was deleted the same day.
- The three region-test Neon URLs were pasted in chat on 2026-12-04 (owner's choice,
  throwaway). Owner to delete those three Neon projects.
- Resend API key pasted in chat on 2026-12-02: closed, the owner rotated it on 2026-12-13
  (`secrets/.env`; the deployed jobs Workers get the new key with `cf`).
- Slice 3 not tested: cookie flags on the deployed host (checked locally only);
  JavaScript disabled; 390/1440 px.
- Deployed, a POST to `/api/auth/sign-in/magic-link` with a foreign `Origin` returns
  vinext's 404 page; locally Better Auth returns 403. Both reject; the layer is unconfirmed.
- An older `vite preview` of this spike (started 19:25 on 2026-12-02) still holds local
  port 4173, so the local auth URL uses 4180. Stop it by hand if not needed. On
  2026-12-03 it also held the default workerd inspector port 9229; the new apps use fixed
  inspector ports 9241-9243 in dev, so it no longer blocks them.

- Domains bought 2026-12-03: `papertwig.com` (app), `papertwig.link` (pages). Owner's
  name check found only "papertwigs" (Etsy floral shop); no formal trademark search.
- Papertwig logo and favicon not made (see `assets/README.md`).
- Payment processor applications not confirmed (Dodo test mode works; apply to Creem).
- `pg` 8.23.1 warns that `sslmode=require` will mean weaker checks in pg 9; set
  `sslmode=verify-full` in the Neon URL in Phase 1.

- Slice 4: right after the first jobs deploy nothing ran for about 6 minutes (the job
  stayed at 0 attempts); logs were off then, so the cause is unknown. After enabling
  logs and redeploying, every run worked on time. Recheck on the next fresh deploy.
- Slice 4 not tested: the dead-letter queue on Cloudflare, a queue send failing inside
  the sign-in request (the sweeper should pick the row up within about 3 minutes), and
  the Resend idempotency key actually suppressing a duplicate (checked by design only).
- The Neon connection string, password included, was printed in this session's tool
  output on 2026-12-02 (`.env.neon` value is quoted): one more reason to rotate it.

- Slice 6: `apps/pages` takes the `*.papertwig.link/*` route in Phase 3. Local preview needed `__VITE_ADDITIONAL_SERVER_ALLOWED_HOSTS` (Vite's host
  check, local only).

- Slice 5: a KV miss is cached at the edge for about 60 s, so a page that 404'd just
  before publish can stay 404 for a minute. Phase 3 previews read Postgres; keep it in
  mind for the publish UX.
- Slice 5: Analytics Engine had to be switched on once per account in the dashboard;
  until then the SQL API answered 403 to a correctly scoped token. Do it for the
  production account too.
- Slice 5: deployed `SPIKE_TOKEN` did not match local `.env`; with the owner's OK it was
  set to the local value on 2026-12-02 (the old deployed value is gone).
- The `analyticsSql` Worker binding is used by the slice 7 rollup but untried on Cloudflare
  (remote only; locally it throws). First check on the preview deploy.

## Waiting on the owner

- Accounts and test keys listed in `START-HERE.md`.
