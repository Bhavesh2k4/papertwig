import type { BillingInterval, PlanChoice } from "@papertwig/core/billing";
import {
  FEATURE_NAMES,
  PAID_FEATURES,
  PLANS,
  type Plan,
  type PlanKey,
} from "@papertwig/core/plans";

// The plans compared, on Settings › Plan and usage and the public /pricing page: every number
// comes from plans.ts (AGENTS.md), so changing a price or limit there changes both pages. No
// Zod or server code here: the picker is a client component.

export const PLAN_ORDER: readonly PlanKey[] = ["free", "starter", "pro"];

/** A subscriber's plan and interval in words: "Pro, billed yearly". */
export function choiceName(choice: PlanChoice): string {
  return `${PLANS[choice.plan].name}, billed ${choice.interval}`;
}

const number = new Intl.NumberFormat("en-US");
const MB = 1024 * 1024;
const GB = 1024 * MB;

function dollars(cents: number): string {
  const whole = cents % 100 === 0;
  return `$${(cents / 100).toFixed(whole ? 0 : 2)}`;
}

function size(bytes: number): string {
  return bytes >= GB ? `${number.format(bytes / GB)} GB` : `${number.format(bytes / MB)} MB`;
}

const count = (n: number) => (n === 0 ? "None" : number.format(n));

export type Price = { amount: string; per: string; note: string | null };

/** "$84 a year", "$7 a month, billed yearly"; Free is "$0" either way. */
export function priceOf(plan: Plan, interval: BillingInterval): Price {
  if (plan.price.monthly === 0) return { amount: "$0", per: "forever", note: null };
  if (interval === "monthly") {
    return { amount: dollars(plan.price.monthly), per: "a month", note: null };
  }
  return {
    amount: dollars(plan.price.yearly),
    per: "a year",
    note: `${dollars(Math.round(plan.price.yearly / 12))} a month, billed yearly`,
  };
}

export type Line = { label: string; value: string; included: boolean };

/** The rows every plan card shows, in the same order, so they can be compared. */
export function linesOf(plan: Plan): Line[] {
  const l = plan.limits;
  const paid = plan.features.length > 0;
  return [
    { label: "Projects", value: count(l.projects), included: true },
    { label: "Responses a month", value: count(l.responses), included: true },
    { label: "Page and widget views a month", value: count(l.views), included: true },
    {
      label: "Emails a month",
      value: paid ? count(l.emails) : `${count(l.emails)}, for verification only`,
      included: true,
    },
    { label: "Testimonials", value: count(l.testimonials), included: true },
    {
      label: "Custom domains",
      value: plan.extraDomainPrice
        ? `${count(l.customDomains)}, then ${dollars(plan.extraDomainPrice.monthly)} a month or ${dollars(plan.extraDomainPrice.yearly)} a year each`
        : count(l.customDomains),
      included: l.customDomains > 0,
    },
    { label: "Webhooks", value: count(l.webhooks), included: l.webhooks > 0 },
    { label: "File storage", value: size(l.storageBytes), included: true },
    { label: "Largest file", value: size(l.fileBytes), included: true },
    {
      label: "“Made with papertwig” badge",
      value: plan.badgeRemovable ? "Removable" : "Always shown",
      included: plan.badgeRemovable,
    },
    ...PAID_FEATURES.map((feature) => {
      const has = plan.features.includes(feature);
      return {
        label: FEATURE_NAMES[feature],
        value: has ? "Included" : "Not included",
        included: has,
      };
    }),
  ];
}
