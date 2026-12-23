import type { PlanKey } from "@papertwig/core/plans";
import { Alert, AlertDescription } from "@papertwig/ui/components/alert";
import Link from "next/link";
import { canUpgrade, closedLine, type Held, heldLines } from "@/lib/held-notice.ts";

// Above a list the plan's limit keeps some of back (Phase 9 slice 5): how many, and when
// they show; `stopped`, that this closed the forms. Nothing when none are. Only the owner
// reaches the plans.
export function HeldNotice({
  held,
  stopped = false,
  plan,
  owner,
}: {
  held: Held;
  stopped?: boolean;
  plan: PlanKey;
  owner: boolean;
}) {
  const lines = [...heldLines(held, plan), ...(stopped ? [closedLine(plan)] : [])];
  if (lines.length === 0) return null;
  return (
    <Alert role="status">
      <AlertDescription className="[&_p:not(:last-child)]:mb-1.5">
        {lines.map((line, i) => (
          <p key={line}>
            {line}
            {owner && canUpgrade(plan) && i === lines.length - 1 ? (
              <>
                {" "}
                <Link
                  href="/dashboard/settings/plan"
                  className="rounded-sm font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  See plans
                </Link>
              </>
            ) : null}
          </p>
        ))}
      </AlertDescription>
    </Alert>
  );
}
