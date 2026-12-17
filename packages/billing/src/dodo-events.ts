import type { EndpointProblem } from "@papertwig/core/billing";

/**
 * The events our webhook endpoint at Dodo must send for plans to stay right (the webhook
 * re-reads the subscription on each): every change of a subscription, how its payments
 * end, refunds and disputes. Dodo's names (its WebhookEventType).
 */
export const DODO_WEBHOOK_EVENTS = [
  "subscription.active",
  "subscription.renewed",
  "subscription.on_hold",
  "subscription.past_due",
  "subscription.paused",
  "subscription.unpaused",
  "subscription.cancelled",
  "subscription.failed",
  "subscription.expired",
  "subscription.plan_changed",
  "subscription.updated",
  "payment.succeeded",
  "payment.failed",
  "payment.cancelled",
  "refund.succeeded",
  "dispute.opened",
  "dispute.lost",
] as const;

/** What is wrong with Dodo's endpoint for our URL (null: none there), or null when fine. */
export function endpointProblem(
  endpoint: { disabled: boolean; eventTypes: readonly string[] | null } | null,
): EndpointProblem | null {
  if (!endpoint) return { kind: "missing" };
  if (endpoint.disabled) return { kind: "disabled" };
  // Dodo sends every event when no filter is set.
  if (!endpoint.eventTypes || endpoint.eventTypes.length === 0) return null;
  const sent = new Set(endpoint.eventTypes);
  const missing = DODO_WEBHOOK_EVENTS.filter((type) => !sent.has(type));
  return missing.length > 0 ? { kind: "events", missing, needed: DODO_WEBHOOK_EVENTS } : null;
}
