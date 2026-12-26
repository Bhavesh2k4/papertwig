import type { WallCard } from "@papertwig/core/testimonial-wall";
import { cn } from "cn";
import { EVEN_CARD, OurCard } from "./wall-card";

// Spotlight (Phase 10): the first testimonial large across the top, the rest in even rows
// below: one, two or three to a row by the wall's own width.

/** Large words are for a short testimonial; a long one is set smaller, so it still reads. */
function size(text: string): string {
  if (text.length <= 160) return "text-[1.375rem] leading-snug @min-[37rem]:text-[1.75rem]";
  if (text.length <= 400) return "text-lg leading-normal @min-[37rem]:text-xl";
  return "text-base";
}

export function WallSpotlight({ cards, photos }: { cards: WallCard[]; photos: string }) {
  return (
    <ul
      className="grid gap-4 @min-[37rem]:grid-cols-2 @min-[61rem]:grid-cols-3"
      aria-label="Testimonials"
    >
      {cards.map((c, i) => (
        <li key={c.id} className={cn("min-w-0", i === 0 && "col-span-full")}>
          {i === 0 ? (
            <OurCard
              card={c}
              photos={photos}
              className="justify-items-center gap-5 px-5 py-8 @min-[37rem]:px-10 @min-[37rem]:py-12 [&>div]:w-full [&>div]:max-w-[560px]"
              wordsClassName={cn(
                "w-full max-w-[34em] text-balance",
                c.text.length <= 400 && "text-center",
                size(c.text),
              )}
            />
          ) : (
            <OurCard card={c} photos={photos} {...EVEN_CARD} />
          )}
        </li>
      ))}
    </ul>
  );
}
