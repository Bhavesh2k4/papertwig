import type { TestimonialSource } from "@papertwig/core/testimonial";
import { PLATFORM_NAMES, type PostGone } from "@papertwig/core/testimonial-post";
import { VIDEO_PROVIDER_NAMES, type Video, videoPageUrl } from "@papertwig/core/testimonial-video";
import type { OwnerTestimonial } from "@papertwig/db/testimonial";
import { buttonVariants } from "@papertwig/ui/components/button";
import { EmailMark, PurchaseMark, VerifiedMark } from "@papertwig/ui/verified-mark";
import { ArrowUpRightIcon, PlayIcon } from "lucide-react";
import { LocalTime } from "../../../../local-time";

const NEW_TAB = { target: "_blank", rel: "nofollow noopener noreferrer ugc" } as const;
const SOURCE: Record<TestimonialSource, string | null> = {
  form: null,
  manual: "Added by hand",
  import: "Imported",
  response: "From a form response",
  social: null,
};
const GONE: Record<PostGone, (on: string) => string> = {
  deleted: (on) => `No longer on ${on}, so it’s on no wall.`,
  changed: () => "Changed by its author, so it’s on no wall.",
  hidden: () => "Its author no longer shows it to everyone, so it’s on no wall.",
};
/** "20 Dec", with the year when it is not this one: a day, the same in every time zone. */
export function postedDay(on: string): string {
  const thisYear = on.startsWith(`${new Date().getUTCFullYear()}-`);
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    ...(thisYear ? {} : { year: "numeric" }),
    timeZone: "UTC",
  }).format(new Date(`${on}T00:00:00Z`));
}

/**
 * Where it came from and when. A social post: a link to it (in a new tab; the app never
 * requests it) and the day it was posted. Others: how it was added, and the day it came in.
 */
export function Source({ t }: { t: OwnerTestimonial }) {
  if (t.post) {
    const name = PLATFORM_NAMES[t.post.platform];
    return (
      <>
        <a
          href={t.post.url}
          {...NEW_TAB}
          className="inline-flex items-center gap-0.5 font-medium text-foreground underline underline-offset-4"
        >
          View on {name}
          <ArrowUpRightIcon aria-hidden className="size-3.5" />
          <span className="sr-only">(opens in a new tab)</span>
        </a>
        <time dateTime={t.post.postedOn}>{postedDay(t.post.postedOn)}</time>
        {t.post.verified && !t.post.gone ? <VerifiedMark platform={t.post.platform} /> : null}
      </>
    );
  }
  return (
    <>
      {SOURCE[t.source] ? <span>{SOURCE[t.source]}</span> : null}
      <LocalTime at={t.createdAt} show="day" />
    </>
  );
}

/** The email they proved is theirs (Phase 10), for the owner only, and any payment found for it. */
export function Buyer({ t }: { t: OwnerTestimonial }) {
  if (!t.buyer) return null;
  const { email, purchase } = t.buyer;
  return (
    <>
      {purchase === "paid" ? <PurchaseMark /> : <EmailMark />}
      {purchase === "refunded" ? <span>Refunded or disputed</span> : null}
      {purchase === "none" ? <span>No payment found</span> : null}
      <span className="break-all">{email}</span>
    </>
  );
}

/** Why a Verified post came off the walls (Phase 10), or nothing. */
export function Gone({ t }: { t: OwnerTestimonial }) {
  return t.post?.gone ? (
    <p className="text-[0.8125rem] font-medium text-destructive">
      {GONE[t.post.gone](PLATFORM_NAMES[t.post.platform])}
    </p>
  ) : null;
}

/**
 * A testimonial's video (slice 8), for the owner to watch before approving: a link to its
 * page on YouTube or Loom, in a new tab. The dashboard frames no player.
 */
export function VideoSource({ video }: { video: Video }) {
  return (
    <a
      href={videoPageUrl(video)}
      {...NEW_TAB}
      className={buttonVariants({
        variant: "outline",
        size: "sm",
        className: "justify-self-start",
      })}
    >
      <PlayIcon aria-hidden />
      Watch on {VIDEO_PROVIDER_NAMES[video.provider]}
      <span className="sr-only">(opens in a new tab)</span>
    </a>
  );
}
