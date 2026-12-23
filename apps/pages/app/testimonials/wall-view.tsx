import type { WallSnapshot } from "@papertwig/core/testimonial-wall";
import { WallCard } from "./wall-card";
import { WallCarousel } from "./wall-carousel";

// A wall's testimonials in its layout (Phase 8 slice 7), for the hosted page and the embed:
// masonry columns (one on a phone, up to three), a carousel, or a single card. A locked
// project's wall, and one with nothing to show, say so quietly.

export function WallView({ snapshot, wallSlug }: { snapshot: WallSnapshot; wallSlug: string }) {
  if (snapshot.state === "locked") {
    return (
      <p role="status" className="text-lg text-muted-foreground">
        This wall isn't available right now.
      </p>
    );
  }
  const { cards } = snapshot;
  if (cards.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-muted-foreground">
        No testimonials to show yet.
      </p>
    );
  }
  if (snapshot.layout === "single") {
    const [card] = cards;
    return card ? (
      <WallCard card={card} wallSlug={wallSlug} className="mx-auto w-full max-w-[560px]" />
    ) : null;
  }
  if (snapshot.layout === "carousel") {
    return (
      <WallCarousel label={`Testimonials for ${snapshot.projectName}`}>
        {cards.map((c) => (
          <WallCard key={c.id} card={c} wallSlug={wallSlug} />
        ))}
      </WallCarousel>
    );
  }
  return (
    <ul className="columns-1 gap-4 sm:columns-2 lg:columns-3" aria-label="Testimonials">
      {cards.map((c) => (
        <li key={c.id} className="mb-4 break-inside-avoid">
          <WallCard card={c} wallSlug={wallSlug} />
        </li>
      ))}
    </ul>
  );
}
