import { type Limits, PLANS, type PlanKey } from "./plans.ts";

// can(): may a workspace on this plan do this, given how much it has used? Pure: the
// caller counts (rows, or the usage counter for this month) and must hold whatever lock
// keeps that count true until it acts. "used" is the amount before the action, so an
// action is allowed while used < limit.

export type Action =
  | "project.create"
  | "response.accept"
  | "view.count"
  | "email.send"
  | "testimonial.create"
  | "domain.add"
  | "webhook.create"
  | "workspace.create"
  | "invite.create";

const LIMIT_OF: Readonly<Record<Action, keyof Limits>> = {
  "project.create": "projects",
  "response.accept": "responses",
  "view.count": "views",
  "email.send": "emails",
  "testimonial.create": "testimonials",
  "domain.add": "customDomains",
  "webhook.create": "webhooks",
  "workspace.create": "workspaces",
  "invite.create": "invites",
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
  if (!Number.isSafeInteger(used) || used < 0) throw new RangeError("used must be a count");
  const limit = PLANS[plan].limits[LIMIT_OF[action]];
  return used < limit ? { ok: true } : { ok: false, reason: "limit_reached", limit, used };
}
