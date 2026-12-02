# Phase 5: embed, badge, export and webhook

**Goal:** customers use it on their own sites.

## Slices

1. **Loader.** `/w.js`, versioned bundles, inline and popup iframes, auto height.
   - [ ] Under 5 KB gzipped. Origin-checked messages. Works on a plain HTML page,
         a React app and one site builder.
   - [ ] A broken or blocked script never breaks the host page.
2. **Badge** on Free, with tagged `nofollow` link and signup attribution.
3. **CSV export** for large forms, streamed, formula-safe.
4. **Webhooks.** Endpoint settings, signing, retries, delivery log, replay.
   - [ ] Private and local addresses are blocked, including via redirects.
5. **Show/hide rule.** One per question, enforced on client and server.

## Exit gate

- [ ] Rollback of the loader tested.
- [ ] Docs page: how to embed and how to verify a webhook.

**Not now:** native integrations.
