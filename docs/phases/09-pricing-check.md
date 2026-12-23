# Phase 9: pricing check

**Goal:** prices and limits we can defend, before launch, and limits that do what we promise.

**Starts after** Phase 8b (owner, 2026-12-23: pricing next, before the UI revamp,
templates and launch). Phase 8b's exit gate may finish alongside: its real Claude and
ChatGPT runs wait for the owner.

## Slices

1. **Competitor prices.** Done 2026-12-23: 29 tools, `docs/research/microeconomics.md`
   section 2.

2. **Costs and limits.** Done 2026-12-23: the same file, sections 3 to 10. The owner approved
   its table the same day.

3. **New prices and limits.** Built 2026-12-23 (DECISIONS): `plans.ts`, the pricing page, the
   Plan page and PRODUCT.md "Plans". Form passwords, QR code design and an email on every
   response are on every plan; Free has one webhook.
   - [x] The pricing page, the Plan page and PRODUCT.md show the approved numbers.
   - [x] On Free: a form password, a designed QR code, an email on every response and one
         webhook work, and a second webhook is refused.
   - [ ] Dodo charges the same prices (owner). Edit the prices of the products we have, so
         their ids and our variables stay: in **test mode** once this slice is on preview, in
         **live mode** together with the production deploy that carries it. People already
         paying keep their old price.

     | In Dodo | Monthly | Yearly |
     |---|---|---|
     | Starter | $12 | $120 |
     | Pro | $29 | $290 |
     | Extra person (add-on, test mode; live ones don't exist yet) | $3 | $25 |

4. **Apply for Amazon SES** (owner; nothing to build). Start now: AWS answers within 96 hours,
   longer if it asks questions. Approval costs nothing and changes nothing by itself: email
   stays on Resend until slice 7.
   - [ ] **Paid plan.** Open Billing and Cost Management › Upgrade plan › Upgrade account. It
         has no monthly fee and the credits stay. A free-plan account closes by itself after
         six months or when the credits run out.
   - [ ] **Safety.** Turn on two-step sign-in (MFA) for the root user, and add a budget alert
         (Billing › Budgets › Create budget › monthly cost budget) at $5.
   - [ ] **Region.** Pick **Europe (Frankfurt) eu-central-1** at the top right and stay in it:
         approval counts for one region only.
   - [ ] **Domain.** Amazon SES › Identities › Create identity › Domain. Enter
         `mail.papertwig.com`, tick "Use a custom MAIL FROM domain" and enter
         `bounce.mail.papertwig.com`, leave the rest as it is.
   - [ ] **DNS.** Copy the records SES shows into Cloudflare's DNS for `papertwig.com`: three
         CNAME (set to "DNS only", not proxied), one MX and one TXT. Leave Resend's records;
         they don't clash. Wait until the identity says **Verified**.
   - [ ] **Bounces.** Amazon SES › Suppression list: account-level suppression is on for
         bounces and complaints.
   - [ ] **Test.** Add your own address as a second identity and open the link AWS sends. On
         `mail.papertwig.com` choose Send test email, from `hello@mail.papertwig.com` to
         yourself. It arrives, and not in spam.
   - [ ] **Apply.** Amazon SES › Account dashboard › View Get set up page › Request production
         access. Mail type **Transactional**; website `https://papertwig.com`; your own
         address as the contact; English; tick the acknowledgement.
   - [ ] **If AWS asks how we send**, answer with this (true of the app today, except the last
         sentence, which is slice 7's plan):

     > Papertwig is a web app for makers: forms and waitlists, feedback boards and
     > testimonials. We send transactional email only, each caused by something a person
     > did: sign-in links and workspace invites; a confirmation link when someone joins a
     > waitlist, votes or comments; and to our customers, a daily summary of new responses, an
     > email for each response if they switch it on, and a notice near a plan limit. A customer
     > can also switch on a thank-you to the person who filled in their form (once a day per
     > address, no links) and updates to people who confirmed their address and follow an idea,
     > with one-click unsubscribe.
     > Customers can't upload a list or write to one. We expect up to 5,000 emails a month
     > at first and at most 1,000 on a busy day. Account-level suppression is on for
     > bounces and complaints. Before we send through SES we will handle its bounce and
     > complaint events, and give each customer a separate tenant, so one customer's
     > problem pauses only that customer.
   - [ ] **When approved**, write down the daily quota and the emails a second from the Account
         dashboard: slice 7 needs them. Under 1,000 a day, ask for more in Service Quotas.
   - If AWS refuses twice: Cloudflare's email service, else Resend at $20 a month
     (microeconomics.md section 5). Make no access keys yet; slice 7 says which.

5. **Release what a limit held back.** Today an upgrade or a new month brings nothing back,
   though PRODUCT.md promises it. Before slice 6: extra emails are only worth buying if the
   held ones then go out.
   - [ ] After an upgrade, responses hidden over the limit show, oldest first, as far as the
         new limit reaches. The same when a new month starts.
   - [ ] Waitlist signups held over the email limit get their confirmation, with a fresh link
         (theirs last 7 days), and so their place. Nobody gets two.
   - [ ] Past the testimonial limit the form stays open; the extra ones are kept, hidden, and
         show after an upgrade. Today the form closes.
   - [ ] An account several times over its views raises one alert a month to `ALERT_EMAIL`.
         Its pages stay up.
   - [ ] The Webhooks page counts the whole account's webhooks, as the limit does (it counts
         one workspace's, so a second workspace can be refused at "0 of 3").
   - [ ] Running a release twice changes nothing; workspace A's never touches B's.
   - To decide in its plan: whether what a new month releases uses up that month's allowance
     (proposed: yes, or the limit means nothing), and whether held votes and comments get a
     confirmation too.

6. **The email pack goes on sale.** 5,000 more emails a month for $10, on Starter and Pro,
   bought on the Plan page the way extra people are.
   - [ ] More now is charged for the rest of the period; fewer applies at the renewal; a
         switch of plan or interval carries it, a drop to Free ends it.
   - [ ] The allowance rises once paid, and held confirmations go out (slice 5).
   - [ ] A new add-on in Dodo, test and live, and its variables on the app and jobs Workers,
         in `secrets/.env.example`, COMMANDS.md and `ci.yml`'s e2e step.
   - [ ] The pricing and Plan pages show it.
   - To decide in its plan: the price on a yearly plan (`plans.ts` has only $10 a month) and
     the most packs one account may buy.

7. **Send through SES**, once AWS approves (slice 4) and before launch. All sending already
   goes through `packages/email/src/send.ts`.
   - [ ] **Tenants:** one for our own email (sign-in, invites, alerts) and one per customer
         account, made at its first email. A customer whose email bounces or draws complaints
         is paused alone; sign-in links and everyone else keep going (tried with SES's test
         addresses). The owner hears about a pause.
   - [ ] Bounces and complaints come back to us and are kept with the account.
   - [ ] No email twice: SES has no protection against repeats (Resend has), so we keep our own.
   - [ ] An outage longer than today's three minutes of retries loses no email.
   - [ ] SPF, DKIM and DMARC pass in Gmail; the voters' emails keep one-click unsubscribe.
   - [ ] One variable switches back to Resend, which stays until SES has run a month.
   - [ ] The subprocessors page names Amazon Web Services.
   - What tenants can't do: all customers still share our sending domain and AWS account, so a
     very bad one hurts everybody a little. Our limits, confirmations and pauses are what
     prevents that.
   - To decide in its plan: `aws4fetch` for signing requests (MIT, no dependencies; ask
     first), and whether Free accounts share a few tenants (each costs $0.005 a month).

## Exit gate

- [x] The owner approves the prices and limits (2026-12-23).
- [ ] The Plan page, the pricing page and Dodo, test and live, show the same prices.
- [ ] Slices 5 and 6 are done. Slices 4 and 7 may finish during later phases, before launch:
      AWS decides when.

**Next:** Phase 10, UI (`10-ui.md`).
