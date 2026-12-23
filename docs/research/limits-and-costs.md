# Plan limits and running costs

**Newer figures:** `docs/research/microeconomics.md` (2026-12-23). Where the two differ, use that one.

Research for Phase 2 slice 4 (entitlements), 2026-12-07. Prices are unchanged
(PRODUCT.md): Free $0, Starter $9/mo or $84/yr, Pro $19/mo or $180/yr. This file proposes
the **event limits** (responses, views, emails) and checks that the business does not lose
money: first per workspace, then across 1,000 users where only 10 pay.

Every cost here is an estimate from public price lists. CPU time and bytes per event are
guesses until Phase 3 measures them. Sources are at the end.

## 1. What competitors give for free

| Category | Tool | Free tier | Paid from |
|---|---|---|---|
| Forms | Google Forms, Tally | Unlimited responses (Tally: "fair use", no number) | Tally Pro $29 |
| | Fillout | 1,000 responses/mo | |
| | Jotform, 123FormBuilder | 100 submissions/mo, 5 forms | |
| | Typeform | 10 responses/mo | |
| Waitlist | Waitlister | 100 subscribers, 1 waitlist | ~$15-16/mo |
| | LaunchList | First 100 signups; over that, kept but hidden | |
| | Prefinery | No free plan | $39/mo |
| Testimonials | Senja | 15 testimonials, 1 form, branding | $29 / $59 |
| Feedback | Canny | 25 tracked users | Pro ~$79 |
| | Featurebase | Free tier (limits disputed) | $29/seat |

We cannot win on "unlimited free responses", and do not need to. Our edge:

1. **The bundle against its price.** Waitlist + testimonials + feedback board + a Pro
   form builder costs about $100+/mo across separate tools. Papertwig Pro is $19.
2. **One audience across the tools.** A verified waitlist signup can vote on Acorn Feedback
   without verifying again, and later be asked for a testimonial. Separate tools cannot
   do this.
3. **Built for launches.** Lead with the referral waitlist, where competitors' free
   tiers stop at 100 signups.

## 2. What one event costs us

| Event | What it uses | Cost |
|---|---|---|
| View (page or widget) | Worker request $0.30/M, ~10 ms CPU ($0.02 per M ms), KV read $0.50/M, Analytics Engine write $0.25/M | **$1.30 per million** |
| Response | Worker request, ~20 ms CPU, queue operations $0.40/M, Postgres rows | **$3 per million**, plus ~$1/mo per million kept (~3 KB each at $0.35/GB-month) |
| Email | Cloudflare Email Service $0.35 per 1,000 (Resend similar per email, but $20/mo flat) | **$0.00035 each** = 100x a response |

**Email is the only cost that matters.** Views and responses are close to free.

Fixed costs per month: Workers Paid $5, Neon ~$20, both domains ~$2. **About $27**
(about $47 if we stay on Resend Pro).

Payment fees (Dodo): 4% + $0.40, plus 0.5% on subscriptions and 1.5% on international
cards. Assumed **6% + $0.40** on every payment:

| Plan | Paid | Fee | We keep (per month) |
|---|---|---|---|
| Starter monthly | $9 | $0.94 | **$8.06** |
| Pro monthly | $19 | $1.54 | **$17.46** |
| Starter yearly | $84 | $5.44 | **$6.55** |
| Pro yearly | $180 | $11.20 | **$14.07** |

## 3. Cutting email cost

Decided (owner, 2026-12-07): **the form owner gets a daily digest, not an email per
response.** At most 31 a month per workspace, only on days with new responses.

| Email | Rule |
|---|---|
| Daily digest to the owner | All plans. Not counted against the allowance (at most 31/mo). |
| Instant "new response" email | Paid plans only, if switched on. Counts against the allowance. |
| Waitlist verification | One per signup (referrals depend on it). Counts. |
| Acorn Feedback voter verification | Skipped if the person is already verified on the same project's waitlist. Otherwise counts. |
| Sign-in links | Not counted (they go to our customers, not their visitors). |

**Over the allowance:** nothing breaks and there is no surprise bill. New signups are saved
but stay unverified until next month or an upgrade, and the dashboard shows them.

## 4. Proposed limits (prices unchanged)

