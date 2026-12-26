import { dodoReader } from "./dodo-purchase.ts";
import type { PaymentFetch, PaymentProvider, PaymentReader } from "./purchase.ts";
import { stripeReader } from "./stripe-purchase.ts";

/** Each provider's reader, for the app (a pasted key) and the jobs Worker (the checks). */
export const PAYMENT_READERS: Readonly<
  Record<PaymentProvider, (fetch: PaymentFetch) => PaymentReader>
> = { stripe: stripeReader, dodo: dodoReader };
