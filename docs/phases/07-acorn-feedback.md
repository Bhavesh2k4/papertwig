# Phase 7: Acorn Feedback (ideas, roadmap, changelog)

**Starts after** Phase 6b. Built before launch (owner, 2026-12-16): the old precondition of
20 paying users and the interviews with five of them are dropped. Scope set by the owner
from Canny as a product reference (ideas only; no text or code copied).

One tool with three tabs: Ideas, Roadmap, Changelog.

## Slices

1. **Ideas.** Submission, approval queue, verified voting, categories.
   - [ ] One vote per verified voter under concurrent requests.
   - [ ] Vote counts do not create a hot row under bursts.
2. **Finding ideas.** Sort by top, new and trending; search; similar ideas shown while a
   new one is typed, to cut duplicates.
3. **Owner tools.** Merge duplicates (votes kept, each voter counted once); one official
   reply per idea (not a comment thread); add an idea or a vote for a customer.
   - [ ] A merge never counts a voter twice.
4. **Comments** (owner, 2026-12-16). Verified people comment on ideas; plain text only;
   the owner hides or deletes any comment, and the official reply stays pinned on top.
   Rate limited, with the report-abuse link.
   - [ ] A comment from an unverified person is never shown.
   - [ ] A hidden comment is gone from the page, the launcher and webhooks.
5. **Roadmap.** Statuses and the roadmap view.
6. **Changelog tab.** Editor, draft, publish, tags; sanitised rendering; hosted page and RSS.
7. **Closing the loop.** Link a changelog post to the ideas it shipped; email those ideas'
   verified voters once, counted against the email allowance (PRODUCT.md "Emails").
   - [ ] A voter gets one email per post however many linked ideas they voted for.
8. **Email digests** (owner, 2026-12-16), off until the owner switches them on per board:
   a weekly email to verified voters and commenters with new changelog posts and status
   changes of ideas they follow. Counted against the email allowance; one-click unsubscribe.
   - [ ] Nothing is sent while the toggle is off, or to someone who unsubscribed.
9. **Launcher.** Button (Shadow DOM) with unread dot, and an iframe drawer showing the
   latest changelog posts and open ideas.
10. **Webhooks** for new post, new idea, new comment and status change.

## Exit gate

- [ ] Existing form embeds unchanged and tested.

**Not now:** private boards, AI, sync with issue trackers or
support tools, revenue-based priority. The `/feedback` landing page is in Phase 12.
