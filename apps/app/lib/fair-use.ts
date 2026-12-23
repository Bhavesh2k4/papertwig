import { locksExtra, type PaidFeature, PLANS, type Plan } from "@papertwig/core/plans";
import { count, PLAN_ORDER, size } from "./plan-compare.ts";

// The fair use page's two tables (owner, 2026-12-24): the limits too many or too technical for
// the plan cards, and who gets which email. Every number and yes or no comes from plans.ts.

/** A row's name and its value on each plan, in PLAN_ORDER. */
export type FairUseRow = { label: string; values: string[] };

const row = (label: string, value: (plan: Plan) => string): FairUseRow => ({
  label,
  values: PLAN_ORDER.map((key) => value(PLANS[key])),
});

export const LIMIT_ROWS: readonly FairUseRow[] = [
  row("Page and widget views a month", (p) => count(p.limits.views)),
  row("Responses taken past the month’s", (p) =>
    locksExtra(p.key)
      ? `${count(p.limits.extraResponses)}, locked`
      : `${count(p.limits.extraResponses)} a month`,
  ),
  row("Files in one response", (p) => size(p.limits.submissionFileBytes)),
  row("AI (MCP) calls a minute", (p) => count(p.limits.mcpCallsPerMinute)),
  row("AI (MCP) calls a day", (p) => count(p.limits.mcpCallsPerDay)),
];

const on = (feature: PaidFeature) => (p: Plan) => (p.features.includes(feature) ? "Yes" : "No");
const always = () => "Yes";

export const EMAIL_ROWS: readonly FairUseRow[] = [
  row("The person: confirming a signup, vote or comment", always),
  row("You: daily summary", always),
  row("You: an email on every response", on("responseAlert")),
  row("The person: a thank-you", on("thankYouEmail")),
  row("Voters: their idea shipped", on("shippedEmails")),
  row("Voters: weekly update", on("feedbackDigest")),
];
