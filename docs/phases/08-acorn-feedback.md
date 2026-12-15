# Phase 8: Acorn Feedback (ideas, roadmap, changelog)

**Precondition:** 20 paying users, or the owner overrides in `DECISIONS.md`.

**Plan first:** ask five paying users what they would use, then trim `PRODUCT.md`.

One tool with three tabs: Ideas, Roadmap, Changelog.

## Slices

1. **Ideas.** Submission, approval queue, verified voting.
   - [ ] One vote per verified voter under concurrent requests.
   - [ ] Vote counts do not create a hot row under bursts.
2. **Roadmap.** Statuses and the roadmap view.
3. **Changelog tab.** Editor, draft, publish, tags; sanitised rendering; hosted page and RSS.
4. **Launcher.** Button (Shadow DOM) with unread dot, and an iframe drawer showing the
   latest changelog posts and open ideas.
5. **Webhooks** for new post, new idea and status change.
6. **`/feedback` landing page.** Use it for your own updates.

## Exit gate

- [ ] Existing form embeds unchanged and tested.

**Not now:** comments, email digests, private boards.
