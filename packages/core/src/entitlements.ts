import { type Limits, MAX_WORKSPACES, PLANS, type PlanKey } from "./plans.ts";

// can(): may a workspace on this plan do this, given how much it has used? Pure: the
// caller counts (rows, or the usage counter for this month) and must hold whatever lock
// keeps that count true until it acts. "used" is the amount before the action, so an
// action is allowed while used < limit.

export type Action =
  | "project.create"
  | "response.accept"
  | "view.count"
  | "testimonial.create"
  | "domain.add"
  | "webhook.create";

const LIMIT_OF: Readonly<Record<Action, keyof Limits>> = {
  "project.create": "projects",
  "response.accept": "responses",
  "view.count": "views",
  "testimonial.create": "testimonials",
  "domain.add": "customDomains",
  "webhook.create": "webhooks",
};

/**
 * After a downgrade nothing is deleted (owner, 2026-12-16): the oldest items up to the plan's
 * limit stay live and newer ones are locked. `older` counts items of the same kind made
 * before this one, in the same workspace. Worked out each time, never stored, so upgrading
 * or deleting a live one unlocks the next at once.
 */
export function isLocked(older: number, limit: number): boolean {
  return older >= limit;
}

export type Decision =
  | { ok: true }
  | { ok: false; reason: "limit_reached"; limit: number; used: number };

export function can(plan: PlanKey, action: Action, used: number): Decision {
  return under(PLANS[plan].limits[LIMIT_OF[action]], used);
}

/** May someone who owns `owned` workspaces make another? The same on every plan. */
export function canCreateWorkspace(owned: number): Decision {
  return under(MAX_WORKSPACES, owned);
}

function under(limit: number, used: number): Decision {
  if (!Number.isSafeInteger(used) || used < 0) throw new RangeError("used must be a count");
  return used < limit ? { ok: true } : { ok: false, reason: "limit_reached", limit, used };
}
