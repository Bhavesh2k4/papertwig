# Phase 5: embed, badge, export, webhook, look and analytics

**Goal:** customers use it on their own sites.

## Slices

1. **Loader.** `/w.js`, versioned bundles, inline and popup iframes, auto height.
   - [x] Under 5 KB gzipped. Origin-checked messages. Works on a plain HTML page,
         a React app and one site builder.
   - [x] A broken or blocked script never breaks the host page.
2. **Badge** on Free, with tagged `nofollow` link and signup attribution.
3. **CSV export** for large forms, streamed, formula-safe.
4. **Webhooks.** Endpoint settings, signing, retries, delivery log, replay.
   - [ ] Private and local addresses are blocked, including via redirects.
5. **QR code** for each published form's hosted link.
6. **Themes and fonts.** A few themes, colours and a short list of self-hosted OFL
   fonts; only the chosen font loads.
   - [ ] Text contrast stays at least 4.5:1 for every theme and colour choice.
7. **Form analytics.** Views, starts, completions, completion rate and drop-off per
   question: Analytics Engine events and daily rollups into `stats_daily`.
   - [x] No raw events in Postgres. Previews and the owner's own visits are not counted.
8. **Templates.** Moved to Phase 7b with the rest of the UI pass (owner, 2026-12-16).

## Exit gate

- [ ] Rollback of the loader tested.
- [ ] Docs page: how to embed and how to verify a webhook. Written as the docs site
      `docs.papertwig.com` (`apps/docs`, owner 2026-12-16; DECISIONS). Tick when preview
      serves it after the merge.

**Not now:** native integrations.
