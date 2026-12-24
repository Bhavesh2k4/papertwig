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

4. **Turn on Cloudflare's email.** Moved to Phase 12, slice 6 (owner, 2026-12-24).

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

7. **Send through Cloudflare.** Moved to Phase 12, slice 7 (owner, 2026-12-24).

## Exit gate

- [x] The owner approves the prices and limits (2026-12-23).
- [x] The Plan page, the pricing page and Dodo, test and live, show the same prices
      (2026-12-24; production's own pages follow with its next deploy).
- [x] Slice 5 is merged (#119, #120; slice 6 was dropped). Slices 4 and 7 moved to Phase 12
      (owner, 2026-12-24): Cloudflare's email is done just before launch.

**Next:** Phase 10, UI (`10-ui.md`).
