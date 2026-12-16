import { createHmac, timingSafeEqual } from "node:crypto";

// Signatures older or newer than five minutes are refused, so a captured request cannot
// be replayed later.
const TOLERANCE_SECONDS = 5 * 60;

type WebhookHeaders = {
  id: string | null; // webhook-id
  timestamp: string | null; // webhook-timestamp
  signature: string | null; // webhook-signature
};

/** True when `body`, the raw request body, was signed by Papertwig with `secret`. */
export function verifyWebhook(
  secret: string,
  headers: WebhookHeaders,
  body: string,
  nowSeconds = Date.now() / 1000,
): boolean {
  const { id, timestamp, signature } = headers;
  if (!id || !timestamp || !signature) return false;

  const sentAt = Number(timestamp);
  if (!Number.isInteger(sentAt) || Math.abs(nowSeconds - sentAt) > TOLERANCE_SECONDS) {
    return false;
  }

  // The secret is "whsec_" followed by the key in base64.
  const key = Buffer.from(secret.replace(/^whsec_/, ""), "base64");
  const expected = createHmac("sha256", key).update(`${id}.${timestamp}.${body}`).digest();

  // The header holds one or more space-separated signatures, each "v1,<base64>".
  return signature.split(" ").some((entry) => {
    const [version, value] = entry.split(",");
    if (version !== "v1" || !value) return false;
    const given = Buffer.from(value, "base64");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });
}
