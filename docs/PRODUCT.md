# Product spec (V1)

## Who and why

Solo founders, indie makers and creators who are launching something and do not
want four subscriptions. The promise: **collect signups, show progress and prove
people like it, from one login and one script tag.**

Lead the marketing with the **referral waitlist template**. "Unlimited forms" is not a
differentiator.

## Names

The product is **Papertwig**. It has three tools, each a plant growing from the twig
(owner, 2026-12-15; they were birds before). Show the plant name with its plain function
word: "Dandelion Testimonials", never "Dandelion" alone.

| Tool | Name | Like | Why this plant | Phases |
|---|---|---|---|---|
| Forms, including the waitlist template | **Pitcher Forms** | Youform | A pitcher plant catches what falls in | 3 to 4 |
| Ideas board, roadmap and changelog tab | **Acorn Feedback** | Canny | Small ideas grow into oaks | 7 |
| Testimonials | **Dandelion Testimonials** | Senja | Its seeds spread, like word of mouth | 8 |

A waitlist is a template inside Pitcher Forms, not a separate tool. The changelog is a tab
inside Acorn Feedback. The dashboard is just "the dashboard". Do not add more plant names.

In code, database tables, routes and API names use the plain words (`form`, `waitlist`,
`idea`, `changelog_post`, `testimonial`). Plant names live only in UI copy, marketing and
illustrations. In the dashboard a project's tabs use plain names (Forms, Feedback,
Testimonials) and the top bar's title shows the plant name of the open tool. The tools live under the main domain (`/forms`, `/feedback`,
`/testimonials`); do not buy separate domains for them.

## Principles

- First published waitlist within five minutes of signup.
- Fewer options with good defaults beat many settings.
- Never lose a submission.

## Release order

All three tools launch together (owner, 2026-12-16). Build order: Pitcher Forms with the
waitlist template, billing, workspaces and invites, Acorn Feedback, Dandelion
Testimonials, the MCP server, then UI and checks, templates and a pricing check; launch is last.

## 1. Pitcher Forms (with a waitlist template)

**Question types:** short text, long text, email, phone, number, date, address,
contact information (name, email, phone), single choice, multiple choice, dropdown,
picture choice, rating, opinion scale, NPS, slider, ranking, matrix, file upload,
signature (a drawn signature; not a legally binding e-signature) and testimonial
permission (a box the visitor ticks so the owner may publish their answers as a
testimonial; owner, 2026-12-22).

**Layouts:** single page, one question per step, or sections (pages of questions).

**Logic** (owner, 2026-12-08): show/hide rules with several conditions, jumps to a later
question (dynamic paths), hidden fields filled from the link, answer recall in labels,
variables and calculations, quiz scoring and different endings chosen by rules. Logic
only moves forward, so a form can never loop. The builder also shows the logic as a
flowchart.

