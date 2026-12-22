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
   post's link. It shows as a card in that platform's style with "View on <platform>"
   linking to the source. Nothing is fetched or scraped: no text, avatar or image comes
   from the platform. The avatar is uploaded by the owner or shown as initials. The card
   uses a small platform icon and the platform's colours and layout, never a copy of its
   interface, so it cannot pass for a real screenshot; the icon's licence and each
   platform's brand rules are checked first. The owner ticks "I have permission to show
   this post", recorded like the consent of a CSV import.
   - [ ] A social post without the permission tick cannot be saved.
   - [ ] The source link must be on that platform's own host.
   - [ ] The server never requests the link.
7. **Walls and widgets.** Masonry wall, carousel and a single-testimonial embed; hosted
   and embedded. Several of each, each showing a chosen set (by tag, rating or by hand).
   Review markup on the hosted wall for search engines.
8. Optional YouTube or Loom link, allow-listed hosts only.

**Not now:** video hosting or recording in the browser, importing from other platforms (no
scraping), social share images. The `/testimonials` landing page and our own wall are in
Phase 12.

**Next:** Phase 8b, the MCP server (`08b-mcp.md`).
