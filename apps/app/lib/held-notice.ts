import { nextPlan, PLANS, type PlanKey } from "@papertwig/core/plans";

// What the plan's limits hold back, as a page of the dashboard says it (Phase 9 slice 5;
// ARCHITECTURE.md, "What a limit held back"): how many, that they are kept, and when they
// show. Plain text, so every case is tested here; held-notice.tsx renders it.

export type Held = {
  /** Responses past the month's: locked. */
  responses?: number;
  /** The same on a waitlist's own tab: people not on the list yet. */
  signups?: number;
  /** People on a waitlist whose confirmation email waits. */
  emails?: number;
  /** Visitors' testimonials past the plan's. */
  testimonials?: number;
};

const number = new Intl.NumberFormat("en-GB");

/** Whether a larger plan would show more: there is none above the last. */
export const canUpgrade = (plan: PlanKey): boolean => nextPlan(plan) !== null;

/** One line for each kind that has any, in the order above. */
export function heldLines(held: Held, plan: PlanKey): string[] {
  const { responses = 0, signups = 0, emails = 0, testimonials = 0 } = held;
  const larger = nextPlan(plan)?.name;
  const upgrade = larger ? "after an upgrade or " : "";
  const say = (n: number, one: string, many: string) =>
    n > 0 ? [n === 1 ? `1 ${one}` : `${number.format(n)} ${many}`] : [];
  return [
    ...say(
      responses,
      `locked response. ${larger ? `Upgrade to ${larger} to unlock it.` : "It unlocks from next month on."}`,
      `locked responses. ${larger ? `Upgrade to ${larger} to unlock them.` : "They unlock from next month on, oldest first."}`,
    ),
    ...say(
      signups,
      `locked signup. ${larger ? `Upgrade to ${larger} to unlock it and add them to the list.` : "They join the list from next month on."}`,
      `locked signups. ${larger ? `Upgrade to ${larger} to unlock them and add them to the list.` : "They join the list from next month on, oldest first."}`,
    ),
    ...say(
      emails,
      `person is waiting for their confirmation email, because the plan’s emails for the month were used up. It goes out ${upgrade}from next month on.`,
      `people are waiting for their confirmation email, because the plan’s emails for the month were used up. They go out a few at a time ${upgrade}from next month on.`,
    ),
    ...say(
      testimonials,
      `testimonial is hidden: the plan’s testimonials are all in use. It’s kept, and shows ${upgrade}once another is deleted.`,
      `testimonials are hidden: the plan’s testimonials are all in use. They’re kept, and show ${upgrade}as others are deleted, oldest first.`,
    ),
  ];
}

/** Why the account's forms are closed: it has as many locked responses as the plan keeps. */
export function closedLine(plan: PlanKey): string {
  const { name, limits } = PLANS[plan];
  const larger = nextPlan(plan)?.name;
  const until = larger ? `you upgrade to ${larger}` : "next month";
  return `Your forms are closed until ${until}: ${name} keeps no more than ${number.format(limits.lockedResponses)} locked responses.`;
}

/** For the whole account, on every dashboard page: null when nothing is locked. */
export function lockedBanner(locked: number, stopped: boolean, plan: PlanKey): string | null {
  if (locked === 0) return null;
  const lines = heldLines({ responses: locked }, plan);
  return [...lines, ...(stopped ? [closedLine(plan)] : [])].join(" ");
}
