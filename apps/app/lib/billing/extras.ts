import {
  activeUpgrade,
  BILLING_ERRORS,
  type BillingProvider,
  EXTRA_FIELD,
} from "@papertwig/core/billing";
import { maxExtraDomains } from "@papertwig/core/custom-domain";
import { type ExtraKind, extraPriceOf, MAX_EXTRA_SEATS, PLANS } from "@papertwig/core/plans";
import type { SubscriptionDetails } from "@papertwig/db/billing";
import { z } from "zod";
import {
  extraCount,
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

// Extras sold per unit on the subscription, following the plan's interval: custom domains
// on Pro ($3 a month or $25 a year; Phase 6 slice 6) and seats on Starter and Pro ($10 a
// month or $100 a year; Phase 6b slice 4). The person picks how many they want (owner,
// 2026-12-17). More now: the rest of the period is charged and they count once paid;
// extra domains on monthly are free until the renewal instead. Fewer waits for the
// renewal, so every one paid for keeps working until then. The person and subscription
// come from the session; the form sends only the kind and the number wanted.

export type ExtrasDeps = ManageDeps & { sellsExtras: boolean };

export type ExtrasPreview =
  | { ok: true; kind: "free"; more: number; until: Date; price: string }
  | { ok: true; kind: "now"; more: number; amount: string; price: string; period: string }
  | { ok: true; kind: "fewer"; fewer: number; at: Date | null }
  | { ok: true; kind: "keep"; count: number }
  | { ok: false; message: string };

/** The most of each extra worth buying. */
export const MAX_EXTRAS: Readonly<Record<ExtraKind, number>> = {
  domains: maxExtraDomains(PLANS.pro.limits),
  seats: MAX_EXTRA_SEATS,
};

const NAMES: Readonly<Record<ExtraKind, string>> = {
  domains: "extra domains",
  seats: "extra seats",
};

/** Why a change of `kind` extras is refused, in the Plan page's words. */
export function extraErrors(kind: ExtraKind) {
  const name = NAMES[kind];
  const Name = kind === "domains" ? "Extra custom domains" : "Extra seats";
  return {
    notSold: kind === "domains" ? `${Name} come with Pro.` : `${Name} come with Starter and Pro.`,
    off: `${Name} aren’t on sale yet. Nothing was charged.`,
    ending: `Your plan is set to end. Keep it first, then change your ${name}.`,
    switching: `A switch is waiting for the end of this period. Keep your current plan first, then change your ${name}.`,
    dropping:
      "Fewer extras are set for your renewal. Keep them first, then add more. Nothing was charged.",
    bad: `Choose a whole number of ${name}.`,
    same: "That’s the number you already have. Nothing was changed.",
    full:
      kind === "domains"
        ? `Pro has room for ${PLANS.pro.limits.projects} custom domains, one per project: at most ${MAX_EXTRAS.domains} extra. Nothing was charged.`
        : `You can have at most ${MAX_EXTRAS.seats} extra seats. Nothing was charged.`,
  } as const;
}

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
  kind: ExtraKind,
): Promise<{ ok: true; value: Found } | { ok: false; message: string }> {
  const errors = extraErrors(kind);
  const found = await owned(deps);
  if (!found.ok) return found;
  const { sub } = found;
  if (!deps.sellsExtras) return fail(errors.off);
  const prices = sub.current ? extraPriceOf(sub.current.plan, kind) : null;
  if (!sub.current || !prices) return fail(errors.notSold);
  if (sub.cancelAtPeriodEnd) return fail(errors.ending);
  if (activeUpgrade(sub.entitlement, deps.now())) return fail(BILLING_ERRORS.waiting);
  const interval = sub.current.interval;
  const price = `${money(prices[interval], "USD")} a ${interval === "yearly" ? "year" : "month"}`;
  return { ok: true, value: { provider: found.provider, sub, price } };
}

/**
 * Checks a change to `raw` extras of `kind`. More than today: now, with room for them and
 * nothing waiting for the renewal. Fewer: from the renewal, replacing fewer of this kind
 * already waiting. Today's number while fewer of this kind wait: keep them all.
 */
