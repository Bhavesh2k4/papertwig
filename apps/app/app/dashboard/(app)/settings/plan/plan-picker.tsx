"use client";

import type { BillingInterval, PaidPlanKey } from "@papertwig/core/billing";
import { PLANS, type PlanKey } from "@papertwig/core/plans";
import { Badge } from "@papertwig/ui/components/badge";
import { Button } from "@papertwig/ui/components/button";
import { cn } from "@papertwig/ui/lib/utils";
import { type ReactNode, useActionState, useEffect, useState } from "react";
import { choiceName, PLAN_ORDER, priceOf } from "@/lib/plan-compare.ts";
import { PlanLines } from "../../../../plan-lines";
import { FormError } from "../../../form-error";
import { startCheckoutAction } from "./actions";
import { IDLE } from "./billing-state";
import { SwitchDialog } from "./subscription";

// Free, Starter and Pro side by side (stacked on phones). The current plan is marked.
// Without a subscription: Annual chosen first, Upgrade on plans above the current one, plans
// below greyed; one form sends the interval and the plan of the button pressed. With one
// (slice 4): the subscription's interval chosen first, and Switch on every other paid plan
// and interval, confirmed in a dialog; moving to Free is cancelling, in Manage billing.

const RANK: Readonly<Record<PlanKey, number>> = { free: 0, starter: 1, pro: 2 };

/** The owner's live subscription; `locked` says why it can't be switched now. */
export type Subscribed = {
  plan: PaidPlanKey;
  /** Null for a subscription saved before slice 4; the switch reads it again. */
  interval: BillingInterval | null;
  locked: string | null;
};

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
  muted,
  children,
}: {
  planKey: PlanKey;
  current: PlanKey;
  interval: BillingInterval;
  muted: boolean;
  /** The card's button, if any. */
  children?: ReactNode;
}) {
  const plan = PLANS[planKey];
  const price = priceOf(plan, interval);
  const headingId = `plan-${planKey}`;
  return (
    <section
      aria-labelledby={headingId}
      className={cn(
        "grid content-start gap-4 rounded-xl border p-4",
        planKey === current
          ? "border-foreground bg-card"
          : muted
            ? "border-border bg-muted"
            : "border-border bg-card",
      )}
    >
      <div className="flex min-h-6 items-center justify-between gap-2">
        <h3 id={headingId} className="text-base font-semibold">
          {plan.name}
        </h3>
        {planKey === current ? <Badge variant="secondary">Current plan</Badge> : null}
      </div>
      <div>
        <p className="flex items-baseline gap-1.5">
          <span className="text-2xl font-semibold tabular-nums">{price.amount}</span>
          <span className="text-sm text-muted-foreground">{price.per}</span>
        </p>
        <p className="min-h-5 text-[0.8125rem] text-muted-foreground">{price.note}</p>
      </div>
      {children}
      <PlanLines plan={plan} />
    </section>
  );
}

function CheckoutPicker({ current, billingOn }: { current: PlanKey; billingOn: boolean }) {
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
            muted={RANK[key] < RANK[current]}
          >
            {RANK[key] > RANK[current] ? (
              <Button
                type="submit"
                name="plan"
                value={key}
                disabled={!billingOn || going}
                onClick={() => setChosen(key)}
              >
                {going && chosen === key ? "Opening checkout…" : `Upgrade to ${PLANS[key].name}`}
              </Button>
            ) : null}
          </PlanCard>
        ))}
      </div>
    </form>
  );
}

function SwitchPicker({ current, subscribed }: { current: PlanKey; subscribed: Subscribed }) {
  const [interval, setPeriod] = useState<BillingInterval>(subscribed.interval ?? "yearly");
  const currentName = subscribed.interval
    ? choiceName({ plan: subscribed.plan, interval: subscribed.interval })
    : PLANS[subscribed.plan].name;
  return (
    <div className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <IntervalSwitch value={interval} onChange={setPeriod} />
        {subscribed.locked ? (
          <p className="text-[0.8125rem] text-muted-foreground">{subscribed.locked}</p>
        ) : null}
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {PLAN_ORDER.map((key) => (
          <PlanCard
            key={key}
            planKey={key}
            current={current}
            interval={interval}
            muted={key === "free"}
          >
            {key === "free" ? (
              <p className="text-[0.8125rem] text-muted-foreground">
                To move to Free, cancel in Manage billing. You keep your plan until the period ends.
              </p>
            ) : key === subscribed.plan && interval === subscribed.interval ? null : (
              <SwitchDialog
                label={
                  key !== subscribed.plan
                    ? `Switch to ${PLANS[key].name}`
                    : interval === "yearly"
                      ? "Switch to annual billing"
                      : "Switch to monthly billing"
                }
                current={currentName}
                target={{ plan: key, interval }}
                disabled={subscribed.locked !== null}
              />
            )}
          </PlanCard>
        ))}
      </div>
    </div>
  );
}

export function PlanPicker({
  current,
  billingOn,
  subscribed,
}: {
  current: PlanKey;
  billingOn: boolean;
  /** Set when the owner has a live subscription: switching, not checkout. */
  subscribed: Subscribed | null;
}) {
  // A subscriber is never offered a second checkout, even while billing is off.
  return subscribed ? (
    <SwitchPicker current={current} subscribed={subscribed} />
  ) : (
    <CheckoutPicker current={current} billingOn={billingOn} />
  );
}
