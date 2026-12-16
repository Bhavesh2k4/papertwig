import { activeUpgrade, BILLING_ERRORS, type BillingProvider } from "@papertwig/core/billing";
import { maxExtraDomains } from "@papertwig/core/custom-domain";
import { PLANS } from "@papertwig/core/plans";
import type { SubscriptionDetails } from "@papertwig/db/billing";
import {
  extraDomainCount,
  fail,
  longDate,
  type ManageDeps,
  type ManageResult,
  money,
  owned,
  refused,
  sameChoice,
} from "./manage.ts";

// Extra custom domains on Pro (Phase 6 slice 6; owner, 2026-12-16): an add-on on the same
// subscription, at $3 a month or $25 a year, following the plan's interval. One more now:
// monthly is free until the renewal, yearly charges the rest of the year and counts once
// paid. One fewer waits for the renewal, so every domain paid for keeps working until then.
// The person and subscription come from the session; the form sends nothing.

export type ExtrasDeps = ManageDeps & { sellsExtras: boolean };

export type ExtrasPreview =
  | { ok: true; kind: "free"; until: Date; price: string }
  | { ok: true; kind: "now"; amount: string; price: string }
  | { ok: false; message: string };

export const EXTRA_ERRORS = {
  notPro: "Extra custom domains come with Pro.",
  off: "Extra custom domains aren’t on sale yet. Nothing was charged.",
  ending: "Your plan is set to end. Keep it first, then change your extra domains.",
  switching:
    "A switch is waiting for the end of this period. Keep your current plan first, then change your extra domains.",
  dropping:
    "Fewer extra domains are set for your renewal. Keep them first, then add one. Nothing was charged.",
  none: "You have no extra domains to remove.",
  full: `Pro has room for ${PLANS.pro.limits.projects} custom domains, one per project, and you have them all. Nothing was charged.`,
} as const;

type Found = { provider: BillingProvider; sub: SubscriptionDetails; price: string };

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

/** Checks for one more: room for it, and nothing else waiting for the renewal. */
async function checkedAdd(deps: ExtrasDeps) {
  const found = await checked(deps);
  if (!found.ok) return found;
  if (found.value.sub.extraDomains >= maxExtraDomains(PLANS.pro.limits)) {
    return fail(EXTRA_ERRORS.full);
  }
  const waiting = found.value.sub.scheduledChange;
  if (waiting) {
    return fail(
      sameChoice(waiting, found.value.sub.current) ? EXTRA_ERRORS.dropping : EXTRA_ERRORS.switching,
    );
  }
  return found;
}

/** What one more extra domain costs now. Changes nothing. */
export async function previewExtraDomain(deps: ExtrasDeps): Promise<ExtrasPreview> {
  const found = await checkedAdd(deps);
  if (!found.ok) return found;
  const { provider, sub, price } = found.value;
  if (sub.current?.interval !== "yearly") {
    if (!sub.currentPeriodEnd) return fail(BILLING_ERRORS.unavailable);
    return { ok: true, kind: "free", until: sub.currentPeriodEnd, price };
  }
  const preview = await provider.previewExtraDomains(
    sub.providerSubscriptionId,
    sub.extraDomains + 1,
  );
  if (!preview.ok) return refused(preview);
  return { ok: true, kind: "now", amount: money(preview.amount, preview.currency), price };
}

export async function addExtraDomain(deps: ExtrasDeps): Promise<ManageResult> {
  const found = await checkedAdd(deps);
  if (!found.ok) return found;
  const { provider, sub } = found.value;
  const target = sub.extraDomains + 1;
  const changed = await provider.setExtraDomains(sub.providerSubscriptionId, target, "now");
  if (!changed.ok) return refused(changed);
  await deps.sync(provider, sub.providerSubscriptionId);
  const after = await deps.subscription();
  if ((after?.extraDomains ?? 0) >= target) {
    return { ok: true, message: `You now have ${extraDomainCount(target)}.` };
  }
  return {
    ok: true,
    message:
      "Your extra domain is added once the payment goes through. Indian cards and UPI can take up to 2 days.",
  };
}

/** One fewer from the renewal; until then every domain paid for keeps working. */
export async function removeExtraDomain(deps: ExtrasDeps): Promise<ManageResult> {
  const found = await checked(deps);
  if (!found.ok) return found;
  const { provider, sub } = found.value;
  const waiting = sub.scheduledChange;
  if (waiting && !sameChoice(waiting, sub.current)) return fail(EXTRA_ERRORS.switching);
  const from = waiting ? waiting.extraDomains : sub.extraDomains;
  if (from < 1) return fail(EXTRA_ERRORS.none);
  const target = from - 1;
  const changed = await provider.setExtraDomains(sub.providerSubscriptionId, target, "period_end");
  if (!changed.ok) return refused(changed);
  await deps.sync(provider, sub.providerSubscriptionId);
  const at = sub.currentPeriodEnd ? `on ${longDate(sub.currentPeriodEnd)}` : "at your renewal";
  return {
    ok: true,
    message: `You go to ${extraDomainCount(target)} ${at}. Until then, ${
      sub.extraDomains === 1 ? "yours keeps" : `all ${sub.extraDomains} keep`
    } working.`,
  };
}
