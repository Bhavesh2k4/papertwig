import { activeUpgrade, BILLING_ERRORS, type BillingProvider } from "@papertwig/core/billing";
import { maxExtraDomains } from "@papertwig/core/custom-domain";
import { PLANS } from "@papertwig/core/plans";
import type { SubscriptionDetails } from "@papertwig/db/billing";
import { z } from "zod";
import {
  extraDomainCount,
  fail,
  keepCurrentPlan,
  longDate,
  type ManageDeps,
  type ManageResult,
  money,
  owned,
  refused,
  sameChoice,
} from "./manage.ts";

// Extra custom domains on Pro (Phase 6 slice 6; owner, 2026-12-16): an add-on on the same
// subscription, at $3 a month or $25 a year, following the plan's interval. The person
// picks how many they want (owner, 2026-12-17). More now: monthly is free until the renewal,
// yearly charges the rest of the year and counts once paid. Fewer waits for the renewal,
// so every domain paid for keeps working until then. The person and subscription come from
// the session; the form sends only the number wanted.

export type ExtrasDeps = ManageDeps & { sellsExtras: boolean };

export type ExtrasPreview =
  | { ok: true; kind: "free"; more: number; until: Date; price: string }
  | { ok: true; kind: "now"; more: number; amount: string; price: string }
  | { ok: true; kind: "fewer"; fewer: number; at: Date | null }
  | { ok: true; kind: "keep"; count: number }
  | { ok: false; message: string };

const MAX = maxExtraDomains(PLANS.pro.limits);

export const EXTRA_ERRORS = {
  notPro: "Extra custom domains come with Pro.",
  off: "Extra custom domains aren’t on sale yet. Nothing was charged.",
  ending: "Your plan is set to end. Keep it first, then change your extra domains.",
  switching:
    "A switch is waiting for the end of this period. Keep your current plan first, then change your extra domains.",
  dropping:
    "Fewer extra domains are set for your renewal. Keep them first, then add more. Nothing was charged.",
  bad: "Choose a whole number of extra domains.",
  same: "That’s the number you already have. Nothing was changed.",
  full: `Pro has room for ${PLANS.pro.limits.projects} custom domains, one per project: at most ${MAX} extra. Nothing was charged.`,
} as const;

// A number from the preview, or the form's digits. Not coerce: "" and null would read as 0.
const Target = z.union([
  z.number().int().min(0),
  z
    .string()
    .regex(/^\d{1,3}$/)
    .transform(Number),
]);

type Found = { provider: BillingProvider; sub: SubscriptionDetails; price: string };

/** What a change to `target` extras is, once it is allowed. */
type Plan =
  | { kind: "more"; found: Found; target: number }
  | { kind: "fewer"; found: Found; target: number }
  | { kind: "keep"; found: Found };

async function checked(
  deps: ExtrasDeps,
): Promise<{ ok: true; value: Found } | { ok: false; message: string }> {
  const found = await owned(deps);
  if (!found.ok) return found;
  const { sub } = found;
  const prices = PLANS.pro.extraDomainPrice;
  if (!deps.sellsExtras || !prices) return fail(EXTRA_ERRORS.off);
  if (sub.current?.plan !== "pro") return fail(EXTRA_ERRORS.notPro);
  if (sub.cancelAtPeriodEnd) return fail(EXTRA_ERRORS.ending);
  if (activeUpgrade(sub.entitlement, deps.now())) return fail(BILLING_ERRORS.waiting);
  const interval = sub.current.interval;
  const price = `${money(prices[interval], "USD")} a ${interval === "yearly" ? "year" : "month"}`;
  return { ok: true, value: { provider: found.provider, sub, price } };
}

/**
 * Checks a change to `raw` extras. More than today: now, with room for them and nothing
 * waiting for the renewal. Fewer: from the renewal, replacing fewer already waiting. Today's
 * number while fewer wait: keep them all.
 */
async function planned(
  deps: ExtrasDeps,
  raw: unknown,
): Promise<{ ok: true; value: Plan } | { ok: false; message: string }> {
  const parsed = Target.safeParse(raw);
  if (!parsed.success) return fail(EXTRA_ERRORS.bad);
  const target = parsed.data;
  if (target > MAX) return fail(EXTRA_ERRORS.full);
  const found = await checked(deps);
  if (!found.ok) return found;
  const { sub } = found.value;
  const waiting = sub.scheduledChange;
  if (waiting && !sameChoice(waiting, sub.current)) return fail(EXTRA_ERRORS.switching);
  if (target > sub.extraDomains) {
    if (waiting) return fail(EXTRA_ERRORS.dropping);
    return { ok: true, value: { kind: "more", found: found.value, target } };
  }
  if (target < sub.extraDomains) {
    if (waiting?.extraDomains === target) return fail(EXTRA_ERRORS.same);
    return { ok: true, value: { kind: "fewer", found: found.value, target } };
  }
  if (waiting) return { ok: true, value: { kind: "keep", found: found.value } };
  return fail(EXTRA_ERRORS.same);
}

/** What changing to `raw` extra domains costs, or when it applies. Changes nothing. */
export async function previewExtraDomains(deps: ExtrasDeps, raw: unknown): Promise<ExtrasPreview> {
  const plan = await planned(deps, raw);
  if (!plan.ok) return plan;
  const { provider, sub, price } = plan.value.found;
  if (plan.value.kind === "keep") return { ok: true, kind: "keep", count: sub.extraDomains };
  const { target } = plan.value;
  if (plan.value.kind === "fewer") {
    return { ok: true, kind: "fewer", fewer: sub.extraDomains - target, at: sub.currentPeriodEnd };
  }
  const more = target - sub.extraDomains;
  if (sub.current?.interval !== "yearly") {
    if (!sub.currentPeriodEnd) return fail(BILLING_ERRORS.unavailable);
    return { ok: true, kind: "free", more, until: sub.currentPeriodEnd, price };
  }
  const preview = await provider.previewExtraDomains(sub.providerSubscriptionId, target);
  if (!preview.ok) return refused(preview);
  return { ok: true, kind: "now", more, amount: money(preview.amount, preview.currency), price };
}

/** Changes the extra domains to `raw`: more now, fewer from the renewal. */
export async function setExtraDomainCount(deps: ExtrasDeps, raw: unknown): Promise<ManageResult> {
  const plan = await planned(deps, raw);
  if (!plan.ok) return plan;
  if (plan.value.kind === "keep") return keepCurrentPlan(deps);
  const { provider, sub } = plan.value.found;
  const { target } = plan.value;
  const when = plan.value.kind === "more" ? "now" : "period_end";
  const changed = await provider.setExtraDomains(sub.providerSubscriptionId, target, when);
  if (!changed.ok) return refused(changed);
  await deps.sync(provider, sub.providerSubscriptionId);
  if (when === "period_end") {
    const at = sub.currentPeriodEnd ? `on ${longDate(sub.currentPeriodEnd)}` : "at your renewal";
    return {
      ok: true,
      message: `You go to ${extraDomainCount(target)} ${at}. Until then, ${
        sub.extraDomains === 1 ? "yours keeps" : `all ${sub.extraDomains} keep`
      } working.`,
    };
  }
  const after = await deps.subscription();
  if ((after?.extraDomains ?? 0) >= target) {
    return { ok: true, message: `You now have ${extraDomainCount(target)}.` };
  }
  return {
    ok: true,
    message:
      "Your extra domains are added once the payment goes through. Indian cards and UPI can take up to 2 days.",
  };
}
