import { locksExtra, nextPlan, PLANS, type PlanKey } from "@papertwig/core/plans";

// What the plan's limits hold back, as a page of the dashboard says it (Phase 9 slice 5;
// ARCHITECTURE.md, "What a limit held back"): how many, that they are kept, and when they
// show. Plain text, so every case is tested here; held-notice.tsx renders it.

export type Held = {
  /** Responses past the month's: locked. */
  responses?: number;
  /** The same on the largest plan, which locks none: they show. */
  over?: number;
  /** The same on a waitlist's own tab: people not on the list yet. */
  signups?: number;
  /** Unlocked signups whose confirmation email hasn't gone out yet. */
  emails?: number;
  /** Visitors' testimonials past the plan's. */
  testimonials?: number;
};

const number = new Intl.NumberFormat("en-GB");

/** Whether a larger plan would show more: there is none above the last. */
export const canUpgrade = (plan: PlanKey): boolean => nextPlan(plan) !== null;

/** The account's extra responses (db extra-responses.ts) as its plan treats them. */
export const heldOf = (extra: number, plan: PlanKey): Held =>
  locksExtra(plan) ? { responses: extra } : { over: extra };

/** One line for each kind that has any, in the order above. */
export function heldLines(held: Held, plan: PlanKey): string[] {
  const { responses = 0, over = 0, signups = 0, emails = 0, testimonials = 0 } = held;
  const larger = nextPlan(plan)?.name;
  const month = number.format(PLANS[plan].limits.responses);
  const upgrade = larger ? "after an upgrade or " : "";
  const say = (n: number, one: string, many: string) =>
    n > 0 ? [n === 1 ? `1 ${one}` : `${number.format(n)} ${many}`] : [];
  return [
    ...say(
      responses,
      `locked response. ${larger ? `Upgrade to ${larger} to unlock it.` : "It is being unlocked now."}`,
      `locked responses. ${larger ? `Upgrade to ${larger} to unlock them.` : "They are being unlocked now."}`,
    ),
    ...say(
      over,
      `response more than ${PLANS[plan].name}’s ${month} this month. You see it as usual.`,
      `responses more than ${PLANS[plan].name}’s ${month} this month. You see them all as usual.`,
    ),
    ...say(
      signups,
      `locked signup. ${larger ? `Upgrade to ${larger} to unlock it and add them to the list.` : "They are being added to the list now."}`,
      `locked signups. ${larger ? `Upgrade to ${larger} to unlock them and add them to the list.` : "They are being added to the list now."}`,
    ),
    ...say(
      emails,
      "unlocked signup is waiting for their confirmation email. It goes out soon.",
      "unlocked signups are waiting for their confirmation email. They go out a few at a time.",
    ),
    ...say(
      testimonials,
      `testimonial is hidden: the plan’s testimonials are all in use. It’s kept, and shows ${upgrade}once another is deleted.`,
      `testimonials are hidden: the plan’s testimonials are all in use. They’re kept, and show ${upgrade}as others are deleted, oldest first.`,
    ),
  ];
}

/** Why the account's forms are closed: it has as many extra responses as the plan takes. */
export function closedLine(plan: PlanKey): string {
  const { name, limits } = PLANS[plan];
  const larger = nextPlan(plan)?.name;
  return larger
    ? `Your forms are closed until you upgrade to ${larger}: ${name} keeps no more than ${number.format(limits.extraResponses)} locked responses.`
    : `Your forms are closed until next month: ${name} takes no more than ${number.format(limits.responses + limits.extraResponses)} responses a month.`;
}

/** For the whole account, on every dashboard page: null with none past the month's. */
export function extraBanner(extra: number, stopped: boolean, plan: PlanKey): string | null {
  if (extra === 0) return null;
  const lines = heldLines(heldOf(extra, plan), plan);
  return [...lines, ...(stopped ? [closedLine(plan)] : [])].join(" ");
}
