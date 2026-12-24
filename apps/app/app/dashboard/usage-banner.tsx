import type { PlanKey } from "@papertwig/core/plans";
import type { NoticeLevel } from "@papertwig/core/usage-notice";
import Link from "next/link";
import { extraBanner } from "@/lib/held-notice.ts";
import { MoreLink } from "./more-link";

// Views past 80% or 100% of the month's (Phase 6 slice 4b; DECISIONS 2026-12-17), across the
// top of every dashboard page but the builder. Pages are never blocked, so it says so. And
// the account's responses past the month's, with whether they closed its forms (Phase 9
// slice 5).

const number = new Intl.NumberFormat("en-GB");

export function UsageBanner({
  level,
  used,
  limit,
  owner,
}: {
  level: NoticeLevel;
  used: number;
  limit: number;
  /** Only the owner reaches the plans (Phase 6b slice 3a). */
  owner: boolean;
}) {
  const counts = `${number.format(used)} of ${number.format(limit)}`;
  return (
    <Banner
      link={
        owner ? (
          <Link
            href="/dashboard/settings/plan"
            className="rounded-sm font-medium underline underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            See plans
          </Link>
        ) : null
      }
    >
      {level === 100
        ? `You’re past this month’s page views (${counts}). Your pages keep working; nothing is blocked.`
        : `You’ve used ${Math.floor((used / limit) * 100)}% of this month’s page views (${counts}). Pages keep working past the limit.`}
    </Banner>
  );
}

export function ExtraBanner({
  extra,
  stopped,
  plan,
  owner,
}: {
  extra: number;
  stopped: boolean;
  plan: PlanKey;
  owner: boolean;
}) {
  const text = extraBanner(extra, stopped, plan);
  if (!text) return null;
  return <Banner link={owner ? <MoreLink plan={plan} /> : null}>{text}</Banner>;
}

function Banner({ link, children }: { link: React.ReactNode; children: React.ReactNode }) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-border bg-muted px-4 py-2 text-sm sm:px-6"
    >
      <p>{children}</p>
      {link}
    </div>
  );
}
