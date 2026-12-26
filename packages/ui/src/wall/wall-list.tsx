import type { WallCard } from "@papertwig/core/testimonial-wall";
import { Person, Proof, Stars } from "./card-parts";
import { WallVideo } from "./wall-video";

// List (Phase 10): one testimonial under another between hairlines, no cards: the person on
// the left and what they said on the right, or one above the other on a phone.

export function WallList({ cards, photos }: { cards: WallCard[]; photos: string }) {
  return (
    <ul className="divide-y divide-border border-y border-border" aria-label="Testimonials">
      {cards.map((c) => (
        <li key={c.id}>
          <figure
            data-testid="wall-card"
            className="grid grid-cols-[minmax(0,1fr)] items-start gap-4 py-6 @min-[37rem]:grid-cols-[13rem_minmax(0,1fr)] @min-[37rem]:gap-10 @min-[37rem]:py-8"
          >
            <Person card={c} photos={photos} />
            <div className="grid max-w-[65ch] content-start gap-3">
              {c.video ? <WallVideo video={c.video} name={c.name} /> : null}
              {c.rating !== null ? <Stars rating={c.rating} /> : null}
              <blockquote className="text-[1.0625rem] leading-relaxed break-words whitespace-pre-line">
                {c.text}
              </blockquote>
              <Proof card={c} />
            </div>
          </figure>
        </li>
      ))}
    </ul>
  );
}
