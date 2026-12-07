# Product spec (V1)

## Who and why

Solo founders, indie makers and creators who are launching something and do not
want four subscriptions. The promise: **collect signups, show progress and prove
people like it, from one login and one script tag.**

Lead the marketing with the **referral waitlist template**. "Unlimited forms" is not a
differentiator.

## Names

The product is **Papertwig**. It has three tools, each a bird perched on the twig.
Show the bird name with its plain function word: "Parrot Wall", never "Parrot" alone.

| Tool | Name | Like | Why this bird | Phases |
|---|---|---|---|---|
| Forms, including the waitlist template | **Magpie Forms** | Youform | Magpies collect things | 3 to 4 |
| Ideas board, roadmap and changelog tab | **Owl Board** | Canny | Listens to feedback | 8 |
| Testimonials | **Parrot Wall** | Senja | Repeats what people say | 9 |

A waitlist is a template inside Magpie Forms, not a separate tool. The changelog is a tab
inside Owl Board. The dashboard is just "the dashboard". Do not add more bird names.

In code, database tables, routes and API names use the plain words (`form`, `waitlist`,
`idea`, `changelog_post`, `testimonial`). Bird names live only in UI copy, marketing and
illustrations. The tools live under the main domain (`/forms`, `/feedback`,
`/testimonials`); do not buy separate domains for them.

## Principles

- First published waitlist within five minutes of signup.
- Fewer options with good defaults beat many settings.
- Never lose a submission.

## Release order

1. Magpie Forms, with the waitlist template (launch with this)
2. Owl Board: ideas, roadmap and changelog tab
3. Parrot Wall: testimonials

## 1. Magpie Forms (with a waitlist template)

**Question types:** short text, long text, email, single choice, multiple choice,
rating, dropdown.

**Layouts:** single page, or one question per step.

**One show/hide rule per question:** "show this if question X equals Y". Only
earlier questions can be referenced. No branching trees.

**Publishing:** draft and published versions; editing a live form never breaks old
responses; hosted URL; inline and popup embed.

**Responses:** table, detail view, search, CSV export, delete, email alert on new
response, one signed webhook (Starter and above).

**Spam:** Turnstile, honeypot, rate limit, spam folder.

**Waitlist template:** a form of kind `waitlist`, not a separate tool. Email plus optional questions; email verification; personal
`?ref=` link; queue position; configurable "spots jumped per verified referral"
(default 5); share buttons; status page; CSV export.

Referrals count only after the invited person verifies. Block self-referral and
disposable email domains.

**Acceptance examples**

- Given a published form, when a visitor submits valid answers, then the owner
  sees the response and gets one email within two minutes.
- Given a double click or retry, then only one response is stored.
- Given a Free workspace over its cap, then the response is stored, hidden and
  counted, and the owner is asked to upgrade. The visitor sees success.
- Given an unverified invitee, then the referrer's position does not change.

## 2. Owl Board (ideas, roadmap, changelog tab)

- Markdown posts with tags, draft and publish, hosted page, RSS feed.
- Embed: launcher button with unread dot, drawer with latest posts.
- Visitors submit ideas into an **approval queue** and upvote approved ones.
- One vote per verified voter per idea.
- Statuses: open, planned, in progress, shipped, declined; roadmap view by status.
- Webhook on new post, new idea and status change.
- No open comments. No email digests in V1.

## 3. Parrot Wall (testimonials)

- Hosted collection form: rating, text, name, role, avatar (PNG, JPEG or WebP,
  up to 1 MB), optional YouTube or Loom link, explicit consent to publish.
- Manual add and CSV import.
- Approve or reject. Only approved items with consent are public.
- Masonry wall and carousel, hosted and embedded.
- No video hosting. No scraping of other platforms.

## Everywhere

- "Powered by Papertwig" badge on Free; tagged link, `rel="nofollow"`.
- Report-abuse link on every public page.
- Export and delete workspace data.
- Custom domain on paid plans (subdomains only, such as `forms.customer.com`).

## Plans

Prices from the audit; to change them, change only `plans.ts`. Limits set by the owner on
2026-12-07 from `docs/research/limits-and-costs.md` (costs, competitors, a 1,000-user
model). Responses, views and testimonials cost us close to nothing, so their caps are
generous and exist to limit abuse and to nudge upgrades. Email is the cost that grows
with use, so it has its own allowance.

| | Free | Starter | Pro |
|---|---|---|---|
| Price | $0 | $9/mo or $84/yr | $19/mo or $180/yr |
| Projects | 1 | 3 | 20 |
| Responses per month (waitlist signups included) | 1,000 | 10,000 | 100,000 |
| Page and widget views per month | 50,000 | 250,000 | 2,000,000 |
| Emails per month | 100 (verification only) | 5,000 | 20,000 |
| Extra emails | none | $5 per 5,000/mo | $5 per 5,000/mo |
| Testimonials | 15 | 1,000 | 10,000 |
| Custom domains | 0 | 1 | 5, then $2 each |
| Webhooks | 0 | 1 | 5 |
| Badge | yes | removable | removable |

**Emails.** Every plan gets a daily digest of new responses instead of an email per
response; digests and sign-in links do not count against the allowance. Free's 100 are
for waitlist and voter verification only. Paid plans can also switch on instant
response emails, which count. Owl Board does not send a voter a second verification if
they are already verified on the same project's waitlist. Over the allowance, new
signups are saved but stay unverified until the next month, an upgrade or an email pack;
nothing is refused and there is no surprise bill (owner confirmed). Email packs and extra domains are
billing add-ons (Phase 6); until then paid workspaces stop at their allowance.

**Views.** One load of a public page (form, waitlist, board, changelog, wall) or of an
embedded widget's content. Not counted: the owner's dashboard, previews, known bots,
quick reloads. Proposed for Phase 5: a widget counts when its content is shown (drawer
opened, wall on screen), not when only its launcher button loads. Counts are approximate.

Months are calendar months in UTC (owner confirmed). Pro's five webhooks is
still a placeholder. Going over a view cap prompts an upgrade; it never takes a
customer's page offline without notice. No lifetime deal at launch.

## Not in V1

Short links and bio pages, booking, e-signatures, newsletter, analytics suite,
file uploads in forms, multi-rule branching, payments inside forms, comments,
video uploads, team roles, public API, AI features, dark mode.

If a request adds one of these, stop and ask.
