import type { z } from "zod";
import type { PaymentAnswer } from "./purchase.ts";

// What the payment providers' readers share (Phase 10; stripe-purchase.ts, dodo-purchase.ts).

export const PAYMENT_TIMEOUT_MS = 8000;
/** One email's customers looked through: a bound on requests. */
export const LOOKED_THROUGH = 5;

/**
 * The answer in `shape`; `gone` for an id, or an email, the provider doesn't know, which it
 * says with one of `unknown`. An answer of another shape is no answer.
 */
export async function askPayments<T extends z.ZodType>(
  shape: T,
  request: () => Promise<Response>,
  unknown: readonly number[],
): Promise<PaymentAnswer<z.infer<T> | "gone">> {
  try {
    const res = await request();
    if (res.status === 401 || res.status === 403) return { ok: false, problem: "refused" };
    if (unknown.includes(res.status)) return { ok: true, value: "gone" };
    const read = res.ok ? shape.safeParse(await res.json()) : null;
    return read?.success ? { ok: true, value: read.data } : { ok: false, problem: "unavailable" };
  } catch {
    return { ok: false, problem: "unavailable" };
  }
}

/** Both match capitals exactly, and phones like to start an address with one. */
export function spellingsOf(email: string): Set<string> {
  return new Set([email, email.charAt(0).toUpperCase() + email.slice(1)]);
}
