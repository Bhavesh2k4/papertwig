# Phase 7: Acorn Feedback (ideas, roadmap, changelog)

**Starts after** Phase 6b. Built before launch (owner, 2026-12-16): the old precondition of
20 paying users and the interviews with five of them are dropped. Scope set by the owner
from Canny as a product reference (ideas only; no text or code copied). Plan approved by
the owner on 2026-12-18 (DECISIONS).

One tool with three tabs: Ideas, Roadmap, Changelog. One board per project, on the
project's pages host: `<project>.papertwig.link/feedback` (ideas and each idea),
`/roadmap`, `/changelog` and its RSS feed; a customer domain serves the same paths.

**Database compute** (Neon free plan, limited compute hours): visitors reading the board,
roadmap, changelog or feed don't query Postgres. Those pages read a KV snapshot of the
project's board, rebuilt by the jobs Worker only after a change (at once for the owner's
changes; votes at most every 5 minutes on free KV, every minute on Workers Paid); only a
missing snapshot is read from Postgres once (DECISIONS, slice 1a).
Postgres is touched only by writes (an idea, a vote, a comment, a confirmation) and the
owner's dashboard. Vote counts others see can lag by up to 5 minutes on free KV (owner,
2026-12-18).
No new frequent cron touches the database.

## Slices

1. **Ideas.** In two PRs.
   - **1a. Board, ideas, approval queue, categories.** The board on the project's host
     (from its snapshot); Submit an idea (title, details, category, optional name, email,
     Turnstile); new ideas wait in the owner's approval queue (approve, decline); the
     dashboard's Project › Feedback with the Ideas tab, the queue and Settings
     (categories, allow new ideas).
     - [x] Board pages read the KV snapshot; Postgres only when it is missing (owner,
           2026-12-18). (pages `lib/board.test.ts`)
     - [x] An idea waiting for approval is never on the board. (`feedback.db.test.ts`,
           `e2e/feedback.spec.ts`)
   - **1b. Confirmed voting.** A vote counts once the voter confirms their email by link
     (posted by the page, like the waitlist's confirm, so link scanners can't confirm);
     the confirmed browser is remembered on that host, so later votes take one click;
     a second click takes the vote back. One voter per project per inbox (the waitlist's
     canonical email: `a.na+1@gmail.com` is `ana@gmail.com`). Unconfirmed voters and their
     votes go after 30 days. Over the email allowance, votes are saved and wait, unconfirmed,
     as waitlist signups do.
     - [x] One vote per verified voter under concurrent requests.
           (`public-vote.db.test.ts`, six connections at once)
     - [x] Vote counts do not create a hot row under bursts (no counter row updated per
           vote; counts come from the vote rows when the snapshot is built).
           (`public-vote.db.test.ts`: a burst queues one rebuild)
2. **Finding ideas.** Sort by top, new and trending (votes in the last 7 days); search;
   similar ideas shown while a new one is typed, to cut duplicates. Search and similar
   ideas run in the visitor's browser over the ideas already on the page (MiniSearch:
   word, prefix and typo matching), never as a database query per key press. The
   approval queue shows likely duplicates beside each waiting idea, from the same code.
   Built 2026-12-18 (DECISIONS): Top by default, 50 at a time, titles only for similar
   ideas; Trending from the snapshot's daily counts, no daily job.
3. **Owner tools.** Merge duplicates (votes kept, each voter counted once; comments move;
   the merged idea's link goes to the one it joined; no unmerge, and the button says so);
   one official reply per idea (not a comment thread); add an idea or a vote for a
   customer by email (it counts at once, but that address gets no email until its owner
   confirms it).
   Built 2026-12-18 (DECISIONS): each idea has a dashboard page; the merged idea's link
   and moving comments wait for idea pages and comments (slice 4).
   - [x] A merge never counts a voter twice. (`idea-owner.db.test.ts`, also two merges at
         once; `e2e/feedback.spec.ts`)
   - [x] An address the owner added gets no email until it is confirmed.
         (`idea-owner.db.test.ts`: no `board.verify_email` row, voter unconfirmed)
4. **Comments** (owner, 2026-12-16). Verified people comment on ideas; plain text only;
   the owner hides or deletes any comment, and the official reply stays pinned on top.
   Rate limited, with the report-abuse link.
   4a built 2026-12-22 (DECISIONS): each idea's page (reply on top, then comments oldest
   first), comments confirmed by the votes' emailed link, a merged idea's link going on,
   merges moving comments; others see a comment within about 5 minutes. 4b: the owner's
   hide, show and delete, a per-comment report to the owner, the dashboard list. The
   Papertwig-wide report-abuse link waits for the launch checks (an abuse inbox).
   4b built 2026-12-22 (DECISIONS): Hide / Show and Delete (asks first) on the dashboard's
   idea page, with each commenter's address; Report beside each comment, counted for the
   owner ("Reported (2)", and "1 comment reported" on the list).
   - [x] A comment from an unverified person is never shown.
         (`public-comment.db.test.ts`: unconfirmed, not in the copy or the count;
         `e2e/feedback.spec.ts`: another browser sees none until the link is opened)
   - [x] A hidden comment is gone from the page, the launcher and webhooks (from the next
         snapshot, within about a minute). The page: done (`comment-owner.db.test.ts`:
         gone from the copy and the count at the forced rebuild; `e2e/feedback.spec.ts`).
         The launcher: done, it shows no comments at all (slice 9). Webhooks: done
         (slice 10, `feedback-webhook.db.test.ts`: hidden or still waiting reads as gone,
         never sent).
