import { Webhook } from "standardwebhooks";

// Incoming webhooks signed with the Standard Webhooks scheme (Phase 6 slice 2: Dodo Payments
// sends them this way). Its own module so the library stays out of anything else core gives
// to client components.

/** A signing secret as providers show it: `whsec_` and base64. */
export const WEBHOOK_SECRET_PATTERN = /^whsec_[A-Za-z0-9+/=]{24,200}$/;

/**
 * The delivery's id when the signature over the raw body is right and its timestamp is within
 * five minutes; null otherwise, also when a header is missing. Check before parsing the body.
 */
export function verifyStandardWebhook(
  rawBody: string,
  headers: Headers,
  secret: string,
): { id: string } | null {
  const id = headers.get("webhook-id");
  const timestamp = headers.get("webhook-timestamp");
  const signature = headers.get("webhook-signature");
  if (!id || !timestamp || !signature) return null;
  try {
    new Webhook(secret).verify(rawBody, {
      "webhook-id": id,
      "webhook-timestamp": timestamp,
      "webhook-signature": signature,
    });
    return { id };
  } catch {
    return null;
  }
}
