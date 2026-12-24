import { PLANS } from "@papertwig/core/plans";
import { buttonVariants } from "@papertwig/ui/components/button";
import type { Metadata } from "next";
import Link from "next/link";
import { PLAN_ORDER, priceOf } from "@/lib/plan-compare.ts";
import { PlanExtras, PlanLines } from "../../plan-lines";
import { Inline } from "../legal";

// The public price list (Phase 6 slice 3): Dodo Payments' review wants prices and billing
// periods on the live site. Every number comes from plans.ts, like the Plan page's. Phase 12
// designs the real pricing page.
export const metadata: Metadata = { title: "Pricing" };

export default function Pricing() {
  return (
    <main className="mx-auto grid max-w-5xl gap-8 px-6 pt-6 pb-16">
      <header className="grid gap-2">
        <h1 className="text-3xl font-semibold">Pricing</h1>
        <p className="text-muted-foreground">
          One plan covers all three tools: forms and waitlists, feedback, and testimonials.
        </p>
      </header>
      <div className="grid gap-4 md:grid-cols-3">
        {PLAN_ORDER.map((key) => {
          const plan = PLANS[key];
          const monthly = priceOf(plan, "monthly");
          const yearly = priceOf(plan, "yearly");
          const free = plan.price.monthly === 0;
          return (
            <section
              key={key}
              aria-labelledby={`price-${key}`}
              className="grid content-start gap-4 rounded-xl border border-border bg-card p-4"
            >
              <h2 id={`price-${key}`} className="text-base font-semibold">
                {plan.name}
              </h2>
              <div>
                <p className="flex items-baseline gap-1.5">
                  <span className="text-2xl font-semibold tabular-nums">{monthly.amount}</span>
                  <span className="text-sm text-muted-foreground">{monthly.per}</span>
                </p>
                <p className="min-h-5 text-[0.8125rem] text-muted-foreground">
                  {free ? null : `or ${yearly.amount} ${yearly.per} (${yearly.note})`}
                </p>
              </div>
              <PlanLines plan={plan} />
            </section>
          );
        })}
      </div>
      <PlanExtras />
      <div className="grid gap-2 text-sm text-muted-foreground">
        <p>
          Prices are in US dollars. Sales tax or VAT is added at checkout where it applies. Paid
          plans renew each month or year until you cancel.
        </p>
        <p>
          Payments are processed by Dodo Payments, our merchant of record. See our{" "}
          <Inline href="/refunds">refund and cancellation policy</Inline>.
        </p>
      </div>
      <p>
        <Link href="/sign-in" className={buttonVariants()}>
          Start free
        </Link>
      </p>
    </main>
  );
}