5. **Roadmap.** Statuses (open, planned, in progress, shipped, declined) and the roadmap
   view (planned, in progress, shipped).
   Built 2026-12-22 (DECISIONS): the owner sets the status on the idea's dashboard page;
   badges on the board; `/roadmap` with three columns from the snapshot; shipped ideas
   leave the Ideas tab (still shown as similar ideas) and take no votes, comments stay
   open; no roadmap switch; a status change sends nothing yet (slices 7 and 10).
6. **Changelog tab.** Editor, draft, publish, tags; sanitised rendering; hosted page and RSS.
   Built 2026-12-22 (DECISIONS): a Changelog tab in the dashboard's Feedback page;
   Markdown with a Preview tab; tags New, Improved, Fixed; the address fixed once
   published; `/changelog` (tag filters, 20 a page), `/changelog/<slug>` and
   `/changelog/rss.xml`, from the KV copy `changelog/<project>` rendered once through an
   allow-list; nothing sent on publishing yet (slices 7 and 10).
7. **Closing the loop.** Link a changelog post to the ideas it shipped; email those ideas'
   verified voters once, counted against the email allowance (PRODUCT.md "Emails").
   Built 2026-12-22 (DECISIONS): "Shipped ideas" in the post editor (up to 20); publishing
   marks them shipped and, on paid plans, emails their confirmed voters and authors 10
   minutes later (unpublishing in the wait cancels), batches of 100; one-click unsubscribe
   per project; "Shipped in" links on the post and idea pages.
   - [x] A voter gets one email per post however many linked ideas they voted for.
         (`changelog-notice.db.test.ts`: one recipient with both ideas, once across
         batches, ideas linked later reach only new voters; `apps/jobs`
         `changelog-notice.test.ts`: one message each, then recorded)
8. **Email digests** (owner, 2026-12-16), off until the owner switches them on per board:
   a weekly email to verified voters and commenters with new changelog posts and status
   changes of ideas they follow. Counted against the email allowance; one-click unsubscribe.
   Built 2026-12-22 (DECISIONS): paid plans; "Weekly email to voters" in Feedback ›
   Settings; Mondays at 08:00 UTC on the existing trigger; followers are those who voted,
   commented or wrote an idea (confirmed); batches of 100 from a cursor on the board; slice
   7's unsubscribe stops both; the settings say when the next goes and how the last went.
   - [x] Nothing is sent while the toggle is off, or to someone who unsubscribed.
         (`feedback-digest.db.test.ts`: off, closed or another week is "gone", never
         queued while off, unsubscribed and unconfirmed people left out)
9. **Launcher.** Button (Shadow DOM) with unread dot, and an iframe drawer showing the
   latest changelog posts and open ideas.
   Built 2026-12-22 (DECISIONS): `<div data-papertwig-feedback>` with the same `/w.js`
   puts a "What's new" button bottom right; a dot until the visitor opens it after the
   newest post (one date in the site's localStorage); the drawer (`/embed/feedback`, all
   of a phone's width) shows the latest 5 posts and the top 5 open, planned and
   in-progress ideas, read-only, links opening the board in a new tab; nothing while the
   board is closed or locked; the code in Feedback › Settings › Add to your site; every
   plan. Opening it counts no view yet (Phase 9).
10. **Webhooks** for new post, new idea, new comment and status change.
   Built 2026-12-22 (DECISIONS): four events beside form responses, chosen per endpoint
   in Settings › Webhooks › Choose events (older endpoints keep form responses only); a
   new idea on submission, every status change with from and to, a comment once it
   shows, a post's first publish; gone before sending is never sent; authors' names and
   emails in the body, no voter lists; the same plans as form webhooks.

Public pages show a name only if the person gave one ("Someone" otherwise), vote counts
but no list of voters, and never an email; the owner sees everyone in the dashboard.

## Exit gate

- [x] Existing form embeds unchanged and tested. (2026-12-22: no change since before
      Phase 7 to the form's frame page, messages, allowed sites, headers, snippets or
      `e2e/embed.spec.ts`, whose tests pass; a new test there puts a form and the launcher
      on one page from one loader, and both work; `feedback` is a reserved form address)

**Not now:** private boards, more than one board per project, unmerge, voter lists on
public pages, AI, sync with issue trackers or support tools, revenue-based priority. The
`/feedback` landing page is in Phase 12.