| | Free | Starter $9 | Pro $19 |
|---|---|---|---|
| Responses per month (waitlist signups included) | 1,000 | 10,000 | 100,000 |
| Page and widget views per month | 50,000 | 250,000 | 2,000,000 |
| **Emails per month** | **100 (verification only)** | **5,000** | **20,000** |
| Extra emails | none | $5 per 5,000/mo | $5 per 5,000/mo |
| Projects | 1 | 3 | 20 |
| Testimonials | 15 | 1,000 | 10,000 |
| Custom domains | 0 | 1 | 5, then $2 each |
| Webhooks | 0 | 1 | 5 |
| "Powered by Papertwig" badge | shown | removable | removable |

Months are calendar months in UTC. Going over a view cap prompts an upgrade; it never
takes a page offline.

## 5. One workspace at its limits (worst case)

| | Free | Starter | Pro |
|---|---|---|---|
| Responses | $0.003 | $0.03 | $0.30 |
| Views | $0.065 | $0.33 | $2.60 |
| Emails (allowance) | $0.175 | $1.75 | $7.00 |
| Digests + sign-ins | $0.012 | $0.012 | $0.012 |
| **Most it can cost** | **$0.26** | **$2.12** | **$9.91** |
| We keep, monthly billing | $0 | $8.06 | $17.46 |
| **Margin at the limit** | **-$0.26** | **+$5.94 (74%)** | **+$7.55 (43%)** |
| Margin at the limit, yearly billing | | +$4.43 | +$4.16 |

No paid plan loses money, even with every limit used up and yearly billing.

## 6. The whole business: 1,000 users, 10 pay

Per-user numbers hide the real risk: **990 free users cost money and pay nothing.** Most
free users do little, so the model splits them by activity.

### Assumptions

| Type | Share | Per month | Cost each |
|---|---|---|---|
| Idle free user | 70% (693) | 2 sign-in emails, nothing else | $0.0007 |
| Light free user | 25% (248) | 100 responses, 2,000 views, 50 emails, 20 digests, 4 sign-ins | $0.029 |
| Heavy free user | 5% (49) | Free limits used up (1,000 responses, 50k views, 500 emails, 31 digests) | $0.255 |
| Starter customer | 8 | 30% of Starter limits (3,000 responses, 75k views, 1,500 emails) | $0.64 |
| Pro customer | 2 | 30% of Pro limits (30k responses, 600k views, 6,000 emails) | $2.98 |

Payers: 80% Starter, 20% Pro, monthly billing, all international cards (worst fee case).

### Result

| Line | Per month |
|---|---|
| Revenue: 8 x $9 + 2 x $19 | $110.00 |
| Payment fees | -$10.60 |
| **Kept** | **$99.40** |
| Fixed (Workers, Neon, domains) | -$27.00 |
| Free users: 693 idle + 248 light + 49 heavy | -$20.10 |
| Paying users | -$11.10 |
| **Profit** | **+$41.20** |

Three scenarios with the same 1,000 users and 10 payers:

| Scenario | Free-user mix (idle / light / heavy) | Free users cost | Profit per month |
|---|---|---|---|
| Expected | 70% / 25% / 5% | $20 | **+$41** |
| Pessimistic | 50% / 35% / 15% | $48 | **+$13** |
| Worst (every free and paid user at every limit) | 0 / 0 / 100% | $252 | **-$217** |

**Break-even:** with the expected mix, **about 6 payers per 1,000 users (0.6%)** cover
everything. With the pessimistic mix, about 9 (0.9%). If every payer is on yearly
billing: about 7 and 11.

**At 10,000 users and 1% paying** (100 payers, Neon assumed to double to ~$40):
kept $994, free users -$202, payers -$111, fixed -$47, **profit about +$634/mo**.

### Emails across the fleet (expected mix)

About **70,000 emails a month**, three quarters of them from heavy free users and
payers. What that costs by sender:

| Sender | Monthly bill for 70k emails |
|---|---|
| Cloudflare Email Service | ~$24 (3,000 included in the $5 plan, then $0.35 per 1,000) |
| Resend Pro | ~$38 ($20 for 50k, then a reported $0.90 per 1,000) |
| Amazon SES (pay as you go) | ~$7 (but an AWS account, approval to send freely, more setup) |

The views (about 4.7 million) fit inside the 10 million requests the $5 Workers plan
already includes, so the real Workers bill is lower than the model above.

## 7. What protects us from the worst case

The worst case needs every free user to max out at once. Levers, cheapest first:

1. **Heavy free users are the risk, and email is 70% of their cost.** Lowering the Free
   email allowance from 500 to 250 cuts a heavy free user from $0.26 to $0.17.
   Change one number in `plans.ts`.
2. **Budget alert:** a daily check on emails sent across all workspaces, warning the
   owner well before the bill grows. (Later phase; the usage counter makes it one query.)
