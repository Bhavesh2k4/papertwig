import { type WallSnapshot, wallIsDark, wallTheme } from "@papertwig/core/testimonial-wall";
import { cn } from "@papertwig/ui/lib/utils";
import type { ReactNode } from "react";
import { MadeWith } from "../form/stage";
import { themeStyleOf } from "../form/theme-style";
import { EVEN_CARD, OurCard, WallCard } from "./wall-card";
import { WallCarousel } from "./wall-carousel";
import { WallList } from "./wall-list";
import { WallRows } from "./wall-rows";
import { WallSpotlight } from "./wall-spotlight";

// A testimonial wall, drawn once: the pages Worker's own page and embed, and the preview in
// the dashboard. Its columns follow the wall's own width, not the window's, so a preview shows
// what a window of that width would.

/** The hosted wall's page, in its look: the project, "Testimonials", the cards, the badge. */
export function WallPaper({
  theme,
  projectName,
  badge,
  badgeHref,
  className,
  children,
}: {
  theme: string;
  projectName: string;
  badge: boolean;
  badgeHref?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "customer-look @container flex flex-col bg-background text-foreground antialiased",
        className,
      )}
      style={themeStyleOf(wallTheme(theme))}
    >
      <div className="mx-auto grid w-full max-w-[1120px] flex-1 grid-cols-[minmax(0,1fr)] content-start gap-8 px-4 py-10 @min-[40rem]:px-6 @min-[40rem]:py-14">
        <header className="grid gap-2">
          <p className="text-sm font-medium break-words text-muted-foreground">{projectName}</p>
          <h1 className="text-[1.75rem] leading-tight font-medium tracking-[-0.015em] [font-family:var(--heading-font,inherit)]">
            Testimonials
          </h1>
        </header>
        {children}
      </div>
      {badge ? (
        <div className="px-4 pb-4 @min-[40rem]:px-6 @min-[40rem]:pb-5">
          <MadeWith {...(badgeHref ? { href: badgeHref } : {})} />
        </div>
      ) : null}
    </div>
  );
}

/**
 * The cards in the wall's layout: columns (one on a phone, up to three), a carousel, moving
 * rows, one large above the rest, a list, or a single card. A locked project's wall, and one with nothing to show, say so quietly.
 */
export function WallView({
  wall,
  photos,
}: {
  wall: Pick<WallSnapshot, "state" | "layout" | "theme" | "projectName" | "cards">;
  /** Where the cards' photos are, by testimonial id. */
  photos: string;
}) {
  const { cards } = wall;
  const dark = wallIsDark(wall.theme);
  if (wall.state === "locked") {
    return (
      <p role="status" className="text-lg text-muted-foreground">
        This wall isn't available right now.
      </p>
    );
  }
  if (cards.length === 0) {
    return (
      <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-muted-foreground">
        No testimonials to show yet.
      </p>
    );
  }
  if (wall.layout === "single") {
    const [card] = cards;
    return card ? (
      <WallCard card={card} photos={photos} dark={dark} className="mx-auto w-full max-w-[560px]" />
    ) : null;
  }
  if (wall.layout === "rows") {
    return (
      <WallRows label={`Testimonials for ${wall.projectName}`}>
        {cards.map((c) => (
          <OurCard
            key={c.id}
            card={c}
            photos={photos}
            className={EVEN_CARD.className}
            // One long testimonial would make its whole row as tall.
            wordsClassName="mb-auto line-clamp-8"
          />
        ))}
      </WallRows>
    );
  }
  return (
    <div className="@container min-w-0">
      {wall.layout === "spotlight" ? (
        <WallSpotlight cards={cards} photos={photos} />
      ) : wall.layout === "list" ? (
        <WallList cards={cards} photos={photos} />
      ) : wall.layout === "carousel" ? (
        <WallCarousel label={`Testimonials for ${wall.projectName}`}>
          {cards.map((c) => (
            <WallCard key={c.id} card={c} photos={photos} dark={dark} />
          ))}
        </WallCarousel>
      ) : (
        <ul
          className="columns-1 gap-4 @min-[37rem]:columns-2 @min-[61rem]:columns-3"
          aria-label="Testimonials"
        >
          {cards.map((c) => (
            <li key={c.id} className="mb-4 break-inside-avoid">
              <WallCard card={c} photos={photos} dark={dark} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
