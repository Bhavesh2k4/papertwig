# Phase 3: forms

**Goal:** build, publish, answer and read a form, with every V1 question type and logic
(scope set by the owner on 2026-12-08, `PRODUCT.md`).

## Slices

1. **Schema.** Zod definition of a form in `core`, covering every V1 question type;
   answer validator generated from it.
   - [x] Property-style tests: invalid schemas and answers are rejected. (`form.test.ts`
         and `form-answers.test.ts`, fast-check; pass in `pnpm test`.)
2. **Logic.** Show/hide rules with several conditions, forward jumps, hidden fields,
   answer recall, variables and calculations, quiz scoring and endings, in `core`. One
   path walker used by the renderer and the server; our own expression evaluator (no
   `eval`).
   - [x] Backward jumps and references to later questions are refused. Hidden or skipped
         questions are never required. The server's path matches the client's.
3. **Renderer.** Single-page, step and sections layouts in `ui`, keyboard friendly. Heavy
   question types (date, phone, signature, file upload) load only on forms that use them.
4. **Builder.** Three panes, add, edit, reorder, delete, autosave draft, logic editor and
   a read-only flowchart of the logic.
   - [x] Reorder works by keyboard. Preview uses the same renderer as the live page.
5. **Publish.** Immutable versions, KV snapshot, hosted page on `*.papertwig.link`.
   - [x] Editing after publish does not alter old responses. (Slice 5: versions cannot
         change and the live page keeps the published one. Slice 7: each response points at
         the version it answered, also after a republish; database test.)
6. **Uploads.** File upload, signature and picture-choice images in R2 through the
   binding: size and type limits checked on the file's bytes, storage counted per plan.
   - [x] SVG, HTML and type-mismatched files are refused. Files are served only from the
         pages domain; the dashboard opens them by short-lived links. Unattached uploads
         are cleaned up. (Cleanup proven by database and unit tests; the cron has not run
         in a deployed Worker yet.)
7. **Submit.** The flow in `ARCHITECTURE.md`, with Turnstile, honeypot, rate limit.
   - [x] Double submit stores one response. Over-cap responses are kept and hidden.
         (Slice 7 proves one response per double submit, and over-cap responses kept and
         counted as `over_quota`. Slice 8: the inbox only counts them; database and e2e
         tests.)
8. **Inbox.** Table, detail, search, spam, delete.
9. **Email alert** on new response, grouped when many arrive together.
   - [x] A mail failure retries and never loses the response. (Owner, 2026-12-10: grouped
         as a daily summary at 08:00 UTC. Database tests: a failed or refused email leaves
         the responses waiting for the retry or the next day; the response is stored
         before any email. Real delivery not yet checked: preview, owner.)

## Exit gate

- [x] End-to-end test: sign up, create, publish, submit on a phone viewport, read.
      (`e2e/exit-gate.spec.ts`, 2026-12-12.)
- [x] End-to-end test: a branching form with a file upload takes the right path and the
      owner can open the file. (`e2e/exit-gate.spec.ts`, 2026-12-12.)
- [x] Public page budgets met or the miss is recorded and accepted. (Local production
      build, throttled: LCP about 1.3 s, submit at most 120 ms of ten; 222.6 KiB gzipped
      JS recorded. PROGRESS 2026-12-12. Not yet measured on Cloudflare.)

**Not now:** embeds, QR codes, themes and fonts, form analytics, more templates
(Phase 5); payments, video and audio, sentiment analysis (later, `PRODUCT.md`).
