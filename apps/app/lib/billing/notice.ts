import {
  activeUpgrade,
  EXTRA_FIELD,
  EXTRA_KINDS,
  graceEnd,
  PAYMENT_GRACE_DAYS,
  PENDING_CHECKOUT_DAYS,
} from "@papertwig/core/billing";
import { PLANS } from "@papertwig/core/plans";
import type { SubscriptionDetails } from "@papertwig/db/billing";
import { choiceName } from "../plan-compare.ts";
import { droppedExtras, extraCount, sameChoice } from "./manage.ts";

// What the Plan page says is happening to a subscription (Phase 6 slice 4; owner,
// 2026-12-16), most pressing first, one at a time. Plain text, so every case is tested here;
// the page renders it, with Keep where it can be undone.

export type Notice = {
  text: string;
  /** A payment problem: shown as an alert. */
  urgent: boolean;
  /** Keep undoes a cancel ("plan") or drops a switch waiting for the period's end ("current"). */
  keep: { kind: "plan" | "current"; plan: string } | null;
};

const DAY_MS = 24 * 60 * 60 * 1000;
const LONG_DATE = new Intl.DateTimeFormat("en-GB", { dateStyle: "long", timeZone: "UTC" });
const date = (value: Date) => LONG_DATE.format(value);
const WAIT = "Indian cards and UPI can take up to 2 days.";

const recent = (at: Date, days: number, now: Date) => now.getTime() - at.getTime() < days * DAY_MS;

export function noticeOf(sub: SubscriptionDetails | null, now: Date): Notice | null {
  if (!sub) return null;
  const plan = PLANS[sub.planKey].name;
  const current = sub.current ? choiceName(sub.current) : plan;
  const note = (text: string, urgent = false): Notice => ({ text, urgent, keep: null });
  const e = sub.entitlement;

  const grace = graceEnd(e);
  if (grace && sub.status !== "active") {
    const fixable = sub.status === "past_due" || sub.status === "on_hold";
    if (now < grace) {
      return note(
        fixable
          ? `Your payment didn’t go through. You keep ${plan} until ${date(grace)}; update your card in Manage billing to carry on.`
          : `Your ${plan} plan ended because a payment didn’t go through. You keep it until ${date(grace)}.`,
        true,
      );
    }
    if (fixable) {
      return note(
        `Your payment didn’t go through, so this workspace is on Free. Nothing is deleted. Update your card in Manage billing to get ${plan} back.`,
        true,
      );
    }
    return null;
  }

  if (sub.status === "pending" && recent(e.statusSince, PENDING_CHECKOUT_DAYS, now)) {
    return note(`Your payment for ${plan} is processing. ${WAIT} You have ${plan} meanwhile.`);
  }
  if (sub.status !== "active") return null;

  const upgrade = activeUpgrade(e, now);
  if (upgrade) {
    return note(
      `Switching to ${choiceName(upgrade)}: your payment is processing. ${WAIT} You have ${PLANS[upgrade.plan].name} meanwhile; if the payment doesn’t go through, you’ll be back on ${current}.`,
    );
  }
  if (sub.upgradeFailed && recent(sub.upgradeFailed.at, PAYMENT_GRACE_DAYS, now)) {
    return note(
      `Your switch to ${PLANS[sub.upgradeFailed.plan].name} didn’t go through, so you’re still on ${current}. Nothing was charged.`,
      true,
    );
  }
  if (sub.cancelAtPeriodEnd && sub.currentPeriodEnd) {
    return {
      text: `Your ${plan} plan ends on ${date(sub.currentPeriodEnd)}. This workspace then moves to Free; nothing is deleted.`,
      urgent: false,
      keep: { kind: "plan", plan },
    };
  }
  const waiting = sub.scheduledChange;
  if (waiting && sameChoice(waiting, sub.current)) {
    // Only fewer extras (custom domains, slice 6; seats, Phase 6b slice 4): the plan stays.
    const changes = EXTRA_KINDS.filter(
      (kind) => waiting[EXTRA_FIELD[kind]] !== sub[EXTRA_FIELD[kind]],
    ).map(
      (kind) =>
        `from ${extraCount(kind, sub[EXTRA_FIELD[kind]])} to ${extraCount(kind, waiting[EXTRA_FIELD[kind]])}`,
    );
    return {
      text: `You go ${changes.join(", and ")} on ${date(waiting.at)}. All of them keep working until then.`,
      urgent: false,
      keep: { kind: "current", plan: droppedExtras(sub, waiting) },
    };
  }
  if (waiting) {
    const ending = EXTRA_KINDS.filter(
      (kind) => sub[EXTRA_FIELD[kind]] > 0 && waiting[EXTRA_FIELD[kind]] === 0,
    ).map((kind) => extraCount(kind, sub[EXTRA_FIELD[kind]]));
    const extrasEnd = ending.length > 0 ? ` Your ${ending.join(" and ")} end then too.` : "";
    return {
      text: `Your plan moves to ${choiceName(waiting)} on ${date(waiting.at)}. You keep ${plan} until then.${extrasEnd}`,
      urgent: false,
      keep: { kind: "current", plan },
    };
  }
  return null;
}
