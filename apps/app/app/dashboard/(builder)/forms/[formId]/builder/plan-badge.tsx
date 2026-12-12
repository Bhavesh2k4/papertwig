import { lowestPlanWith, type PaidFeature } from "@papertwig/core/plans";
import { Badge } from "@papertwig/ui/components/badge";

/** Marks a setting a paid plan unlocks, with the lowest plan that has it ("Starter"). */
export function PlanBadge({ feature }: { feature: PaidFeature }) {
  return <Badge variant="highlight">{lowestPlanWith(feature).name}</Badge>;
}

/** Marks a setting that arrives in a later phase. */
export function SoonBadge() {
  return <Badge variant="secondary">Coming soon</Badge>;
}
