"use client";

import type { BillingInterval } from "@papertwig/core/billing";
import { PLANS, type PlanKey } from "@papertwig/core/plans";
import { Badge } from "@papertwig/ui/components/badge";
import { Button } from "@papertwig/ui/components/button";
import { cn } from "@papertwig/ui/lib/utils";
import { Check, Minus } from "lucide-react";
import { useActionState, useEffect, useState } from "react";
import { FormError } from "../../../form-error";
import { startCheckoutAction } from "./actions";
import { IDLE } from "./billing-state";
import { linesOf, PLAN_ORDER, priceOf } from "./compare";

// Free, Starter and Pro side by side (stacked on phones), Annual chosen first. The current
// plan is marked, plans below it are greyed, plans above it have Upgrade. One form: the
// interval radios and the plan of the Upgrade button pressed are all that is sent.

const RANK: Readonly<Record<PlanKey, number>> = { free: 0, starter: 1, pro: 2 };

function IntervalSwitch({
  value,
  onChange,
}: {
  value: BillingInterval;
  onChange: (value: BillingInterval) => void;
}) {
  const options: { value: BillingInterval; label: string }[] = [
    { value: "monthly", label: "Monthly" },
    { value: "yearly", label: "Annual" },
  ];
  return (
    <fieldset className="inline-flex w-fit rounded-lg border border-border bg-card p-0.5">
      <legend className="sr-only">Billing period</legend>
      {options.map((option) => (
        <label
          key={option.value}
          className="cursor-pointer rounded-md px-3 py-1.5 text-[0.8125rem] font-semibold text-muted-foreground has-checked:bg-muted has-checked:text-foreground has-focus-visible:ring-2 has-focus-visible:ring-ring"
        >
          <input
            type="radio"
            name="interval"
            value={option.value}
            checked={value === option.value}
            onChange={() => onChange(option.value)}
            className="sr-only"
          />
          {option.label}
        </label>
      ))}
    </fieldset>
  );
}

function PlanCard({
  planKey,
  current,
  interval,
  billingOn,
  busy,
  opening,
  onChoose,
}: {
  planKey: PlanKey;
  current: PlanKey;
  interval: BillingInterval;
  billingOn: boolean;
  /** A checkout is being opened (for any plan). */
  busy: boolean;
  /** It is this plan's. */
  opening: boolean;
  onChoose: () => void;
}) {
  const plan = PLANS[planKey];
  const price = priceOf(plan, interval);
  const isCurrent = planKey === current;
  const below = RANK[planKey] < RANK[current];
  const headingId = `plan-${planKey}`;
  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        "grid content-start gap-4 rounded-xl border p-4",
        isCurrent
          ? "border-foreground bg-card"
          : below
            ? "border-border bg-muted"
            : "border-border bg-card",
      )}
    >
      <div className="flex min-h-6 items-center justify-between gap-2">
        <h3 id={headingId} className="text-base font-semibold">
          {plan.name}
        </h3>
        {isCurrent ? <Badge variant="secondary">Current plan</Badge> : null}
      </div>
      <div>
        <p className="flex items-baseline gap-1.5">
          <span className="text-2xl font-semibold tabular-nums">{price.amount}</span>
          <span className="text-sm text-muted-foreground">{price.per}</span>
        </p>
        <p className="min-h-5 text-[0.8125rem] text-muted-foreground">{price.note}</p>
      </div>
      {RANK[planKey] > RANK[current] ? (
        <Button
          type="submit"
          name="plan"
          value={planKey}
          disabled={!billingOn || busy}
          onClick={onChoose}
        >
          {opening ? "Opening checkout…" : `Upgrade to ${plan.name}`}
        </Button>
      ) : null}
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
    </section>
  );
}

export function PlanPicker({ current, billingOn }: { current: PlanKey; billingOn: boolean }) {
  const [interval, setPeriod] = useState<BillingInterval>("yearly");
  const [chosen, setChosen] = useState<PlanKey | null>(null);
  const [state, action, pending] = useActionState(startCheckoutAction, IDLE);
  // The action checked that this is Dodo's checkout page.
  useEffect(() => {
    if (state.status === "go") window.location.assign(state.url);
  }, [state]);
  const going = pending || state.status === "go";
  return (
    <form action={action} className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <IntervalSwitch value={interval} onChange={setPeriod} />
        {billingOn ? null : (
          <p className="text-[0.8125rem] text-muted-foreground">
            Paid plans aren’t on sale yet. Nothing is charged.
          </p>
        )}
      </div>
      <FormError message={state.status === "error" ? state.message : undefined} />
      <div className="grid gap-4 md:grid-cols-3">
        {PLAN_ORDER.map((key) => (
          <PlanCard
            key={key}
            planKey={key}
            current={current}
            interval={interval}
            billingOn={billingOn}
            busy={going}
            opening={going && chosen === key}
            onChoose={() => setChosen(key)}
          />
        ))}
      </div>
    </form>
  );
}
