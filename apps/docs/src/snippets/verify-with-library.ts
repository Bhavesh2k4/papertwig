import { Webhook } from "standardwebhooks";

/**
 * The request's event when Papertwig signed it with `secret`. Throws if the signature is
 * wrong or the request is more than five minutes old. Pass the raw body, as text.
 */
export function readWebhook(secret: string, request: Request, rawBody: string): unknown {
  const webhook = new Webhook(secret);
  return webhook.verify(rawBody, Object.fromEntries(request.headers));
}
