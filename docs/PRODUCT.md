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
illustrations. In the dashboard the sidebar uses plain names (Forms, Feedback,
Testimonials) and the top bar shows the plant name of the open tool. The tools live under the main domain (`/forms`, `/feedback`,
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

**Look:** themes and a short list of fonts, logo, colours; custom domains and badge
removal on paid plans.

**Templates:** the waitlist template plus a small set of ready-made forms.

**Publishing:** draft and published versions; editing a live form never breaks old
responses.

**Responses:** table, detail view, search, CSV export, delete, email alert on new
response and signed webhooks (both on every plan). Uploaded files and signatures are kept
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
  sees the response and it is in the next daily summary email (and in an email of its own
  if the owner switched that on for the form).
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
  (read-only; its links open the board). Every plan.
- One board per project, at `<project>.papertwig.link/feedback` (and a customer domain).
- Visitors submit ideas into an **approval queue** and upvote approved ones.
- One vote per verified voter per idea; a vote counts once the voter confirms their email
  (one confirmation per browser, then one click).
- Categories; sort by top, new and trending; search; similar ideas shown while a new one is
  typed (word and typo matching).
- The owner merges duplicates (votes kept, each voter once; no unmerge), posts one official
  reply per idea, and adds ideas or votes for customers (counted; no email to that address
  until its owner confirms it).
- Public pages show a name only if given, vote counts but not voters, never an email.
- Statuses: open, planned, in progress, shipped, declined; roadmap view by status.
- A changelog post links the ideas it shipped (up to 20); publishing marks them shipped and,
  on paid plans, emails their verified voters and authors once per post, 10 minutes later
  (counts against the email allowance; one-click unsubscribe per project).
- Comments from verified people; the owner hides or deletes them.
- Email digests, off until the owner switches them on per board (paid plans): weekly on
  Mondays, to verified voters, commenters and authors, with the week's new posts and the
  ideas they follow that moved; counted against the email allowance, one-click
  unsubscribe (the same as the shipped emails').
- Webhook on new post, new idea, new comment and status change.

## 3. Dandelion Testimonials

- Hosted collection form: rating, text, name, role, avatar (PNG, JPEG or WebP,
  up to 1 MB), optional YouTube or Loom link, explicit consent to publish.
- Manual add and CSV import.
- Approve or reject. Only approved items with consent are public.
- Tags, search, and filters by rating and tag.
- A Pitcher Forms response can become a testimonial, with the person's consent.
- Masonry wall, carousel and a single-testimonial embed, hosted and embedded; several of
  each, each showing a chosen set. Review markup on the hosted wall.
- Posts from X, LinkedIn, Reddit, Bluesky, Threads and Product Hunt, added by hand with a
  link to the source, the date posted and an optional handle, and no rating. Each shows
  its platform's mark in the platform's colour (from Simple Icons; LinkedIn's terms allow
  none, so it is named in text only), never a copy of the platform's interface. The owner
  confirms permission to show each post. Nothing is fetched from the platform.
- No video hosting. No scraping of other platforms.

## Everywhere

- "Made with papertwig" badge on Free; tagged link, `rel="nofollow"` (hiding it on paid
  plans arrives with billing).
- Report-abuse link on every public page.
- Export and delete workspace data.
- Custom domain on paid plans (subdomains only, such as `forms.customer.com`).

## Plans

Prices and limits set by the owner on 2026-12-23 (Phase 9) from
`docs/research/microeconomics.md`: 29 rivals' prices, what each event costs us, and 1 to
10,000 users. To change one, change `plans.ts` and this table; a price also changes on its
product in Dodo, and people already paying keep the price they bought at (DECISIONS
2026-12-23). Email is the cost that grows with use, so it has its own allowance. Most other
caps cost us little and exist to limit abuse and to nudge upgrades.

| | Free | Starter | Pro |
|---|---|---|---|
| Price | $0 | $12/mo or $120/yr | $29/mo or $290/yr |
| Workspaces | 1 | 3 | 5 |
| Invites (people, across all workspaces) | none | 3 | 10 |
| Extra seats (more invites) | none | $3/mo or $25/yr each, up to 20 | $3/mo or $25/yr each, up to 20 |
| Projects | 1 | 3 | 20 |
| Responses per month (waitlist signups included) | 1,000 | 10,000 | 100,000 |
| Locked responses kept, past the month's | 5,000 | 25,000 | 150,000 |
| Page and widget views per month | 50,000 | 250,000 | 1,000,000 |
| Emails per month | 250 | 5,000 | 10,000 |
| Extra emails (not on sale yet: Phase 9 slice 6) | none | $10 per 5,000/mo | $10 per 5,000/mo |
| Testimonials | 15 | 1,000 | 10,000 |
| Custom domains | 0 | 1 | 5, then $3/mo or $25/yr each, up to 20 (one per project) |
| Webhooks | 1 | 3 | 5 |
| File storage (uploads and signatures) | 1 GB | 10 GB | 100 GB |
| Largest file | 10 MB | 25 MB | 25 MB |
| Files per submission, in total | 25 MB | 100 MB | 100 MB |
| Password on a form, QR code design, an email on every response | yes | yes | yes |
| Redirect after submitting, share image, favicon | no | yes | yes |
| Thank-you, shipped-idea and weekly voter emails | no | yes | yes |
| Badge | yes | removable | removable |
| Connect your own AI (MCP server) | no | yes | yes |

**Who pays** (owner, 2026-12-16). The account (the person) pays, not the workspace. Their
plan covers every workspace they own, and every limit in the table counts all of their
workspaces together (one allowance of responses, emails, storage and so on, not one per
workspace). Invites are people in total across those workspaces (members and invites still
waiting), called seats on screen. Extra seats follow the plan's interval; more are charged
for the rest of the period now, fewer apply at the renewal, and nobody is removed.

**Emails.** Every plan gets a daily digest of new responses; those summaries and sign-in
links do not count against the allowance (the boards' weekly emails to voters do, below).
Waitlist and voter confirmations count. Every plan can also switch on an email for every
response, per form and off at first, which counts too: a waitlist with it on uses two
emails a signup. Paid plans can also send a thank-you email to the person who responded
(forms with an Email question, not waitlists), and email the voters of ideas a
changelog post shipped (Phase 7 slice 7) and the boards' weekly emails to the people who
follow their ideas (slice 8), which all count. Later (not in Phase 7 slice 1b, owner
2026-12-18): Acorn Feedback does not send a voter a second verification if the same browser
already confirmed that email on the same project's waitlist (the email alone is not proof:
anyone could type it). Over the allowance, new
signups, votes and comments are saved and their confirmations wait (below), and there is no
surprise bill (owner confirmed). Not built yet: the email pack
(Phase 9 slice 6; until then paid accounts stop at their allowance too).

**Past a limit** (Phase 9 slice 5; owner, 2026-12-24). What people send is kept, up to a
point, and comes back by itself. The dashboard says how much waits.

| | Past the limit | Comes back |
|---|---|---|
| Responses, waitlist signups included | kept, locked; the form stays open. At 5,000 locked (Starter 25,000, Pro 150,000) all the account's forms close | on an upgrade, within minutes, oldest first; closed forms open again at once. Each new month starts from zero but unlocks nothing, except on Pro, which has no plan above it. They go to webhooks and into the next daily summary; signups join the end of the line |
| Confirmation emails (waitlists, votes, comments) | the person is saved, the email waits | after an upgrade or in the new month, with a fresh 7-day link; about 50 a day for all customers together until our email plan grows, and never more than 60 days after they signed up |
| Testimonials from visitors | kept, hidden, up to 1,000 an account; then the form says it is full | oldest first: after an upgrade, or as others are deleted |

An upgrade counts nothing twice: 3,000 responses in a month on Free show as 3,000 of 10,000 on
Starter, and earlier months' don't count again. A month's own total still can't pass the new
plan's limit: of 12,000 in a month, Starter shows 10,000. What a new month gives back (emails
on every plan, responses on Pro) uses at most half of it, so new ones have the other half.

The owner gets an email at 80% and at 100% of the month's responses, and when the forms close
(each up to an hour late, and not counted as one of their emails). Spam that passes the bot
check counts too, so it could close someone's forms. Other emails over the allowance (thank-yous, an email for every response, shipped
ideas, the weekly one) are not sent later.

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
