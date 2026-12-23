# Prices, limits and unit costs

Research for Phase 9 slices 1 and 2, 2026-12-23: what rivals charge, what we pay, which
limits are worth charging for, and whether we need a free plan. It ends with the prices and
limits the owner approved that day; slice 3 put them in the code and PRODUCT.md. "Today" and
"now" below mean the prices and limits before that change.

`docs/research/limits-and-costs.md` (2026-12-07) set today's limits before the three tools
existed. This file checks them against the finished code. Where the two differ, use this one
(the differences are listed in section 1).

How to read it:

- Money is US dollars a month unless it says otherwise.
- **$4.50 / $1.75** means on Resend / on Cloudflare Email Service. One number means both are
  the same.
- **We keep** is the price less Dodo's fee on a card from outside the US (6% + $0.40).
- **24y** is the monthly price when billed yearly.
- We have no customers yet, so "moderate" and "heavy" use are scenarios, not data.

## 1. The short version

- **Keep the free plan.** A free user costs us 2 to 4 cents a month on average, and every
  free page shows our badge. Expect 1 to 2 in 100 to pay (section 7).
- **Pro can't stay at $19.** A heavily used Pro costs us $15 to $22 a month and we keep $14
  to $17. Proposed: $29, which is what Tally, Youform, Waitlister and Senja each charge for
  one tool.
- **Starter at $9 works; $12 is a judgement.** It keeps 35% more per customer and is still
  under every rival's monthly price. A price is easier to lower after launch than to raise.
- **An extra person at $10 can't be defended.** It costs us under a cent, and Starter plus
  one person already costs as much as Pro. Proposed: $3.
- **Free's 100 emails break the waitlist it advertises.** From the 101st signup nobody gets a
  confirmation. Now 250 (owner).
- **Email moves to Cloudflare** (owner, 2026-12-23): under $1 a month at 100 users instead of
  Resend's $20, with no fee of its own. It needs Workers Paid, which launch needs anyway. If
  its daily limit stays too low, Resend is the fallback (section 5).