3. **Abuse controls** (Phase 3 submit): Turnstile, per-IP rate limits, one verification
   email per address per waitlist, block disposable domains. These stop someone typing
   strangers' addresses into a waitlist to make us send email.
4. **Phishing on `papertwig.link`** (Phase 7): abuse-report link and review of new forms
   with unusual traffic. One bad form can get the whole domain flagged by Google Safe
   Browsing, which costs more than any email bill.

## 8. Open decisions

- [x] Limits in section 4 (owner, 2026-12-07). Sections 5 and 6 were worked out with
      500 Free emails; with 100 the Free worst case drops from $0.26 to about $0.11 per
      user, and the 1,000-user model moves from +$41 to about +$52 a month (worst case
      from -$217 to about -$73).
- [x] Daily digest instead of an email per response (owner, 2026-12-07).
- [x] Free: digest plus 100 verification emails a month, nothing else (owner).
- [x] Paid add-on: $5 per 5,000 extra emails a month (owner). Billed in Phase 6; check
      that Dodo supports subscription add-ons. Costs us $1.75 per pack on Cloudflare
      Email Service, about $4.50 at Resend's reported overage rate.
- [x] Extra custom domains ($2 each) on Pro only; Pro keeps 5 included (owner).
- [x] Over the email allowance: signups saved but held unverified (owner).
- [x] Calendar month in UTC for monthly counts (owner).
- [ ] What counts as a widget view (Phase 5): proposed, when its content is shown, not
      when only the launcher button loads.
- [ ] Email sender: stay on Resend, or move to Cloudflare Email Service (public beta) or
      Amazon SES. Decide in Phase 3; needs owner approval (Resend was approved in Phase 0).
- [ ] Re-measure CPU time and bytes per response and per view in Phase 3, then update
      this file.

## Sources

Checked 2026-12-07. Several are vendor or comparison sites and some conflict; verify
on each vendor's pricing page before relying on a figure.

- Forms: [Tally pricing](https://tally.so/pricing),
  [Tally compare](https://www.tally.so/help/compare),
  [Tally vs Fillout](https://tally.so/help/tally-a-free-fillout-alternative),
  [Jet Admin Tally review](https://www.jetadmin.io/blog/tally-review/amp/),
  [Fillout comparison](https://www.fillout.com/es/form-builder-comparison),
  [Paperform free form builders](https://paperform.co/form-builders/best-free-form-builders/),
  [Jotform pricing (Zite)](https://www.zite.com/blog/jotform-pricing),
  [123FormBuilder (Capterra)](https://www.capterra.com/p/122770/123ContactForm/pricing/)
- Waitlists: [LaunchList comparison](https://app.getlaunchlist.com/blog/best-free-waitlist-software-2026),
  [LaunchList FAQ](https://getlaunchlist.com/help/faq),
  [Waitlister (Capterra)](https://www.capterra.com/p/10027438/Waitlister/),
  [Prefinery pricing](https://prefinery.com/pricing)
- Testimonials and feedback: [Senja free vs paid](https://support.senja.io/articles/what-are-the-differences-between-the-free-and-paid-plans-sdcfs),
  [Senja over 15 testimonials](https://support.senja.io/articles/what-happens-after-i-collect-more-than-15-testimonials-sar4p),
  [Canny pricing (Formbricks)](https://formbricks.com/blog/canny-pricing),
  [Canny pricing (Featurebase)](https://www.featurebase.app/blog/canny-pricing)
- Infrastructure: [Cloudflare Workers pricing](https://developers.cloudflare.com/workers/platform/pricing/),
  [Cloudflare rates](https://www.cloudflare.com/en-in/rates/),
  [Cloudflare Email Service pricing](https://developers.cloudflare.com/email-service/platform/pricing/),
  [Neon pricing](https://neon.com/pricing)
- Email: [Resend pricing](https://resend.com/docs/knowledge-base/what-is-resend-pricing),
  [Resend free tier](https://resend.com/blog/new-free-tier.md),
  [Resend pricing (Orb)](https://www.withorb.com/pricing-atlas/resend),
  [Amazon SES pricing](https://aws.amazon.com/ses/pricing/),
  [SES pricing plans](https://aws.amazon.com/about-aws/whats-new/2026/07/amazon-ses-pricing-plans/)
- Payments: [Dodo Payments pricing](https://dodopayments.com/pricing),
  [Dodo fees (Checkout Page)](https://checkoutpage.com/blog/dodo-payments-pricing)
