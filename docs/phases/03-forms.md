# Phase 3: forms

**Goal:** build, publish, answer and read a form.

## Slices

1. **Schema.** Zod definition of a form in `core`; validator generated from it.
   - [ ] Property-style tests: invalid schemas and answers are rejected.
2. **Renderer.** Single-page and step layouts in `ui`, keyboard friendly.
3. **Builder.** Three panes, add, edit, reorder, delete, autosave draft.
   - [ ] Reorder works by keyboard. Preview uses the same renderer as the live page.
4. **Publish.** Immutable versions, KV snapshot, hosted page on `*.papertwig.link`.
   - [ ] Editing after publish does not alter old responses.
5. **Submit.** The flow in `ARCHITECTURE.md`, with Turnstile, honeypot, rate limit.
   - [ ] Double submit stores one response. Over-cap responses are kept and hidden.
6. **Inbox.** Table, detail, search, spam, delete.
7. **Email alert** on new response, grouped when many arrive together.
   - [ ] A mail failure retries and never loses the response.

## Exit gate

- [ ] End-to-end test: sign up, create, publish, submit on a phone viewport, read.
- [ ] Public page budgets met or the miss is recorded and accepted.

**Not now:** embeds, webhooks, themes beyond logo and one colour.