- **The first 100 users cost about $47 a month** ($28 on Cloudflare's email), nearly all of it
  fixed (database, email, hosting, domains). Three to five paying customers cover it.
- **Two promises in our own docs don't work yet:** upgrading doesn't bring back what was held
  over the limit (built since: Phase 9 slice 5), and the $5 email pack can't be bought
  (section 9).

What changed since `limits-and-costs.md`:

| | 7 December | Now | Why |
|---|---|---|---|
| 1 million views | $1.30 | $5.14 for a form, $24.54 for a wall with 12 photos | A form also sends events; each photo is a request |
| 1 million responses | $3 | $4.79 (one page) to $36 (ten steps) | One event per question reached |
| One stored response | about 3 KB (guess) | 0.8 to 1.9 KB (measured) | |
| Free at every limit | about $0.11 | $0.65 / $0.58 | |
| Starter at every limit | $2.12 | $7.72 / $4.94 | |
| Pro at every limit | $9.91, "no plan loses money" | **$45.00 / $33.95, loses money** | All of the above, plus logs, files, webhooks |
| "Email is the only cost that matters" | | Still the largest for most accounts; photo walls and long forms matter at Pro's size | |
| File storage | $0.015 a GB | $0.0185 from 2027 | Cloudflare's new price |

Not covered there and added here: storage, extra people, webhooks, MCP, logs, payout fees.

## 2. What rivals charge

Every price was read on the vendor's own page on 2026-12-23. In each table the well-known
names come first, then the smaller and cheaper tools.

### What we ship today

| | We have | Rivals have and we don't |
|---|---|---|
| Forms | 21 question types, logic, calculations, files, signatures, embeds, drop-off analytics, CSV, webhooks | Payments, partial responses, ready-made Sheets, Slack and Zapier links |
| Waitlist (a form template) | Email confirmation, referral link, place in line | Emailing your own list. Their email allowances are for that, so they don't compare directly with ours |
| Feedback | One board per project: approval, votes, comments, roadmap, changelog with RSS, in-page drawer, weekly and shipped emails | Single sign-on, several boards per project |
| Testimonials | Form, approval, walls, carousels, single embeds, YouTube and Loom links, CSV and social posts added by hand | Hosted video, automatic import from social and review sites |
| All three | One login and bill, workspaces, invites, custom domain, MCP | |

### Forms: all 8 have a free plan

| Tool | Free | Paid | Badge off at | Watch for |
|---|---|---|---|---|
| [Typeform](https://www.typeform.com/pricing) | 10 responses a month | $39 (100 responses), $79 (1,000), $129 (10,000), $379 | $79 | Forms go private at the limit |
| [Jotform](https://www.jotform.com/pricing/) | 5 forms, 100 responses, 10,000 views, 100 MB | 34y (1,000 responses), 39y (2,500), 99y (10,000) | 34y | One user on all of these |
| [Google Forms](https://www.google.com/forms/about/) | Free | | | |
| [Paperform](https://paperform.co/pricing/) | 30 responses | 49y, 124y | 49y | Own domain $20 a month more on the first plan |
| [Fillout](https://www.fillout.com/pricing) | 1,000 responses, unlimited people | $19 (2,000 responses), $49 (5,000), $89 (unlimited) | $49 | Own domain only at $89 |
| [Tally](https://tally.so/pricing) | Unlimited ([fair use](https://tally.so/help/fair-use-policy) 50,000 a month), redirect, password, payments, webhooks, email to the owner | $29 (24y), $89 (74y) | $29 | Own domain, share image, favicon and drop-off from $29 |
| [Youform](https://youform.com/pricing/) | Unlimited, webhooks, Sheets, Slack, Zapier, email to the owner | $29 (20y), $89 (60y) | $29 | 1 person free, 3 at $29; more only at $89, $10 each |
| [OpnForm](https://opnform.com/pricing) | Unlimited, webhooks, API, Sheets | 25y, 67y, 220y | 25y | Own domain and password from 25y |

[Formbricks](https://formbricks.com/pricing) is self-hosted or quoted, so it isn't counted.

### Waitlists: 3 of 6 have a free plan

| Tool | Free | Paid | Badge off at | Watch for |
|---|---|---|---|---|
| [Viral Loops](https://viral-loops.com/pricing) | None, 14-day trial | $49 (35y), $139 (99y), $229 (159y), $399 (279y) | $229 | Own domain from $139 |
| [Prefinery](https://www.prefinery.com/pricing/) | None, 14-day trial | $49, $249, $499 | $249 | $0.005 for each extra person on the list |
| [KickoffLabs](https://kickofflabs.com/pricing/) | 50 leads a month | $49 (34y), $99 (69y), $179 (125y), $289 (202y) | $49 on pages, $179 everywhere | Moves you up a plan by itself past 5% over |
| [GetWaitlist](https://getwaitlist.com/pricing) | Only for accounts made before 12 June 2025 | $15 (10y), $50 (33y), $250 (167y) | $50 | |
| [Waitlister](https://waitlister.me/pricing) | 100 people; no confirmation or referrals | $19, $29, $49, $129 | $19 | Own domain from $29, webhooks from $49, teammates at $129 |
| [LaunchList](https://getlaunchlist.com/pricing) | 100 people, referrals, webhooks | $19, $59, $119 | $59 | Extra emails $3 per 1,000; confirmations never count |

### Feedback boards: 5 of 9 have a free plan

| Tool | Free | Paid | Watch for |
|---|---|---|---|
| [Canny](https://canny.io/pricing) | 25 tracked users | 79y and up | The price climbs with tracked users, by itself unless you set a cap |
| [Featurebase](https://www.featurebase.app/pricing) | 1 person | $37, $75, $129 **per person** (29y, 59y, 99y) | Every teammate costs a full plan |
| [Frill](https://frill.co/pricing) | None, 14-day trial | $25 (50 ideas), $49, $149, $349 | Badge off costs extra below $149 |
| [Nolt](https://nolt.io/pricing) | None, 10-day trial | 29y (1 board), 69y (5 boards) | |
| [UserJot](https://userjot.com/pricing) | 2 admins, 2 boards, roadmap, changelog, MCP | $39 (32y), $119 (99y) | Badge off at $119; changelog emails $2 per 1,000 past 5,000 |
| [Upvoty](https://www.upvoty.com/pricing/) | None, 14-day trial | $15, $25, $49 | No changelog at $15; badge off on all |
| [Sleekplan](https://sleekplan.com/pricing/) | 1 admin | 13y (3 people), 38y (10) | Badge off and own domain at 38y |
| [ProductLift](https://www.productlift.dev/pricing) | None, 14-day trial | 19y (2 people), 49y (5), 129y (25) | Each extra person $15; badge off on all |
| [Fider](https://fider.io/pricing) | 250 ideas | $25 | |

Changelog only: [Beamer](https://www.getbeamer.com/pricing), free under 1,000 monthly users,
then $59, $119, $299; [Bellotify](https://www.bellotify.com/), free, then $19.

### Testimonials: 4 of 6 have a free plan

| Tool | Free | Paid | Badge off at | Watch for |
|---|---|---|---|---|
| [Trustmary](https://trustmary.com/pricing/) | 5 responses and 200 widget views a month | $213 (177y), $429 (359y), $701 (587y) | | Still 200 widget views at $213; 5,000 at $429 |
| [Testimonial.to](https://testimonial.to/pricing) | 10 text, 2 video | 25y, 50y and 95y **per space** | 25y | A second space is another $600 a year |
| [Endorsal](https://endorsal.io/pricing) | None, 14-day trial | $39, $79, $349 | $79 | |
| [Senja](https://senja.io/pricing) | 15; later ones are kept and hidden | $29 (1 project, 2 people), $59 (5 and 5) | $29 | Past that $10 a project, $5 a person |
| [Famewall](https://famewall.io/pricing/) | 10 testimonials, 1 wall | 12y, 25y, 80y, 125y | 12y on embeds, 125y everywhere | One person until 25y |
| [Shoutout](https://shoutout.io/#pricing) | None | $15 (marked down from $29), or $199 once | $15 | Badge off is $50 more on the one-time price |

### Buying the four tools separately

| | Tools | A month |
|---|---|---|
| Cheapest paid, no badges | Tally or Youform $29, Waitlister $19, Upvoty $25, Shoutout $15 | **$88** ($76 where billed yearly) |
| Middle | Tally $29, Waitlister Pro $29, UserJot $39 (badge stays), Senja $29 | **$126** |
| Well known | Typeform Plus $79, Viral Loops $139, Canny 79y, Testimonial.to 25y | **$322** |
| Four free plans | Tally, LaunchList, UserJot, Senja | **$0** |
| Papertwig | One account | $9 or $19 now; $12 or $29 proposed |

- **The offer to beat is $0, not $88.** Four free plans cover a small launch, but with four
  logins, four badges, 100 people on the waitlist and no link between the tools.
- Our Free is generous on the waitlist (1,000 signups against 50 to 100) and ordinary
  elsewhere: Tally, Youform and OpnForm give unlimited responses, and 15 testimonials is
  what Senja gives.
- We found no single product that covers all four jobs.

## 3. What we pay for

List prices, checked 2026-12-23. "Runs out at" is the number of users at which moderate use
(section 6) passes the free or included amount, with today's limits.

| Service | Used for | Free or included | After that | Runs out at |
|---|---|---|---|---|
| [Cloudflare Workers](https://developers.cloudflare.com/workers/platform/pricing/) | Every page, action and job | $5 a month: 10M requests, 30M ms of CPU | $0.30/M requests, $0.02/M ms | 830 users (CPU: 410) |
| Workers KV | Published pages | 10M reads, 1M writes | $0.50/M reads, $5/M writes | 840 |
| Queues | Emails, webhooks, rebuilds | 1M operations, 3 a job | $0.40/M | 3,200 |
| [Analytics Engine](https://developers.cloudflare.com/analytics/analytics-engine/pricing/) | Views and form steps | 10M events | $0.25/M | 1,900 |
| [Workers Logs](https://developers.cloudflare.com/observability/pricing/) | Every request, kept 7 days | 50 GB | $0.25/GB, and $0.10/GB kept | 2,100 |
| [R2](https://developers.cloudflare.com/r2/pricing/) | Files, signatures, photos | 10 GB, 10M reads | $0.0185/GB (see below), $0.36/M reads | 150 |
| [Customers' domains](https://developers.cloudflare.com/cloudflare-for-platforms/cloudflare-for-saas/plans/) | Certificates | 100 | $0.10 each | 4,000 |
| [Neon](https://neon.com/pricing) Postgres | The database | 100 compute hours, 1 GB | $0.106 an hour, $0.35/GB, no minimum | **about 4** |
| [Resend](https://resend.com/pricing) | All email | 3,000 a month and 100 a day | $20 for 50,000, $35 for 100,000, then $0.90 per 1,000 | **55**, then 910 |
| [Dodo Payments](https://dodopayments.com/pricing) | Checkout, tax, payouts | None | 4% + $0.40, +1.5% outside the US, +0.5% subscriptions | |
| Domains | papertwig.com, papertwig.link, papertwigstg.page | None | [$28.57 a year](https://cfdomainpricing.com/) in all | |

Free for us: sign-in (Better Auth is a library inside our app; Google charges nothing),
[Turnstile](https://developers.cloudflare.com/turnstile/plans/), Hyperdrive, rate limits,
email forwarding, and [GitHub Actions](https://docs.github.com/en/billing/concepts/product-billing/github-actions)
(because the repo is public).

- **Today we pay only for the domains.** Cloudflare, Neon and Resend are all on free plans.
  Workers Paid ($5) is needed by launch: a cold start takes 21 to 141 ms of CPU and the free
  plan allows 10 ms a request. The tables below count it from the first user.
- **Neon's free hours run out almost at once:** about 4,400 form visits a month, spread
  evenly, keep the database awake past 100 hours.
- **Once there is steady traffic, fixed costs are about $47 a month:** Workers $5, domains
  $2.38, Neon always awake $19.34, Resend $20. On Cloudflare email it would be about $27.
- R2's $0.0185 starts on 1 January 2027, and on 15 March 2027 for accounts already paying as
  they go. It is $0.015 until then.
- Dodo also charges $1 for a refund, $30 for a dispute, 3% more for PayPal or pay-later, and
  [$5 for a payout under $1,000](https://docs.dodopayments.com/features/payouts/payout-structure).
  Set payouts to monthly to pay that once.

## 4. What one event costs

Past every free amount. Until those run out (section 3) it costs us less.

| 1,000 of these | Costs us | Made of |
|---|---|---|
| Form opened | $0.0051 | 3 requests, database check, 2 events |
| One-page form completed | $0.0048 more | 3 requests |
| Ten-step form completed | $0.0360 more | 21 requests: one event as each question is reached and passed |
| Board or changelog page | $0.0016 | 1 request |
| Wall without photos | $0.0033 | 2 requests |
| Wall with 12 photos | $0.0245 | 14 requests |
| **Email** | **$0.90 / $0.35** | |
| Webhook delivery | $0.0024 | 1 job |
| MCP call | $0.0020 | 1 request |
| Responses kept for a month | $0.0003 to $0.0005 | 832 bytes (3 questions) to 1,351 (10) |
| 1 GB of files for a month (one, not 1,000) | $0.0199 | Our GB is 1,024³ bytes |

One Resend email costs as much as 175 form views; on Cloudflare, 69. $0.90 is Resend's rate
for emails past a plan. A plan used in full works out at $0.35 to $0.70 per 1,000, so at volume
an account costs us less than the tables below show.

Where the numbers come from:

- **Measured:** bytes per row and database time (local Postgres 18), CPU per page and per
  submit (Phase 0).
- **From the code:** requests, events and jobs per action.
- **Assumed:** Neon is three times slower than the laptop measured; 5 ms of CPU an event, 3 a
  photo, 10 a job, 25 an MCP call; 2 KB of logs a request; 12 photos on a wall; every form is
  ten steps; responses are kept 12 months.

## 5. Which email service

The owner chose **Cloudflare** on 2026-12-23, because it is the simplest (earlier that day it
was Amazon SES). The cost tables in this file show it next to Resend, which we use until then. SES
would cost the same at 100 users and about half as much at 1,000 and more.

| | Resend | [Cloudflare](https://developers.cloudflare.com/email-service/platform/pricing/) |
|---|---|---|
| State | In use | Public beta [since April 2026](https://developers.cloudflare.com/changelog/product/email-service/) |
| Price | [$20 for 50,000, $35 for 100,000, $350 for 500,000](https://resend.com/pricing.md); past a plan $0.90 to $0.46 per 1,000 | 3,000 included in Workers Paid, then $0.35 per 1,000 |
| Daily limit | 100 on the free plan, none on paid ones | ["Conservative" for new accounts](https://developers.cloudflare.com/email-service/platform/limits/), rises over time, no number published; may [start in a sandbox](https://www.cloudflare.com/service-specific-terms-developer-platform/) |
| Allowed | Anything people agreed to get | [Transactional only](https://developers.cloudflare.com/email-service/reference/faq/): sign-in links, confirmations and summaries fit, the weekly email to voters might not |
| Our bill at 100 users, moderate use (5,500 emails) | $20.00 | $0.87 |
| At 1,000 users (54,700) | $24.50 | $18.10 |
| At 10,000 users (547,000) | $383.60 | $190.47 |
| Our code relies on | Duplicate protection for 24 hours, batches of 100 | [Has neither](https://developers.cloudflare.com/email-service/api/send-emails/workers-api/): a small slice of work |

- **Cloudflare is cheaper where we start:** it saves up to $20 a month, two thirds of our bill
  in a quiet month. From 50,000 to 100,000 emails the two are within $13 of each other; from
  200,000 Cloudflare costs about half.
- **The risk is launch day.** At 100 users our busiest day is about 1,000 emails (assumed: five
  times the average), and Cloudflare may allow fewer. Refused emails are lost, sign-in links
  included: our jobs try six times in about 3 minutes, then give up.
- **Decided:** stay on Resend's free plan until Workers Paid is on, then move to Cloudflare and
  ask for a higher limit (Phase 9 slices 4 and 7). At 1,000 a day or more, launch there; if
  not, pay Resend's $20. Without Workers Paid it
  [sends only to our own verified addresses](https://developers.cloudflare.com/email-service/platform/pricing/).
- **On Resend's paid plan, switch on pay-as-you-go.** Without it,
  [sending stops at 50,000](https://resend.com/docs/knowledge-base/account-quotas-and-limits)
  until the next billing cycle.
- **[Amazon SES](https://aws.amazon.com/ses/pricing/)**: $0.16 per 1,000 for a new account, or
  $0.10 without a plan, and no monthly fee: $0.88 a month at 100 users, $8.75 at 1,000. The
  owner's $100 of AWS credits covers about 600,000 emails. AWS
  [must approve the account first](https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html)
  (200 a day until then), and it needs the same code work plus AWS keys.
- **[SES tenants](https://docs.aws.amazon.com/ses/latest/dg/tenants.html)** keep a bounce and
  complaint record per customer, and pause only the customer with the problem. $0.005 a month
  each, plus $0.005 per 1,000 emails. All of them still share our domain and AWS account.
  Cloudflare has nothing like them: it can pause our whole account
  ([`E_ACCOUNT_SUSPENDED`](https://developers.cloudflare.com/email-service/api/send-emails/workers-api/)),
  so the app has to pause a customer itself.
- **Should limits differ by sender? Only Pro's.** 20,000 emails cost up to $18 of the $27 a $29
  Pro leaves us on Resend, and $7 on Cloudflare. Free's 250 ($0.23 / $0.09) and Starter's 5,000
  ($4.50 / $1.75) fit either way. Start Pro at 10,000 and raise it after a move: raising a
  limit is good news, cutting one isn't.

## 6. What an account costs, and the whole business

### What each level means

Assumed, per month. An account uses all three tools. "Every limit" uses every allowance in
full at the same time, which is a ceiling rather than a forecast. Paid accounts are also given
their own domains and, above light use, a webhook per response and some MCP calls.

| Plan, use | Form views | Responses | Board views | Wall views | Emails | Files |
|---|---|---|---|---|---|---|
| Free, light | 500 | 60 | 100 | 100 | 30 | |
| Free, moderate | 3,000 | 300 | 500 | 500 | 100 | 50 MB |
| Free, heavy | 15,000 | 900 | 2,000 | 5,000 | 100 | 0.3 GB |
| Starter, light | 2,000 | 200 | 500 | 500 | 300 | 0.2 GB |
| Starter, moderate | 10,000 | 1,000 | 2,000 | 3,000 | 1,000 | 1 GB |
| Starter, heavy | 80,000 | 4,000 | 10,000 | 20,000 | 3,000 | 4 GB |
| Pro, light | 8,000 | 800 | 2,000 | 2,000 | 800 | 1 GB |
| Pro, moderate | 60,000 | 5,000 | 10,000 | 20,000 | 4,000 | 5 GB |
| Pro, heavy | 600,000 | 35,000 | 50,000 | 200,000 | 12,000 | 40 GB |

### One account, at today's prices and limits

| Plan, use | Costs us | Left, paid monthly | Left, paid yearly |
|---|---|---|---|
| Free, idle | $0.00 | | |
| Free, light | $0.05 / $0.02 | | |
| Free, moderate | $0.15 / $0.09 | | |
| Free, heavy | $0.37 / $0.29 | | |
| Free, every limit | $0.65 / $0.58 | | |
| Starter, light | $0.42 / $0.25 | $7.64 / $7.81 | $6.12 / $6.30 |
| Starter, moderate | $1.23 / $0.66 | $6.83 / $7.40 | $5.32 / $5.89 |
| Starter, heavy | $4.03 / $2.36 | $4.03 / $5.70 | $2.52 / $4.19 |
| Starter, every limit | $7.72 / $4.94 | $0.34 / $3.12 | -$1.17 / $1.60 |
| Pro, light | $1.10 / $0.64 | $16.36 / $16.82 | $12.96 / $13.42 |
| Pro, moderate | $5.00 / $2.77 | $12.46 / $14.69 | $9.07 / $11.30 |
| **Pro, heavy** | $21.77 / $15.13 | **-$4.31** / $2.33 | **-$7.71 / -$1.06** |
| **Pro, every limit** | $45.00 / $33.95 | **-$27.54 / -$16.49** | **-$30.93 / -$19.88** |

Where the money goes, by tool (email on Resend):

| | Forms and waitlists | Feedback | Testimonials | Email | Domains, MCP |
|---|---|---|---|---|---|
| Starter, moderate | $0.12 | $0.00 | $0.07 | $0.93 | $0.10 |
| Pro, heavy | $5.43 | $0.08 | $4.93 | $10.91 | $0.42 |
| Pro, every limit | $15.71 | $0.33 | $10.00 | $18.16 | $0.80 |

- **Feedback is close to free.** Testimonials cost little unless a wall with photos sits on a
  busy site, because each photo is its own request.
- The estimate moves with its assumptions. Pro at every limit is $36.52 if walls have no
  photos, $37.69 without the log cost, $29.70 with both and one-page forms, and $76.04 if
  every view is a photo wall (all on Resend). It loses money at $19 in every case.

### Everyone together: users against usage, today

2% pay, four in five of them Starter, all monthly. Each column is a mix of the levels above:

| | Free users: idle, light, moderate, heavy | Paying: light, moderate, heavy |
|---|---|---|
| Light | 80%, 20%, 0, 0 | 100%, 0, 0 |
| Moderate | 70%, 20%, 8%, 2% | 40%, 45%, 15% |
| High | 40%, 35%, 15%, 10% | 10%, 40%, 50% |
| Every limit | Everyone uses every allowance in full: a ceiling that can't really happen | |

**What we pay a month**

| Users (paying) | Light | Moderate | High | Every limit |
|---|---|---|---|---|
| 1 (0) | $9 | $11 | $14 | $27 |
| 10 (0) | $12 | $20 | $26 | $47 / $27 |
| 100 (2) | $45 / $25 | $47 / $28 | $47 / $30 | $85 / $74 |
| 1,000 (20) | $47 / $32 | $55 / $49 | $108 / $101 | $875 / $767 |
| 10,000 (200) | $177 / $130 | $642 / $449 | $1,408 / $1,079 | $8,200 / $7,876 |

**What is left after fees and costs**

| Users (paying) | Light | Moderate | High | Every limit |
|---|---|---|---|---|
| 1 (0) | -$9 | -$11 | -$14 | -$27 |
| 10 (0) | -$12 | -$20 | -$26 | -$47 / -$27 |
| 100 (2) | -$27 / -$7 | -$28 / -$9 | -$28 / -$11 | -$66 / -$55 |
| 1,000 (20) | $147 / $162 | $138 / $145 | $86 / $92 | -$681 / -$573 |
| 10,000 (200) | $1,811 / $1,858 | $1,346 / $1,539 | $580 / $909 | -$6,212 / -$5,888 |

The same table at the proposed prices is in section 9. Dodo's fees and a $5 monthly payout fee
are counted. Not counted: our time, support, ads, income tax, refunds, disputes, and the
preview database (about $2 if it moves to a paid plan).

### If costs grow

None of these is needed before about 2,000 users. Cheapest first:

1. **Log one request in ten** instead of all. It takes Pro's ceiling at the proposed limits
   from $26.78 to $22.81, and nearly all of the $52 logs cost at 10,000 users.
2. **Send one summary per form visit** instead of an event per step: a completed ten-step
   visit falls from $41 to $5 per million.
3. **Cache wall photos at the edge.** Today only the visitor's own browser keeps them, for
   five minutes.
4. **Email:** past 200,000 a month, Cloudflare costs about half of Resend (section 5).

## 7. Do we need a free plan, and do people buy?

**Yes, keep it. Plan on 1 to 2 in 100 paying; 5 is the good case.**

Both sides of the question are true. Asking for a card first brings far fewer users but twice
the buyers. A free plan brings the most users, and they make the product known. A trial with
no card brings fewer of both. Which is right depends on the product.

| What we found | Says |
|---|---|
| [ChartMogul](https://chartmogul.com/reports/saas-conversion-report/), 200 products, January 2026. Of 1,000 visitors: a free plan gets 90 signups and **5 buyers**; a trial without a card 45 and 3.6; a trial **with a card first 35 and 10.5** | Against. A card up front gets twice the buyers |
| Same report: 3 to 5% of free signups paying within six months is good, 8 to 12% is great | Most of those products cost more than ours |
| [Tally](https://www.startupsfortherestofus.com/episodes/episode-717-bootstrapping-to-1-3m-arr-and-300000-free-users): about 300,000 users and 4,500 buyers, **1.5 to 2%**. People [see the badge on a form and sign up](https://blog.tally.so/the-road-from-4m-to-5m-arr/) | For. Free users bring the next users |
| [Senja](https://www.indiehackers.com/post/from-zero-to-50k-mrr-the-story-of-senjas-growth-6874d85edd), October 2024: over 1,500 buyers, nearly 10,000 free, $50,000 a month | For |
| 20 of the 29 rivals in section 2 have one, and all 8 form builders | For. We would be compared with free |
| [Changelogfy](https://paulocastellano.substack.com/p/why-we-killed-our-free-plan-and-grew), June 2025: dropped free and asked for a card. Fewer signups, revenue up 50% | Against |
| [ProdCamp](https://www.indiehackers.com/post/5-lessons-learned-after-removing-and-bringing-back-our-free-plan-6aa9aa00b6) dropped free, then brought it back: "led to fewer signups" | For |
| [Hubstaff](https://hubstaff.com/blog/saas-pricing-free-plan-mistake/), 2015: free users took support time and rarely upgraded | Against |
| [A 2007 study](https://ideas.repec.org/a/inm/ormksc/v26y2007i6p742-757.html): people pick a free thing far more often than its price alone explains | For |
| [A 2022 study](https://link.springer.com/article/10.1007/s11747-022-00842-1): free can lower demand when using the thing takes effort | Setup must be quick |

These are other companies' own numbers, and mostly successful ones. They set a range, not a
promise.

**Why it is right for us:**

- It costs almost nothing: about $30 a month for 1,000 free users today, about $43 with the
  proposed limits. One Starter customer pays for about 225 of them.
- A form or waitlist is useful within minutes, without help from us.
- Every free form, board and wall shows our badge to strangers. A free plan matches a card up
  front once each signup brings about half of another (0.52). New accounts from the badge are
  already recorded, so we can check this from the first day.
- **It can be undone.** GetWaitlist closed Free to new accounts and let the old ones keep it.
  Adding one later instead would miss the launch's visitors.

**What decides whether people pay:**

- **Let the first result be free.** In 2025 Canny [moved what helps collect
  feedback](https://canny.io/blog/?p=9779) to every plan, because many signups never collected
  any. Charge for what matters after it works: the badge on a client's page, an own domain, a
  second product, a launch that outgrows Free.
- **Name what is waiting.** Say "240 people are waiting for their confirmation", not "You've
  used 500 of 500 emails". LaunchList works this way: signups past the limit are saved and
  show once you move up.
- **No bill that climbs by itself.** [updown.io](https://updown.io/blog/goodbye-canny) left
  Canny when its price went from $0 to $311 a month. "No surprise bills" is already our rule;
  say it on the pricing page.
- **Two months free for yearly**, as Tally, Senja and Waitlister do. Small products lose about
  [6.1% of customers a month](https://chartmogul.com/blog/good-customer-churn-rate/), so a
  monthly customer pays about 8.7 times in the first year. At the proposed prices a yearly
  Starter leaves us $112 that year, a monthly one $95.
- **No fourth "decoy" plan** to push people to Pro. In [3.6 million real
  purchases](https://pmc.ncbi.nlm.nih.gov/articles/PMC12371001/) decoys moved choices by about
  1%.

**How many must pay** (moderate use, Resend / Cloudflare):

| | At today's prices | At the proposed prices |
|---|---|---|
| To cover costs at 100 users | 5 / 3 | 4 / 3 |
| At 1,000 users | 6 / 4 | 4 / 4 |
| At 10,000 users | 35 / 23 | 33 / 20 |

| Left a month if this share pays | 0.5% | 1% | 2% | 5% |
|---|---|---|---|---|
| 1,000 users, today's prices | $0 / $10 | $46 / $54 | $138 / $145 | $411 / $415 |
| 1,000 users, proposed | $19 / $25 | $86 / $91 | $211 / $224 | $612 / $619 |
| 10,000 users, today's prices | $124 / $239 | $514 / $673 | $1,346 / $1,539 | $3,812 / $4,122 |
| 10,000 users, proposed | $210 / $397 | $865 / $1,046 | $2,093 / $2,325 | $5,831 / $6,163 |

For $1,000 a month left at the proposed prices we need about 95 paying customers. At 2% that
is 4,750 signups, or roughly 53,000 visitors if 9 in 100 sign up (ChartMogul's middle).
**Being found matters more than the exact price.**

**When to look again:** after 1,000 signups or six months. If under 1% pay, first try a 14-day
Starter trial that falls back to Free (UserJot and Sleekplan do this), then consider closing
Free to new accounts. Don't test two prices against each other early: telling 2% from 4%
takes about 1,140 signups for each.

## 8. Should we charge for this?

- **Hard cost:** real money at the sizes we sell.
- **Value gate:** costs next to nothing; it separates the plans or stops abuse.
- **Friction:** costs next to nothing and makes the product worse. Make it free or raise it.

### The 14 limits

| Limit | Free / Starter / Pro | Costs us when used in full | Class | Verdict |
|---|---|---|---|---|
| Emails | 100 / 5,000 / 20,000 | $0.09, $4.50, $18.00 on Resend; $0.03, $1.75, $7.00 on Cloudflare | **Hard cost**; at Free's size **friction** | Free 250, Pro 10,000 on Resend |
| Views | 50,000 / 250,000 / 2M | Forms $0.26, $1.29, $10.29; photo walls $1.23, $6.14, $49.09 | **Hard cost** at Pro's size | Pro 1M. Still never block a page |
| File storage | 1 / 10 / 100 GB | $0.02, $0.20, $1.99 | Value gate; a small **hard cost** at Pro's size | Keep |
| Responses | 1,000 / 10,000 / 100,000 | Ten steps $0.04, $0.36, $3.60; keeping a year of them $0.01, $0.06, $0.57 | Value gate; a small **hard cost** at Pro's size | Keep |
| Projects | 1 / 3 / 20 | $0 | Value gate | Keep. The best reason to upgrade |
| Workspaces | 1 / 3 / 5 | $0 | Value gate | Keep |
| People invited | 0 / 3 / 5 | Under $0.01 each | Value gate | Pro 10 |
| Testimonials | 15 / 1,000 / 10,000 | Under $0.20 with 1 MB photos | Value gate | Keep, but don't close the form at 15 |
| Custom domains | 0 / 1 / 5 | $0.10 each past our first 100 | Value gate | Keep |
| Webhooks | 0 / 1 / 5 | $0.0024 per 1,000 deliveries | **Friction** on Free and Starter | Free 1, Starter 3 (it has 3 workspaces) |
| Largest file | 10 / 25 / 25 MB | Counted in storage | Value gate (abuse) | Keep |
| Files in one submission | 25 / 100 / 100 MB | Counted in storage | Value gate (abuse) | Keep |
| MCP calls a minute | 0 / 30 / 60 | See the next row | Value gate (abuse) | Keep |
| MCP calls a day | 0 / 1,000 / 5,000 | $0.06, $0.30 a month at the cap | Value gate (abuse) | Keep |

### The 10 paid features, the badge and the extras

| Feature | Costs us | What rivals do | Class | Verdict |
|---|---|---|---|---|
| Email on every response | Uses the email allowance; off by default | Free at Tally, Youform, OpnForm | **Friction** | Free, from the 250 |
| Password | $0 | Free at Tally; OpnForm 25y | **Friction** | Free |
| QR code design | $0 | No price page lists it as an extra | **Friction** | Free |
| Redirect after submitting | $0 | Free at Tally, Paperform; paid at Fillout, Youform, LaunchList, Waitlister | Value gate | Keep: it skips our badge page, and phishers want it |
| Share image | $0 | Paid at Tally, OpnForm | Value gate | Keep |
| Favicon | $0 | Paid at Tally, OpnForm | Value gate | Keep |
| Thank-you email | $0.90 / $0.35 per 1,000 | Paid at Tally, Fillout | **Hard cost** | Keep |
| Email when an idea ships | Same | UserJot from $39 | **Hard cost** | Keep |
| Weekly email to voters | Same | | **Hard cost** | Keep |
| MCP | $0.002 per 1,000 calls | On every plan at Tally, UserJot, Paperform | Value gate (abuse) | Keep for launch, then reconsider |
| Badge removal | $0, but the badge brings users | Comes off at $15 (Upvoty, Shoutout) to $249 (Prefinery) | Value gate | Keep on Starter. Our strongest offer |
| Extra person, $10 | Under $0.01 | See below | **Friction** at this price | $3 |
| Extra domain, $3 | $0.10 | Paperform $20 | Value gate | Keep |
| 5,000 more emails, $5 | $4.50 / $1.75 | $10 at UserJot, $15 at LaunchList | **Hard cost** | $10 |

### The price of an extra person

| | Each extra person |
|---|---|
| Tally ($29), Fillout (all plans), UserJot ($39), Frill, Nolt | Included, no limit |
| Senja ($59 plan) | $5 |
| Youform ($89 plan) | $10 |
| ProductLift | $15 |
| **Papertwig now ($9 plan)** | **$10, more than the plan** |

A seat adds one row and a few sign-in emails. At $10, Starter and one extra person cost $19,
the same as Pro, which includes five: nobody should ever buy it. At $3 it is a fair small
step, and Pro becomes the better deal from the sixth extra person. The pricing page doesn't
show this price today; it should.

### Traps on the free plan

1. **1,000 signups but 100 emails.** From the 101st, people get no confirmation, no place in
   line, and whoever invited them gets no credit. 250 covers a small launch, not a
   busy one, and the email on every response shares it: a waitlist with that switched on uses
   two a signup. Paid plans have the same gap at a larger size (Starter: 10,000 and 5,000), so the email pack
   should be on sale by launch.
2. **Upgrading brings nothing back.** Hidden responses stay hidden and held confirmations are
   never sent, though PRODUCT.md says an upgrade ends the wait. LaunchList, KickoffLabs and
   Senja all show what was held. This is our best moment to sell, and it doesn't work.
3. **The testimonial form closes at 15.** Senja keeps collecting and hides the new ones.
4. **The first response goes unnoticed** until the next morning's summary, because instant
   emails are paid.

### Where we could lose money

1. **Pro at $19:** heavy use; or just 20,000 emails on Resend (up to $18.00), or just 2 million
   views of photo walls ($49.09).
2. **A free photo wall on a busy site.** Views never block a page, which is right, but 1
   million of them cost us $24.54 and 5 million $123. We need an alert, not a wall.
3. **The email pack at $5**, once it is sold: it leaves $0.20 on Resend.
4. **Disputes:** one costs $30, about three months of Starter.
5. **Yearly Pro at every limit** still loses $4.10 a month on Resend at the proposed $290. It
   would take $342. We accept this: nobody is likely to use every limit at once all year.

## 9. What to change, and why

| Change | Why | If you say no |
|---|---|---|
| Pro $19 to **$29** ($290 a year) | $24 is enough for heavy use. $29 is the lowest that also covers every limit at once, paid monthly | $24: heavy use leaves $4.00 / $8.44, every limit -$4.62 / $0.94. At $19, heavy use pays only on Cloudflare |
| Starter $9 to **$12** ($120 a year) | A judgement: 35% more kept, and $3 under the cheapest monthly price we found ($15). We'd earn less only if more than 29% of buyers walked away | Stay at $9. Nothing breaks |
| Extra person $10 to **$3** ($25 a year) | Section 8 | Hard to defend next to Pro |
| Free emails 100 to **250** | Every waitlist signup and every new voter takes one, so 100 runs out at the 101st. Costs about $10 more a month per 1,000 users on Resend, $4 on Cloudflare | Decided: 250, not the 500 first proposed |
| Pro emails 20,000 to **10,000** while on Resend | Emails are two thirds of what $29 leaves us | Keep 20,000: heavy use still leaves $5.09, every limit loses $8.95 |
| Pro views 2M to **1M** | Halves the largest cost after email. Pages never go offline either way | Every limit loses more |
| Pro invites 5 to **10** | Free for us; makes $29 easier to choose | Keep 5 |
| Webhooks: Free **1**, Starter **3** | Free at Tally, Youform, OpnForm, Fillout, LaunchList. Do Phase 12's open webhook check first | Keep 0 and 1 |
| Password, QR design, email on every response to **Free** | Friction (section 8) | Keep paid |
| Email pack $5 to **$10** | $5 leaves $0.20 on Resend | Take it off the plans. A big launch then can't buy more |

**What it does to the business** (left after fees and costs, 2% paying). Free users are assumed
to send more with the larger allowance (200 emails at moderate, 250 at heavy), and a heavy Pro
8,000 instead of 12,000:

| Users (paying) | Light | Moderate | High | Every limit |
|---|---|---|---|---|
| 1 (0) | -$9 | -$11 | -$14 | -$27 |
| 10 (0) | -$12 | -$20 | -$46 / -$26 | -$47 / -$27 |
| 100 (2) | -$19 / $1 | -$20 / -$1 | -$20 / -$4 | -$55 / -$48 |
| 1,000 (20) | $230 / $243 | $211 / $224 | $145 / $165 | -$662 / -$495 |
| 10,000 (200) | $2,612 / $2,675 | $2,093 / $2,325 | $1,288 / $1,639 | -$5,547 / -$5,105 |

The new limits without the new prices would leave less than today: $1,265 instead of $1,346
at 10,000 users, moderate use, on Resend. The two go together.

**Needs code, not only new numbers.** Proposed as its own slice before launch:

1. An upgrade, or a new month, shows hidden responses, gives waitlist signups their place and
   sends the held confirmations.
2. Testimonials past the limit are kept and hidden; the form stays open.
3. Sell the email pack, or take it out of `plans.ts` and PRODUCT.md.
4. Tell us when an account passes several times its views.
5. The pricing page shows workspaces, people and the price of an extra person.

## 10. Recommendation

| | Free | Starter | Pro |
|---|---|---|---|
| **Price** | $0 | **$12, or $120 a year** (was $9, $84) | **$29, or $290 a year** (was $19, $180) |
| Projects | 1 | 3 | 20 |
| Workspaces | 1 | 3 | 5 |
| People you invite | 0 | 3 | **10** (was 5) |
| Each extra person, up to 20 | | **$3, or $25 a year** (was $10, $100) | **$3, or $25 a year** |
| Responses a month | 1,000 | 10,000 | 100,000 |
| Emails a month | **250** (was 100) | 5,000 | **10,000** (was 20,000); can rise once email is cheaper |
| 5,000 more emails a month | | **$10** (was $5, never on sale; needs code) | **$10** |
| Views a month, never blocked | 50,000 | 250,000 | **1,000,000** (was 2,000,000) |
| Testimonials | 15 | 1,000 | 10,000 |
| Custom domains | 0 | 1 | 5, then $3 or $25 a year each |
| Webhooks | **1** (was 0) | **3** (was 1) | 5 |
| File storage | 1 GB | 10 GB | 100 GB |
| Largest file, one submission | 10 MB, 25 MB | 25 MB, 100 MB | 25 MB, 100 MB |
| Email on every response, password, QR design | **Yes** (was paid) | Yes | Yes |
| Redirect, share image, favicon | | Yes | Yes |
| Thank-you, shipped and weekly emails | | Yes | Yes |
| MCP, calls a minute and a day | | 30, 1,000 | 60, 5,000 |
| Badge | Shown | Removable | Removable |

**Dodo's fee on each price**

| Price | Fee, US card | Fee, other cards | We keep a month (other cards) | Now |
|---|---|---|---|---|
| Starter $12 | $0.94 (7.8%) | $1.12 (9.3%) | **$10.88** | $8.06 |
| Starter $120 a year | $5.80 (4.8%) | $7.60 (6.3%) | **$9.37** | $6.55 |
| Pro $29 | $1.71 (5.9%) | $2.14 (7.4%) | **$26.86** | $17.46 |
| Pro $290 a year | $13.45 (4.6%) | $17.80 (6.1%) | **$22.68** | $14.07 |

PayPal and pay-later take 3% more ($10.52 and $25.99 kept). To check with Dodo: whether the
fee is taken on the total with sales tax. If so, at 20% tax we keep $10.74 and $26.51.

**Left after the fee and our costs, a month**

| Plan, use | Costs us | Left, paid monthly | Share of the price | Left, paid yearly |
|---|---|---|---|---|
| Free, moderate | $0.25 / $0.12 | | | |
| Free, every limit | $0.79 / $0.63 | | | |
| Starter, light | $0.42 / $0.25 | $10.46 / $10.63 | 87% / 89% | $8.94 / $9.12 |
| Starter, moderate | $1.23 / $0.66 | $9.65 / $10.22 | 80% / 85% | $8.14 / $8.71 |
| Starter, heavy | $4.03 / $2.36 | $6.85 / $8.52 | 57% / 71% | $5.34 / $7.01 |
| Starter, every limit | $7.77 / $5.00 | $3.11 / $5.88 | 26% / 49% | $1.59 / $4.37 |
| Pro, light | $1.10 / $0.64 | $25.76 / $26.22 | 89% / 90% | $21.58 / $22.04 |
| Pro, moderate | $5.00 / $2.77 | $21.86 / $24.09 | 75% / 83% | $17.68 / $19.91 |
| Pro, heavy | $18.16 / $13.72 | $8.70 / $13.14 | 30% / 45% | $4.52 / $8.97 |
| Pro, every limit | $26.78 / $21.22 | $0.08 / $5.64 | 0% / 19% | -$4.10 / $1.46 |

With Pro back at 20,000 emails on Cloudflare, every limit leaves $2.10 paid monthly and
-$2.07 paid yearly.

- [x] The owner approved these prices and limits on 2026-12-23 (Phase 9's exit gate), with
      Free's emails at 250 instead of the 500 first proposed. Slice 3 put them in `plans.ts`
      and PRODUCT.md "Plans". The owner changes six prices in Dodo: Starter, Pro and the extra
      person, each monthly and yearly.
