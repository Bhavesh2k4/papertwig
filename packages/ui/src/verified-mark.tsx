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

/**
 * "Verified email" on a testimonial whose writer proved their email address is theirs, with a
 * code or their own invite's link. It says nothing of a purchase; that mark takes its place.
 */
export function EmailMark({ className }: { className?: string }) {
  return (
    <span
      className={cn("inline-flex items-center gap-1 font-medium text-foreground", className)}
      title="They confirmed their email address"
    >
      <BadgeCheckIcon aria-hidden className="size-3.5" />
      Verified email
    </span>
  );
}

/**
 * "Verified purchase" on a testimonial whose writer proved the email they paid with is theirs,
 * and whose payment the project's own provider still has (core purchase.ts).
 */
export function PurchaseMark({ className }: { className?: string }) {
  return (
    <span
      className={cn("inline-flex items-center gap-1 font-medium text-foreground", className)}
      title="They paid for this. Checked daily with the business’s payment provider"
    >
      <BadgeCheckIcon aria-hidden className="size-3.5" />
      Verified purchase
    </span>
  );
}
