# Phase 8: Dandelion Testimonials

**Starts after** Phase 7 (owner, 2026-12-16). Scope set by the owner from Senja as a
product reference (ideas only; no text or code copied).

## Slices

1. Collection form with consent; avatar upload to R2.
   - [x] File type checked by content, size capped, no SVG, served safely. (core
         `testimonial.test.ts`, pages `lib/testimonial-submit.test.ts` and
         `lib/files.test.ts`, `e2e/testimonials.spec.ts`; metadata removed too, core
         `image-metadata.test.ts`)
2. Manual add and CSV import with consent recorded.
3. Approval queue.
4. **Organise.** Tags, search, and filters by rating and tag.
5. **From a form response.** Turn a Pitcher Forms response into a testimonial; it needs
   the person's consent to publish, asked for in the form.
   - [x] A response without consent cannot be published. (db
         `testimonial-from-response.db.test.ts`, `e2e/testimonial-from-response.spec.ts`)
6. **From social posts** (owner, 2026-12-16). The owner adds a post from X, Reddit,
   LinkedIn or similar by hand: the text, the author's name and handle, the date and the
   post's link. It shows as a card with "View on <platform>" linking to the source.
   Nothing is fetched or scraped: no text, avatar or image comes from the platform. The
   avatar is uploaded by the owner or shown as initials. The owner ticks "I have
   permission to show this post", recorded like the consent of a CSV import. Brand rules
   checked (owner, 2026-12-22; DECISIONS): the platform's small mark in its own colour
   from Simple Icons (CC0), not its colours or layout for the card, so it cannot pass for
   a screenshot; LinkedIn's terms allow no mark, so it is named in text only. The six
   platforms: X, LinkedIn, Reddit, Bluesky, Threads, Product Hunt. A post has no rating.
   The public card arrives with slice 7's walls.
   - [x] A social post without the permission tick cannot be saved. (core
         `testimonial-post.test.ts`, app `lib/testimonial-post-add.test.ts`,
         `e2e/testimonial-post.spec.ts`)
   - [x] The source link must be on that platform's own host. (core
         `testimonial-post.test.ts`: hosts, lookalikes, short links, https only, no
         credentials or port)
   - [x] The server never requests the link. (app `lib/testimonial-post-add.test.ts`:
         `fetch` throws and is never called; the e2e sees no request to a platform)
7. **Walls and widgets.** Masonry wall, carousel and a single-testimonial embed; hosted
   and embedded. Several of each, each showing a chosen set (by tag, rating or by hand).
   Review markup on the hosted wall for search engines.
   Owner (2026-12-23): one PR; each wall at `/testimonials/<wall>`; view counts deferred
   (Phase 9, as the board's; counted at the exit gate instead); 20 walls a project; review markup my choice (a `Product`
   with the rated testimonials); no autoplay.
   - [x] Only approved testimonials are public, without tags, emails or consent. (db
         `testimonial-wall.db.test.ts`: approved only, no private fields;
         `e2e/testimonial-wall.spec.ts`)
   - [x] A wall shows its chosen set: by tag and rating (posts left out by a rating), by
         hand, or the newest one. (db `testimonial-wall.db.test.ts`, the e2e)
   - [x] Embedding follows the wall's sites. (pages `embed-policy.test.ts`, the e2e:
         `frame-ancestors *`, then `https://example.com`, a bad site refused)
   - [x] Review markup holds rated testimonials only, escaped. (core
         `testimonial-wall.test.ts`, the e2e reads the JSON-LD)
   - [x] Workspace A cannot read or write B's walls. (db `testimonial-wall.db.test.ts`)
   - [x] The carousel works by keyboard and never moves by itself. (the e2e)
8. Optional YouTube or Loom link, allow-listed hosts only.
   Owner (2026-12-23): click to play on walls (a panel of ours, no thumbnail); on the
   collection form and the owner's add by hand; no switch for the form's field.
   - [x] Only YouTube and Loom videos are accepted, on their own hosts; only the provider
         and id are kept. (core `testimonial-video.test.ts`, the table's checks in db
         `testimonial-video.db.test.ts`, `e2e/testimonial-video.spec.ts`: Vimeo and a
         lookalike host refused)
   - [x] Nothing is requested from YouTube or Loom until a visitor presses play; then the
         privacy-enhanced, sandboxed player. (`e2e/testimonial-video.spec.ts`)
   - [x] A video is public only once its testimonial is approved. (db
         `testimonial-video.db.test.ts`)

## Exit gate

Set by the owner on 2026-12-23 (the phase file had none; DECISIONS "Phase 8 exit gate").

- [x] A security review of what visitors reach finds no open issue. (2026-12-23: the
      collection form's submit, photos, walls and their embed policy, post and video
      links, the dashboard's actions and the new photo, events and open routes, each
      rule with a test; DECISIONS lists them)
- [x] Tenant tests cover members as well as owners for `testimonial` and
      `testimonial_wall`. (db A/B tests in `testimonial.db.test.ts`,
      `testimonial-wall.db.test.ts` and `wall-stats.db.test.ts`; `e2e/members.spec.ts` "a
      member reaches his workspace's testimonials and walls, never another's": the queue,
      walls, a wall, its open link and a photo's link are 404 in another workspace)
- [x] Existing embeds unchanged and tested. (`e2e/embed.spec.ts`: a form, a wall and the
      launcher on one customer page from one loader, each working, the wall counting one
      view; the other embed tests pass unchanged)
- [x] The full e2e run passes, with `changelog.spec.ts`'s 1-in-64 wrong-token flaw fixed.
- [x] Gaps fixed (owner, 2026-12-23):
  - [x] A project rename rebuilds its walls and board at once. (db
        `testimonial-wall.db.test.ts`: both queued, the copies carry the new name)
  - [x] An unapproved photo leaves caches within about six minutes: served from the
        wall's copy at `/files/testimonial/<wall>/<id>`, `max-age=300`. (pages
        `files.test.ts`, `e2e/testimonial-wall.spec.ts`: rejected, it is gone; the old
        address is not found)
  - [x] Wall views are counted, as forms': one per load, hosted or embedded, never the
        owner's, none for a locked wall; in the plan's month; shown on the walls list and a
        wall's page. (core `form-events.test.ts`, pages `events.test.ts`, jobs
        `stats-rollup.test.ts`, db `wall-stats.db.test.ts`, `e2e/testimonial-wall.spec.ts`)
- Moved to Phase 9 with the owner's agreement: board and changelog views; production's
  jobs Worker secrets and deploy.

**Not now:** video hosting or recording in the browser, importing from other platforms (no
scraping), social share images. The `/testimonials` landing page and our own wall are in
Phase 12.

**Next:** Phase 8b, the MCP server (`08b-mcp.md`).
