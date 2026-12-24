import type { PlanKey } from "@papertwig/core/plans";
import { Alert, AlertDescription } from "@papertwig/ui/components/alert";
import { canUpgrade, closedLine, type Held, heldLines } from "@/lib/held-notice.ts";
import { MoreLink } from "./more-link";

// Above a list the plan's limit keeps some of back (Phase 9 slice 5): how many, and when
// they show; `stopped`, that this closed the forms. On the largest plan the extra ones show,
// and this warns that they are over. Nothing when none are. Only the owner reaches the plans.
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
  // On the largest plan only more responses are something to write to us about.
  const link = owner && (canUpgrade(plan) || stopped || (held.over ?? 0) > 0);
  return (
    <Alert role="status">
      <AlertDescription className="[&_p:not(:last-child)]:mb-1.5">
        {lines.map((line, i) => (
          <p key={line}>
            {line}
            {link && i === lines.length - 1 ? (
              <>
                {" "}
                <MoreLink plan={plan} label="See plans" />
              </>
            ) : null}
          </p>
        ))}
      </AlertDescription>
    </Alert>
  );
}
