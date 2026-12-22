import { PLATFORM_NAMES } from "@papertwig/core/testimonial-post";
import { VIDEO_PROVIDER_NAMES, type Video, videoPageUrl } from "@papertwig/core/testimonial-video";
import type { OwnerTestimonial } from "@papertwig/db/testimonial";
import { PlatformMark } from "@papertwig/ui/platform-mark";
import { ArrowUpRightIcon, PlayIcon } from "lucide-react";

// Where a social post came from (Phase 8 slice 6): the platform's mark (none for
// LinkedIn), its name and the date posted, and a link to the post. The link opens the
// platform in a new tab; the app never requests it.

const day = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "UTC",
});

export function PostSource({ post }: { post: NonNullable<OwnerTestimonial["post"]> }) {
  const name = PLATFORM_NAMES[post.platform];
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
      <span className="inline-flex items-center gap-1.5">
        <PlatformMark platform={post.platform} />
        <span>
          Posted on {name},{" "}
          <time dateTime={post.postedOn}>{day.format(new Date(`${post.postedOn}T00:00:00Z`))}</time>
        </span>
      </span>
      <a
        href={post.url}
        target="_blank"
        rel="nofollow noopener noreferrer ugc"
        className="inline-flex items-center gap-0.5 font-medium text-foreground underline underline-offset-4"
      >
        View on {name}
        <ArrowUpRightIcon aria-hidden className="size-3.5" />
        <span className="sr-only">(opens in a new tab)</span>
      </a>
    </p>
  );
}

/**
 * A testimonial's video (slice 8), for the owner to watch before approving: a link to its
 * page on YouTube or Loom, in a new tab. The dashboard frames no player.
 */
export function VideoSource({ video }: { video: Video }) {
  return (
    <p className="text-sm">
      <a
        href={videoPageUrl(video)}
        target="_blank"
        rel="nofollow noopener noreferrer ugc"
        className="inline-flex items-center gap-1 font-medium text-foreground underline underline-offset-4"
      >
        <PlayIcon aria-hidden className="size-3.5" />
        Video on {VIDEO_PROVIDER_NAMES[video.provider]}
        <ArrowUpRightIcon aria-hidden className="size-3.5" />
        <span className="sr-only">(opens in a new tab)</span>
      </a>
    </p>
  );
}
