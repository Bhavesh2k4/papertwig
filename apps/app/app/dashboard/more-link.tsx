import type { PlanKey } from "@papertwig/core/plans";
import { cn } from "@papertwig/ui/lib/utils";
import Link from "next/link";
import { canUpgrade } from "@/lib/held-notice.ts";
import { SUPPORT_EMAIL } from "../site-footer";

const base =
  "rounded-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring";

/** What to do about a limit: the plans above this one, or on the largest, write to us. */
export function MoreLink({
  plan,
  label = "Upgrade",
  className,
}: {
  plan: PlanKey;
  label?: string;
  className?: string;
}) {
  return canUpgrade(plan) ? (
    <Link href="/dashboard/settings/plan" className={cn(base, className)}>
      {label}
    </Link>
  ) : (
    <a href={`mailto:${SUPPORT_EMAIL}?subject=Custom%20pricing`} className={cn(base, className)}>
      Contact us for custom pricing
    </a>
  );
}
