import type { BillingInterval, PlanChoice } from "@papertwig/core/billing";
import {
  type ExtraKind,
  extraPriceOf,
  type PaidFeature,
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

export function size(bytes: number): string {
  return bytes >= GB ? `${number.format(bytes / GB)} GB` : `${number.format(bytes / MB)} MB`;
}

export const count = (n: number) => (n === 0 ? "None" : number.format(n));

export type Price = { amount: string; per: string; note: string | null };

/** "$120 a year", "$10 a month, billed yearly"; Free is "$0" either way. */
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

/** Shown as one row: the badge, these form features and an AI's connection come together. */
const BRANDING: readonly PaidFeature[] = ["logo", "redirect", "previewImage", "favicon", "mcp"];

export type Line = { label: string; value: string; included: boolean };

/**
 * The rows every plan card shows, in the same order, so they can be compared; the owner's
 * list (2026-12-24). Everything else a plan limits or adds is on the fair use page
 * (fair-use.ts).
 */
export function linesOf(plan: Plan): Line[] {
  const l = plan.limits;
  const branding = plan.badgeRemovable && BRANDING.every((f) => plan.features.includes(f));
  const counted = (label: string, n: number) => ({ label, value: count(n), included: n > 0 });
  return [
    counted("Projects", l.projects),
    counted("Responses a month, signups included", l.responses),
    counted("Testimonials", l.testimonials),
    { label: "File storage", value: size(l.storageBytes), included: true },
    { label: "Largest file", value: size(l.fileBytes), included: true },
    counted("Teammates", l.invites),
    counted("Custom domains", l.customDomains),
    counted("Webhooks", l.webhooks),
    {
      label: "Remove badge, own branding (logo, button, redirect, share image, favicon), MCP",
      value: branding ? "Yes" : "No",
      included: branding,
    },
  ];
}

/** "Another teammate is $3 a month or $25 a year (Starter and Pro)." */
function extraLine(kind: ExtraKind, what: string): string {
  const sold = PLAN_ORDER.flatMap((key) => {
    const price = extraPriceOf(key, kind);
    return price ? [{ name: PLANS[key].name, price }] : [];
  });
  const [first] = sold;
  if (!first) return "";
  const on = sold.length === 1 ? `${first.name} only` : sold.map((s) => s.name).join(" and ");
  return `Another ${what} is ${dollars(first.price.monthly)} a month or ${dollars(first.price.yearly)} a year (${on}).`;
}

/** The line under the cards: what more of something costs. */
export const EXTRAS_LINE = [
  extraLine("seats", "teammate"),
  extraLine("domains", "custom domain"),
].join(" ");