async function planned(
  deps: ExtrasDeps,
  kind: ExtraKind,
  raw: unknown,
): Promise<{ ok: true; value: Plan } | { ok: false; message: string }> {
  const errors = extraErrors(kind);
  const parsed = Target.safeParse(raw);
  if (!parsed.success) return fail(errors.bad);
  const target = parsed.data;
  if (target > MAX_EXTRAS[kind]) return fail(errors.full);
  const found = await checked(deps, kind);
  if (!found.ok) return found;
  const { sub } = found.value;
  const field = EXTRA_FIELD[kind];
  const have = sub[field];
  const waiting = sub.scheduledChange;
  if (waiting && !sameChoice(waiting, sub.current)) return fail(errors.switching);
  if (target > have) {
    if (waiting) return fail(errors.dropping);
    return { ok: true, value: { kind: "more", found: found.value, target } };
  }
  if (target < have) {
    if (waiting?.[field] === target) return fail(errors.same);
    return { ok: true, value: { kind: "fewer", found: found.value, target } };
  }
  if (waiting && waiting[field] !== have) {
    return { ok: true, value: { kind: "keep", found: found.value } };
  }
  return fail(errors.same);
}

/** What changing to `raw` extras of `kind` costs, or when it applies. Changes nothing. */
export async function previewExtras(
  deps: ExtrasDeps,
  kind: ExtraKind,
  raw: unknown,
): Promise<ExtrasPreview> {
  const plan = await planned(deps, kind, raw);
  if (!plan.ok) return plan;
  const { provider, sub, price } = plan.value.found;
  const have = sub[EXTRA_FIELD[kind]];
  if (plan.value.kind === "keep") return { ok: true, kind: "keep", count: have };
  const { target } = plan.value;
  if (plan.value.kind === "fewer") {
    return { ok: true, kind: "fewer", fewer: have - target, at: sub.currentPeriodEnd };
  }
  const more = target - have;
  const interval = sub.current?.interval;
  if (kind === "domains" && interval === "monthly") {
    if (!sub.currentPeriodEnd) return fail(BILLING_ERRORS.unavailable);
    return { ok: true, kind: "free", more, until: sub.currentPeriodEnd, price };
  }
  const preview = await provider.previewExtras(sub.providerSubscriptionId, kind, target);
  if (!preview.ok) return refused(preview);
  return {
    ok: true,
    kind: "now",
    more,
    amount: money(preview.amount, preview.currency),
    price,
    period: interval === "yearly" ? "year" : "month",
  };
}

/** Changes the extras of `kind` to `raw`: more now, fewer from the renewal. */
export async function setExtraCount(
  deps: ExtrasDeps,
  kind: ExtraKind,
  raw: unknown,
): Promise<ManageResult> {
  const plan = await planned(deps, kind, raw);
  if (!plan.ok) return plan;
  const { provider, sub } = plan.value.found;
  const field = EXTRA_FIELD[kind];
  const have = sub[field];
  if (plan.value.kind === "keep") {
    // Only this kind was set to drop: the whole waiting change goes. Otherwise the other
    // kind's drop stays set for the renewal, and this kind keeps today's number.
    const other = kind === "domains" ? "extraSeats" : "extraDomains";
    if (sub.scheduledChange?.[other] === sub[other]) return keepCurrentPlan(deps);
    const kept = await provider.setExtras(sub.providerSubscriptionId, kind, have, "period_end");
    if (!kept.ok) return refused(kept);
    await deps.sync(provider, sub.providerSubscriptionId);
    return { ok: true, message: `You keep your ${extraCount(kind, have)}.` };
  }
  const { target } = plan.value;
  const when = plan.value.kind === "more" ? "now" : "period_end";
  const changed = await provider.setExtras(sub.providerSubscriptionId, kind, target, when);
  if (!changed.ok) return refused(changed);
  await deps.sync(provider, sub.providerSubscriptionId);
  if (when === "period_end") {
    const at = sub.currentPeriodEnd ? `on ${longDate(sub.currentPeriodEnd)}` : "at your renewal";
    return {
      ok: true,
      message: `You go to ${extraCount(kind, target)} ${at}. Until then, ${
        have === 1 ? "yours keeps" : `all ${have} keep`
      } working.`,
    };
  }
  const after = await deps.subscription();
  if ((after?.[field] ?? 0) >= target) {
    return { ok: true, message: `You now have ${extraCount(kind, target)}.` };
  }
  return {
    ok: true,
    message: `Your ${NAMES[kind]} are added once the payment goes through. Indian cards and UPI can take up to 2 days.`,
  };
}
