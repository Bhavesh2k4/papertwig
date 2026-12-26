import { postCard } from "@papertwig/core/post-card";
import { PLATFORM_NAMES } from "@papertwig/core/testimonial-post";
import type { WallCard as Card } from "@papertwig/core/testimonial-wall";
import { cn } from "cn";
import { Person, Proof, Stars, ViewOn } from "./card-parts";
import { PostFrame } from "./post-frame";
import { WallVideo } from "./wall-video";

// One testimonial on a wall (Phase 8 slice 7): the words, the stars (none for a social
// post), the person's photo or initials, name and role or handle. A post adds its
// platform's mark (none for LinkedIn), "Verified" when we read it there (Phase 10), and
// "View on <platform>", a link that opens the post; the wall never requests it.
// Slice 8: a video comes first, as a panel that loads its player only when played.
// Phase 10: the platform's own card takes the place of a post on X, Threads, Reddit or
// LinkedIn (post-frame.tsx), except where every card must line up (Rows, Spotlight, List).

type Props = {
  card: Card;
  /** Where the photos are, by testimonial id. */
  photos: string;
  className?: string;
};

export function WallCard({
  dark,
  className,
  ...props
}: Props & {
  /** Whether the wall's paper is dark, for a platform's card. */
  dark: boolean;
}) {
  const { name, post } = props.card;
  const card = post ? postCard(post, dark) : null;
  if (!post || !card) return <OurCard {...props} className={className} />;
  return (
    <PostFrame
      card={card}
      title={`${name}'s post on ${PLATFORM_NAMES[post.platform]}`}
      link={<ViewOn post={post} className="ml-auto w-fit text-sm text-muted-foreground" />}
      className={className}
    >
      <OurCard {...props} />
    </PostFrame>
  );
}

/** Our own card, for any testimonial. `wordsClassName` changes how its words look. */
export function OurCard({
  card,
  photos,
  className,
  wordsClassName,
}: Props & { wordsClassName?: string }) {
  return (
    <figure
      className={cn(
        "grid content-start gap-4 rounded-xl border border-border bg-card p-5 text-card-foreground",
        className,
      )}
      data-testid="wall-card"
    >
      {card.video ? <WallVideo video={card.video} name={card.name} /> : null}
      {card.rating !== null ? <Stars rating={card.rating} /> : null}
      <blockquote
        className={cn(
          "text-[0.9375rem] leading-relaxed break-words whitespace-pre-line",
          wordsClassName,
        )}
      >
        {card.text}
      </blockquote>
      <Person card={card} photos={photos} />
      <Proof card={card} className="border-t border-divider pt-3" />
    </figure>
  );
}

/** Our card as tall as its neighbours: its words take the room, so the people line up. */
export const EVEN_CARD = { className: "flex h-full flex-col", wordsClassName: "flex-1" };
