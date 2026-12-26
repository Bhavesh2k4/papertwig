import { initialsOf } from "@papertwig/core/testimonial";
import { PLATFORM_NAMES } from "@papertwig/core/testimonial-post";
import type { WallCard } from "@papertwig/core/testimonial-wall";
import { PlatformMark } from "@papertwig/ui/platform-mark";
import { EmailMark, PurchaseMark, VerifiedMark } from "@papertwig/ui/verified-mark";
import { cn } from "cn";
import { ArrowUpRightIcon, StarIcon } from "lucide-react";

// What a testimonial is made of, on every wall: the stars, the person, and the marks and
// links below. Plain text only: nothing in a testimonial is read as markup.

const day = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function Stars({ rating }: { rating: number }) {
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

/** Their photo (at `<photos>/<id>`) or initials, name, and role or handle. */
export function Person({ card, photos }: { card: WallCard; photos: string }) {
  const by = card.role ?? card.handle?.replace(/^@?/, "@");
  return (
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
      <span className="grid min-w-0 text-left">
        <span className="truncate font-medium">{card.name}</span>
        {by ? <span className="truncate text-sm text-muted-foreground">{by}</span> : null}
      </span>
    </figcaption>
  );
}

/** "Verified purchase" or "Verified email", and a post's platform, date, mark and link. */
export function Proof({ card, className }: { card: WallCard; className?: string }) {
  const { post } = card;
  return (
    <>
      {card.purchased || card.emailProved ? (
        <p className={cn("text-sm", className)}>
          {card.purchased ? <PurchaseMark /> : <EmailMark />}
        </p>
      ) : null}
      {post ? (
        <p
          className={cn(
            "flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-sm text-muted-foreground",
            className,
          )}
        >
          <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="inline-flex items-center gap-1.5">
              <PlatformMark platform={post.platform} />
              <time dateTime={post.postedOn}>
                {day.format(new Date(`${post.postedOn}T00:00:00Z`))}
              </time>
            </span>
            {post.verified ? <VerifiedMark platform={post.platform} /> : null}
          </span>
          <ViewOn post={post} className="inline-flex font-medium text-foreground" />
        </p>
      ) : null}
    </>
  );
}

export function ViewOn({
  post,
  className,
}: {
  post: NonNullable<WallCard["post"]>;
  className: string;
}) {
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
