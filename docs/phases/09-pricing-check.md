# Phase 9: pricing check

**Goal:** prices and limits we can defend, before launch, and limits that do what we promise.

**Starts after** Phase 8b (owner, 2026-12-23: pricing next, before the UI revamp,
templates and launch). Phase 8b's exit gate may finish alongside: its real Claude and
ChatGPT runs wait for the owner.

## Slices

1. **Competitor prices.** Done 2026-12-23: 29 tools. The owner removed the research
   files on 2026-12-24; they are in git's history (`docs/research/`).

2. **Costs and limits.** Done 2026-12-23, in the same files. The owner approved the table the
   same day.

3. **New prices and limits.** Built 2026-12-23 (DECISIONS): `plans.ts`, the pricing page, the
   Plan page and PRODUCT.md "Plans". Form passwords and QR code design are on every plan; Free
   has one webhook. (An email on every response was too, until 2026-12-24.)
   - [x] The pricing page, the Plan page and PRODUCT.md show the approved numbers.
   - [x] On Free: a form password, a designed QR code, an email on every response and one
         webhook work, and a second webhook is refused.
   - [x] Dodo charges the same prices, test and live (owner; read from Dodo on 2026-12-24):
         both plans, an extra person and an extra domain, monthly and yearly.
   - [x] The extra domain add-on is on the Pro products only (owner, 2026-12-24; seen in both
         modes). The app never offers it on Starter and wouldn't count it.
   - Edit prices on the products we have, so their ids and our variables stay. People already
     paying keep their old price.

     | In Dodo | Monthly | Yearly | Attached to |
     |---|---|---|---|
     | Starter | $12 | $120 | |
     | Pro | $29 | $290 | |
     | Extra person (add-on) | $3 | $25 | Starter and Pro |
     | Extra domain (add-on) | $3 | $25 | Pro only |

4. **Turn on Cloudflare's email** (owner; nothing to build). Cloudflare, not Amazon SES (owner,
   2026-12-23; DECISIONS). Email stays on Resend until slice 7.
   - [ ] **Workers Paid**, $5 a month (Phase 12's list). Without it Cloudflare sends only to
         addresses verified in our own account. Buy it two or three weeks before launch: the
         daily limit starts low, Cloudflare doesn't say how low, and it grows with use.
   - [ ] **Domain.** Compute › Email Service › Email Sending › Onboard Domain, and choose
         `mail.papertwig.com`. Cloudflare adds the DNS records itself. Resend's stay: no names
         clash (checked 2026-12-24).
   - [ ] **Resend still passes.** One of those records tells inboxes to reject email that fails
         its checks (DMARC). Send yourself a sign-in link afterwards: it arrives, and Gmail's
         "Show original" says DMARC PASS.
   - [ ] **Daily limit.** Manage account › Settings › Limits. Our busiest day at 100 users is
         about 1,000 emails. Below that, choose Request increase.
   - If Cloudflare won't allow about 1,000 a day by launch: Resend at $20 a month.

5. **Release what a limit held back.** Built 2026-12-24 (PRODUCT.md "Past a limit",
   ARCHITECTURE "What a limit held back", DECISIONS). Before slice 6: extra emails are only
   worth buying if the held ones then go out.
   - [x] After an upgrade, responses locked over the limit show, oldest first, as far as the
         new limit reaches. A new month unlocks none. Pro locks nothing (below).
   - [x] At 5,000 locked (Starter 25,000) the account's forms close: visitors read
         "This form stopped accepting responses.", the owner sees Closed and the upgrade, and
         upgrading opens them again.
   - [x] The owner gets an email at 80%, at 100%, and when the forms close, once each.
   - [x] An unlocked signup gets its confirmation, with a fresh 7-day link, and so its place.
         Nobody gets two; none goes more than 60 days after the signup; a few an hour until
         slice 7.
   - [x] Past the testimonial limit the form stays open; the extra ones are kept, hidden, and
         show after an upgrade.
   - [x] An account several times over its views raises one alert a month to `ALERT_EMAIL`.
         Its pages stay up.
   - [x] The Webhooks page counts the whole account's webhooks, as the limit does.
   - [x] Running a release twice changes nothing; workspace A's never touches B's.
   - [ ] On preview, after a test payment: locked responses show within a minute of the
         upgrade (Phase 12's test-mode run).

   Limits simplified the same day (owner, 2026-12-24; DECISIONS), in the same pull request:
   - [x] The plan cards show nine rows, from `plans.ts`; the rest is on `/fair-use`.
   - [x] No plan limits emails. The email on every response is paid; confirmations and the daily
         summary are on every plan.
   - [x] Pro includes 25,000 responses. Extra ones show, with a warning and a way to write to
         us; at 50,000 extra in a month the forms close until the next.
   - [x] 20 workspaces an account, on every plan.
   - [x] Opening an emailed link confirms, with no button, and works again for 7 days.

6. **The email pack.** Dropped (owner, 2026-12-24): emails have no limit to buy more of.

7. **Send through Cloudflare**. Must be done before launch: Resend's free plan sends 100 a day
   for all customers together, and no plan limits emails now. All sending already goes through
   `packages/email/src/send.ts`. It can be built and tried before slice 4: on the free plan
   Cloudflare sends to addresses verified in our account.
   - [ ] The jobs Worker sends through a `send_email` binding, so there is no API key to keep.
         One variable switches back to Resend, which stays until Cloudflare has run a month.
   - [ ] **One customer's bad email stays that customer's problem.** Cloudflare has no separate
         senders per customer (SES has: tenants). It counts bounces and spam complaints over our
         whole account, wants under 2% and 0.1%, and can pause all our email. So we act first:
         both come back to us through a queue, are kept with the customer's account, and too many
         pause that account's email alone. Sign-in links and everyone else keep going, and the
         owner hears about it.
   - [ ] No email twice: Cloudflare has no protection against repeats (Resend has), so we keep
         our own.
   - [ ] Nothing is lost at the daily limit, or in an outage longer than today's three minutes
         of retries: emails wait and go out later, sign-in links first.
   - [ ] An address on Cloudflare's do-not-send list (it bounced or complained) isn't tried
         again and again.
   - [ ] The changelog's emails go one by one (Resend takes 100 in one call, Cloudflare one).
   - [ ] `HELD_EMAILS_PER_HOUR` (2, for Resend's free plan) goes up to fit Cloudflare's daily
         limit.
   - [ ] SPF, DKIM and DMARC pass in Gmail, the sign-in email shows its pictures, and voters'
         emails keep one-click unsubscribe.
   - [ ] The subprocessors page drops Resend when it goes; Cloudflare is already on it.
   - To decide in its plan: the weekly email to voters. Cloudflare's terms allow only email
     about something the person did, no marketing. Sign-in links, confirmations, summaries and
     "your idea shipped" should fit; a weekly round-up may not. Proposed: ask Cloudflare; if not
     allowed, send that one through Resend's free plan or drop it.

## Exit gate

- [x] The owner approves the prices and limits (2026-12-23).
- [x] The Plan page, the pricing page and Dodo, test and live, show the same prices
      (2026-12-24; production's own pages follow with its next deploy).
- [ ] Slice 5 is merged (slice 6 was dropped). Slices 4 and 7 may finish during later phases,
      but must be done before launch; slice 4 waits for Workers Paid.

**Next:** Phase 10, UI (`10-ui.md`).
