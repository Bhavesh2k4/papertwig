import { PLATFORM_NAMES, type SocialPlatform } from "@papertwig/core/testimonial-post";
import { cn } from "cn";
import { BadgeCheckIcon } from "lucide-react";

/**
 * "Verified" on a post we read from its platform and check daily (Phase 10). Never on one
 * the owner typed. It stands beside the link to the original, not beside the person's name:
 * it vouches for the post, not the account.
 */
export function VerifiedMark({
  platform,
  className,
}: {
  platform: SocialPlatform;
  className?: string;
}) {
  return (
    <span
      className={cn("inline-flex items-center gap-1 font-medium text-foreground", className)}
      title={`Taken from the original post on ${PLATFORM_NAMES[platform]} and checked daily`}
    >
      <BadgeCheckIcon aria-hidden className="size-3.5" />
      Verified
    </span>
  );
}
