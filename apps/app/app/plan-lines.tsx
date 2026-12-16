import type { Plan } from "@papertwig/core/plans";
import { cn } from "@papertwig/ui/lib/utils";
import { Check, Minus } from "lucide-react";
import { linesOf } from "@/lib/plan-compare.ts";

/** What a plan includes, row by row in the same order for every plan, so cards compare. */
export function PlanLines({ plan }: { plan: Plan }) {
  return (
    <dl className="grid gap-2 text-[0.8125rem]">
      {linesOf(plan).map((line) => (
        <div key={line.label} className="flex items-start justify-between gap-3">
          <dt className="flex items-start gap-1.5">
            {line.included ? (
              <Check aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            ) : (
              <Minus aria-hidden className="mt-0.5 size-3.5 shrink-0 text-muted-foreground" />
            )}
            {line.label}
          </dt>
          <dd
            className={cn(
              "text-right tabular-nums",
              line.included ? "font-medium" : "text-muted-foreground",
            )}
          >
            {line.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}
