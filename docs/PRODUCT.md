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

These are the prices recommended in the audit. To keep your original $7 and $15,
change only `plans.ts`. Counting per calendar month (UTC) is an assumption;
confirm it before Phase 2.

| | Free | Starter | Pro |
|---|---|---|---|
| Price | $0 | $9/mo or $84/yr | $19/mo or $180/yr |
| Projects | 1 | 3 | 20 |
| Responses per month | 100 | 5,000 | 50,000 |
| Page and widget views per month | fair use | 50,000 | 500,000 |
| Testimonials | 15 | fair use | fair use |
| Custom domains | 0 | 1 | 5, then $2 each |
| Webhooks | 0 | 1 | 5 |
| Badge | yes | removable | removable |

"Fair use" and the Free view cap need real numbers, and Pro's five webhooks is a
placeholder. Propose them for `plans.ts` in Phase 2. Going over a view cap prompts an upgrade; it never takes
a customer's page offline without notice. No lifetime deal at launch.

## Not in V1

Short links and bio pages, booking, e-signatures, newsletter, analytics suite,
file uploads in forms, multi-rule branching, payments inside forms, comments,
video uploads, team roles, public API, AI features, dark mode.

If a request adds one of these, stop and ask.
