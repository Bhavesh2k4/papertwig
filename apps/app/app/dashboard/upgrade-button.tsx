import { buttonVariants } from "@papertwig/ui/components/button";
import { cn } from "@papertwig/ui/lib/utils";
import Link from "next/link";

// "Upgrade" goes to Settings › Plan and usage, where the plans are compared and checkout
// starts (Phase 6 slice 1). It replaces the "Paid plans are coming soon" placeholder of
// 2026-12-15; while billing is off, that page says so.
export function UpgradeButton({
  className,
  variant = "button",
  onClick,
}: {
  className?: string;
  /** The sidebar closes itself on phones (only from client components). */
  onClick?: () => void;
  /** "link": a green word in a line of text (the sidebar's usage meter). */
  variant?: "button" | "link";
}) {
  return (
    <Link
      href="/dashboard/settings/plan"
      onClick={onClick}
      className={
        variant === "link"
          ? cn(
              "rounded-sm font-semibold text-success underline-offset-2 outline-hidden hover:underline focus-visible:ring-2 focus-visible:ring-ring",
              className,
            )
          : buttonVariants({ size: "sm", className })
      }
    >
      Upgrade
    </Link>
  );
}