**Look:** themes (ready-made and the workspace's own), 14 fonts, colours, gradients, a picture on
any page or behind the form, and a loading screen, on every plan. On paid plans the logo, the owner's
own logo on the loading screen, custom domains and badge removal.

**Filling in:** on paid plans a visitor's unfinished answers wait in their browser for a week, and an
Email question can ask for a code sent to the address.

**Templates:** the waitlist template plus a small set of ready-made forms.

**Publishing:** draft and published versions; editing a live form never breaks old
responses.

**Responses:** table, detail view, search, CSV export, delete, signed webhooks
(every plan) and an email alert on every response (paid plans). Uploaded files and signatures are kept
in R2 and opened from the dashboard by short-lived links.

**Form analytics:** views, starts, completions, completion rate and drop-off per
question.

**Sharing:** hosted link, inline and popup embed, QR code.

**Spam:** Turnstile, honeypot, rate limit, spam folder.

**Waitlist template:** a form of kind `waitlist`, not a separate tool. Email plus optional questions; email verification; personal
`?ref=` link; queue position; configurable "spots jumped per verified referral"
(default 5); share buttons; status page; CSV export.

Referrals count only after the invited person verifies. Block self-referral and
disposable email domains.

**Acceptance examples**

- Given a published form, when a visitor submits valid answers, then the owner
  sees the response and it is in the next daily summary email (on a paid plan also in an
  email of its own, if the owner switched that on for the form).
- Given a double click or retry, then only one response is stored.
- Given a Free workspace over its cap, then the response is stored, locked and
  counted, and the owner is asked to upgrade. The visitor sees success.
- Given locked responses, when the owner upgrades, then they show, oldest first, as far as
  the limit reaches. A new month alone doesn't unlock them (Plans, "Past a limit").
- Given 5,000 locked responses on Free, then every form of the account says "This form
  stopped accepting responses." and shows as Closed to its owner, until they upgrade.
- Given an unverified invitee, then the referrer's position does not change.

## 2. Acorn Feedback (ideas, roadmap, changelog tab)

- Markdown posts with tags, draft and publish, hosted page, RSS feed.
- Embed: launcher button with unread dot, drawer with latest posts and top ideas
  (read-only; its links open the board); or the roadmap or the changelog in a page of the
  customer's site, to read. Every plan.
- One board per project, at `<project>.papertwig.link/feedback` (and a customer domain).
- Around it, if the owner likes: links, a colour and a footer; a logo and up to 3 banners on paid plans.
- Visitors submit ideas into an **approval queue** and upvote approved ones.
- One vote per verified voter per idea; a vote counts once the voter confirms their email
  (one confirmation per browser, then one click).
- Categories; sort by top, new and trending; search; similar ideas shown while a new one is
  typed (word and typo matching).
- The owner merges duplicates (votes kept, each voter once; no unmerge), posts one official
  reply per idea, and adds ideas of their own, at no votes.
- Public pages show a name only if given, vote counts but not voters, never an email.
- Statuses: open, planned, in progress, shipped, declined; roadmap view by status.
- A changelog post links the ideas it shipped (up to 20); publishing marks them shipped and,
  on paid plans, emails their verified voters and authors once per post, 10 minutes later
  (one-click unsubscribe per project).
- Comments from verified people; the owner hides or deletes them.
- Email digests, off until the owner switches them on per board (paid plans): weekly on
  Mondays, to verified voters, commenters and authors, with the week's new posts and the
  ideas they follow that moved; one-click
  unsubscribe (the same as the shipped emails').
- Webhook on new post, new idea, new comment and status change.

## 3. Dandelion Testimonials

- Hosted collection form: rating, text, name, role, avatar (PNG, JPEG or WebP,
  up to 1 MB), optional YouTube or Loom link, explicit consent to publish. The owner sets
  its words, which optional questions it asks, its theme and, on paid plans, its logo.
- Invites on paid plans: the owner pastes customers' addresses; each gets an email with a link of their own,
  one reminder, and a way to unsubscribe. The owner sees who has replied.
- "Verified purchase" on paid plans: the owner connects Stripe or Dodo Payments with a key that only reads, the customer
  confirms the email they paid with by a code, and the mark stays while the payment does.
- Manual add and CSV import.
- Approve or reject. Only approved items with consent are public.
- Tags, search, and filters by rating and tag.
- A Pitcher Forms response can become a testimonial, with the person's consent.
- Masonry wall, carousel and a single-testimonial embed, hosted and embedded; several of
  each, each showing a chosen set. Review markup on the hosted wall.
- Posts from X, LinkedIn, Reddit, Bluesky, Threads and Product Hunt, with a link to the
  source, the date posted and an optional handle, and no rating. A Bluesky or X post is filled
  in from its link, has a "Verified" mark and is checked daily; the others are typed in. A wall shows
  the platform's own card for a post on X, Threads, Reddit or LinkedIn. Our own card shows
  its platform's mark in the platform's colour (from Simple Icons; LinkedIn's terms allow
  none, so it is named in text only), never a copy of the platform's interface. The owner
  confirms permission to show each post.
- No video hosting. No scraping of other platforms.

## Everywhere

- "Made with papertwig" badge on Free; tagged link, `rel="nofollow"` (hiding it on paid
  plans arrives with billing).
- Report-abuse link on every public page.
- Export and delete workspace data.
- Custom domain on paid plans (subdomains only, such as `forms.customer.com`).

## Plans

Prices set by the owner on 2026-12-23, limits on 2026-12-24 (Phase 9; DECISIONS).
To change one, change `plans.ts` and this table; a price also changes on its
product in Dodo, and people already paying keep the price they bought at (DECISIONS
2026-12-23).

What the plan cards show, on `/pricing` and Settings › Plan and usage:

| | Free | Starter | Pro |
|---|---|---|---|
| Price | $0 | $12/mo or $120/yr | $29/mo or $290/yr |
| Projects | 1 | 3 | 20 |
| Responses a month (waitlist signups included) | 1,000 | 10,000 | 25,000 |
| Testimonials | 15 | 1,000 | 10,000 |
| File storage (uploads and signatures) | 1 GB | 10 GB | 100 GB |
| Largest file | 10 MB | 25 MB | 25 MB |
| Teammates (people invited, across all workspaces) | none | 3 | 10 |
| Custom domains | none | 1 | 5 |
| Webhooks | 1 | 3 | 5 |
| Remove badge, own branding (logo, loading logo, button, redirect, share image, favicon), banners on the feedback board, saved answers, verify email, verified purchase, testimonial invites, MCP | no | yes | yes |

One line under the cards: another teammate is $3 a month or $25 a year (Starter and Pro, up
to 20); another custom domain is $3 a month or $25 a year (Pro only, up to 20, one per
project).

**Fair use.** On the `/fair-use` page, linked from both, not on the cards:

| | Free | Starter | Pro |
|---|---|---|---|
| Page and widget views a month | 50,000 | 250,000 | 1,000,000 |
| Responses taken past the month's | 5,000, locked | 25,000, locked | 50,000 a month, shown |
| Files in one response, in total | 25 MB | 100 MB | 100 MB |
| AI (MCP) calls a minute | none | 30 | 60 |
| AI (MCP) calls a day | none | 1,000 | 5,000 |

Workspaces aren't a plan limit: an account may own 20 on any plan (`MAX_WORKSPACES`), to
limit abuse.

**Who pays** (owner, 2026-12-16). The account (the person) pays, not the workspace. Their
plan covers every workspace they own, and every limit in the table counts all of their
workspaces together (one allowance of responses, storage and so on, not one per
workspace). Invites are people in total across those workspaces (members and invites still
waiting), called seats on screen. Extra seats follow the plan's interval; more are charged
for the rest of the period now, fewer apply at the renewal, and nobody is removed.

**Emails** (owner, 2026-12-24). No plan has a monthly limit on emails, and none waits because
of one. What differs is who gets which:

| | Free | Starter | Pro |
|---|---|---|---|
| The person: confirmation of a signup, vote or comment | yes | yes | yes |
| The owner: daily summary | yes | yes | yes |
| The owner: an email on every response (per form, off at first) | no | yes | yes |
| The person: thank-you (forms with an Email question, not waitlists) | no | yes | yes |
| The person: a code that confirms their email (per Email question, not waitlists) | no | yes | yes |
| Voters: their idea shipped, and the board's weekly update | no | yes | yes |

What stops spam instead: the bot check and tries per minute on every form; a new
confirmation link at most every 10 minutes per address; no email on every response, and no
thank-you, past 100 responses to a form in an hour; one thank-you a day per address. The
owner's email on every response also stops for the rest of the month past the plan's responses
(Starter 10,000, Pro 25,000; the whole account); confirmations and thank-yous go on. Later
(owner 2026-12-18): Acorn Feedback does not send a voter a second verification if the same
browser already confirmed that email on the same project's waitlist (the email alone is not
proof: anyone could type it).

**Confirming** (owner, 2026-12-24). Opening the emailed link is all: the page confirms by
itself, with no button and no second email. (Without JavaScript, or after too many tries,
there is a button.) The link can be opened again for 7 days.

**Past a limit** (Phase 9 slice 5; owner, 2026-12-24). What people send is kept, up to a
point, and visitors see no difference until then. The dashboard says how many are extra.

| | Past the limit | Then |
|---|---|---|
| Responses on Free and Starter, signups included | saved but locked; the form stays open. At 5,000 locked (Starter 25,000) all the account's forms close | an upgrade unlocks them within minutes, oldest first, and opens closed forms at once. A new month starts from zero but unlocks nothing |
| Responses on Pro | shown as usual, with a warning and "Contact us for custom pricing". At 50,000 past the month's (75,000 in all) all the account's forms close | forms open again next month. We don't build a bigger plan |
| Testimonials from visitors | kept, hidden, up to 1,000 an account; then the form says it is full | oldest first: after an upgrade, or as others are deleted |

An upgrade counts nothing twice: 3,000 responses in a month on Free show as 3,000 of 10,000 on
Starter. A month's own total still can't pass Starter's limit: of 12,000 in a month, it shows
10,000; Pro shows them all. Unlocked responses go to webhooks and into the next daily summary.
Unlocked signups join the end of the line and then get their confirmation email, a few an hour
for all customers together until Phase 12 slice 7, and none more than 60 days after they signed
up.

The owner gets an email at 80% and at 100% of the month's responses, and when the forms close
(each up to an hour late). Spam that passes the bot check counts too, so it could close
someone's forms.

**Views.** One load of a public page (form, waitlist, board, changelog, wall) or of an
embedded widget's content. Not counted: the owner's dashboard, previews, known bots,
quick reloads. Proposed for Phase 5: a widget counts when its content is shown (drawer
opened, wall on screen), not when only its launcher button loads. Counts are approximate.

Months are calendar months in UTC (owner confirmed). Going over a view cap prompts an
upgrade; it never takes a customer's page offline without notice. At three times the cap we
get one email a month about it. No lifetime deal at launch.

## Not in V1

Short links and bio pages, booking, legally binding e-signatures, newsletter,
comments outside Acorn Feedback, team roles, a public REST API and API keys, dark mode.
(The MCP server is in V1: Phase 8b, OAuth sign-in only.)

**Later, decided after launch** (owner, 2026-12-08): payments inside forms (first confirm
a processor can pay out to our customers), video and audio questions (storage, streaming
cost and abuse), sentiment and topic analysis of responses (AI cost, privacy, new
subprocessor), native integrations (Google Sheets, Slack, Zapier, Make, scheduling).

If a request adds one of these, stop and ask.
