import { postCard } from "@papertwig/core/post-card";
import { initialsOf } from "@papertwig/core/testimonial";
import { PLATFORM_NAMES } from "@papertwig/core/testimonial-post";
import type { WallCard as Card } from "@papertwig/core/testimonial-wall";
import { PlatformMark } from "@papertwig/ui/platform-mark";
import { EmailMark, PurchaseMark, VerifiedMark } from "@papertwig/ui/verified-mark";
import { cn } from "cn";
import { ArrowUpRightIcon, StarIcon } from "lucide-react";
import { PostFrame } from "./post-frame";
import { WallVideo } from "./wall-video";

// One testimonial on a wall (Phase 8 slice 7): the words, the stars (none for a social
// post), the person's photo or initials, name and role or handle. A post adds its
// platform's mark (none for LinkedIn), "Verified" when we read it there (Phase 10), and
// "View on <platform>", a link that opens the post; the wall never requests it. Plain text only: nothing in a testimonial is read as markup.
// Slice 8: a video comes first, as a panel that loads its player only when played.
// Phase 10: the platform's own card takes the place of a post on X, Threads, Reddit or
// LinkedIn (post-frame.tsx).

const day = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

type Props = {
  card: Card;
  /** Where the photos are, by testimonial id. */
  photos: string;
  /** Whether the wall's paper is dark, for a platform's card. */
  dark: boolean;
  className?: string;
};

export function WallCard({ dark, className = "", ...props }: Props) {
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

function OurCard({ card, photos, className = "" }: Omit<Props, "dark">) {
  const by = card.role ?? card.handle?.replace(/^@?/, "@");
  return (
    <figure
      className={`grid content-start gap-4 rounded-xl border border-border bg-card p-5 text-card-foreground ${className}`}
      data-testid="wall-card"
    >
      {card.video ? <WallVideo video={card.video} name={card.name} /> : null}
      {card.rating !== null ? <Stars rating={card.rating} /> : null}
      <blockquote className="text-[0.9375rem] leading-relaxed break-words whitespace-pre-line">
        {card.text}
      </blockquote>
      <figcaption className="flex min-w-0 items-center gap-3">
        {card.avatar ? (
          <img
            src={`${photos}/${card.id}`}
            alt=""
            width={40}
            height={40}
            loading="lazy"
            decoding="async"
            className="size-10 shrink-0 rounded-full bg-muted object-cover"
          />
        ) : (
          <span
            aria-hidden
            className="grid size-10 shrink-0 place-items-center rounded-full bg-muted text-sm font-medium"
          >
            {initialsOf(card.name)}
          </span>
        )}
        <span className="grid min-w-0">
          <span className="truncate font-medium">{card.name}</span>
          {by ? <span className="truncate text-sm text-muted-foreground">{by}</span> : null}
        </span>
      </figcaption>
      {card.purchased || card.emailProved ? (
        <p className="border-t border-divider pt-3 text-sm">
          {card.purchased ? <PurchaseMark /> : <EmailMark />}
        </p>
      ) : null}
      {card.post ? <PostLink post={card.post} /> : null}
    </figure>
  );
}

function Stars({ rating }: { rating: number }) {
  return (
    <p className="flex gap-0.5 text-button-ink">
      <span className="sr-only">Rated {rating} out of 5</span>
      {[1, 2, 3, 4, 5].map((n) => (
        <StarIcon
          key={n}
          aria-hidden
          className={n <= rating ? "size-4 fill-current" : "size-4 opacity-30"}
        />
      ))}
    </p>
  );
}

type Post = NonNullable<Card["post"]>;

function PostLink({ post }: { post: Post }) {
  return (
    <p className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-divider pt-3 text-sm text-muted-foreground">
      <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="inline-flex items-center gap-1.5">
          <PlatformMark platform={post.platform} />
          <time dateTime={post.postedOn}>{day.format(new Date(`${post.postedOn}T00:00:00Z`))}</time>
        </span>
        {post.verified ? <VerifiedMark platform={post.platform} /> : null}
      </span>
      <ViewOn post={post} className="inline-flex font-medium text-foreground" />
    </p>
  );
}

function ViewOn({ post, className }: { post: Post; className: string }) {
  return (
    <a
      href={post.url}
      target="_blank"
      rel="nofollow noopener noreferrer ugc"
      className={cn(
        "flex min-h-11 items-center gap-0.5 rounded-sm underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring",
        className,
      )}
    >
      View on {PLATFORM_NAMES[post.platform]}
      <ArrowUpRightIcon aria-hidden className="size-3.5" />
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}
