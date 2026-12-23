# Phase 11: pricing check

**Goal:** prices and limits we can defend, before launch.

**Starts after** Phase 8b (owner, 2026-12-23: pricing next, before the UI revamp,
templates and launch). Phase 8b's exit gate may finish alongside: its real Claude and
ChatGPT runs wait for the owner.

## Slices

1. **Competitor prices.** Check the current prices of the tools each of ours replaces
   (forms, waitlists, feedback boards, testimonials), each with the date it was checked.
2. **Costs and limits.** Re-check every limit in `packages/core/src/plans.ts` against real
   costs now that all three tools exist (`docs/research/limits-and-costs.md`), including
   the extra invite price and per-account usage.
3. **Update.** `plans.ts`, PRODUCT.md "Plans" and the live Dodo products match.
   - [ ] The Plan page, the pricing page and Dodo show the same prices.

## Exit gate

- [ ] The owner approves the prices and limits.

**Next:** Phase 9, UI (`09-ui.md`).
