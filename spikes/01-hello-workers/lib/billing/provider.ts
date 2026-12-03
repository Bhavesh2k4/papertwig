// Billing goes through this interface so the processor can change (docs/ARCHITECTURE.md).
// Spike: only what the slice 7 probe needs. createPortal arrives in Phase 6.

export const SUBSCRIPTION_STATUSES = ["pending", "active", "on_hold", "paused", "cancelled", "failed", "expired", "past_due"] as const;
export type SubscriptionStatus = (typeof SUBSCRIPTION_STATUSES)[number];

export type SubscriptionChange = {
  // From checkout metadata we set ourselves; null when absent. Trusted only after the
  // signature is verified, and only if the workspace exists.
  workspaceId: string | null;
  customerId: string;
  subscriptionId: string;
  status: SubscriptionStatus;
  currentPeriodEnd: Date | null;
};

export type BillingEvent = {
  eventId: string;
  type: string;
  occurredAt: Date;
  subscription: SubscriptionChange | null;
};

export type VerifyResult = { ok: true; event: BillingEvent } | { ok: false; error: "bad_signature" | "bad_payload" };

export interface BillingProvider {
  readonly name: string;
  createCheckout(input: { workspaceId: string; customerEmail: string; returnUrl: string }): Promise<{ url: string }>;
  // rawBody must be the exact bytes received, read once as text before anything parses it.
  verifyWebhook(rawBody: string, headers: Headers): VerifyResult;
}
