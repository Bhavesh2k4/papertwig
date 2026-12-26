import { z } from "zod";

// "Verified purchase" (Phase 10; owner, 2026-12-26; paid plans): a project's owner connects
// their payment provider with a key that can only read. A customer may then give the email they
// paid with, proves it is theirs with a code (email-code.ts), and the jobs Worker asks the
// provider whether that email has a real payment. The mark goes when the payment is refunded.

export const PAYMENT_PROVIDERS = ["stripe", "dodo"] as const;
export type PaymentProvider = (typeof PAYMENT_PROVIDERS)[number];
export const PAYMENT_PROVIDER_NAMES: Readonly<Record<PaymentProvider, string>> = {
  stripe: "Stripe",
  dodo: "Dodo Payments",
};

/**
 * What the provider said about a testimonial's email; nothing until it is asked. `refunded`:
 * there was a payment, and it was refunded in full or disputed since.
 */
export const PURCHASES = ["paid", "refunded", "none"] as const;
export type Purchase = (typeof PURCHASES)[number];

export const PURCHASE_ID_MAX = 255;
/** A payment is looked at again after this long. */
export const PURCHASE_CHECK_MS = 24 * 3600_000;
/** A provider that doesn't answer is left alone this long; one that refuses the key, a day. */
export const PAYMENT_RETRY_MS = 3600_000;
export const PAYMENT_REFUSED_RETRY_MS = 24 * 3600_000;
/** A key refused for this long can no longer tell of refunds, so its marks go. */
export const PAYMENT_REFUSED_DAYS = 7;

export type PaymentFetch = (url: string, init: RequestInit) => Promise<Response>;

/** `refused`: the key no longer works. `unavailable`: no proper answer, so nothing changes. */
export type PaymentAnswer<T> =
  | { ok: true; value: T }
  | { ok: false; problem: "refused" | "unavailable" };

export type KeyCheck =
  | { ok: true }
  | { ok: false; problem: "refused" | "unavailable" }
  /** It works, but reads too little or may do too much; `message` says what to change. */
  | { ok: false; problem: "unfit"; message: string };

/** What each provider can be asked, with a key that only reads. */
export type PaymentReader = {
  /** What is wrong with the text pasted as a key, or null. */
  keyProblem: (key: string, options: { allowTest: boolean }) => string | null;
  /** Whether the key works and may read what is needed. */
  checkKey: (key: string) => Promise<KeyCheck>;
  /** The id of a real payment by `email` that still stands, or null. */
  find: (key: string, email: string) => Promise<PaymentAnswer<string | null>>;
  /** Whether that payment still stands. */
  stands: (key: string, id: string) => Promise<PaymentAnswer<boolean>>;
};

export const ConnectPayments = z.object({
  projectId: z.uuid(),
  provider: z.enum(PAYMENT_PROVIDERS),
  key: z.string().trim().min(1).max(300),
});

/** What a sealed key is bound to, so it opens for its own row only. */
export function paymentKeyAad(connectionId: string): string {
  return `payment_connection:${connectionId}`;
}

export const PAYMENT_ERRORS = {
  invalid: "Paste the key and try again.",
  plan: "Verified purchase is on the paid plans.",
  owner: "Only the workspace's owner can connect payments.",
  notFound: "That project no longer exists. Reload the page.",
} as const;

/** Why the provider's answer to a new key keeps it from being connected. */
export function keyCheckMessage(
  provider: PaymentProvider,
  check: Exclude<KeyCheck, { ok: true }>,
): string {
  const name = PAYMENT_PROVIDER_NAMES[provider];
  if (check.problem === "unfit") return check.message;
  return check.problem === "refused"
    ? `${name} didn't accept this key. Copy it again, or make a new one.`
    : `${name} isn't answering right now. Try again in a minute.`;
}

/** For a key that may not read "Customers and Charges", as the provider names them. */
export function missingMessage(provider: PaymentProvider, missing: readonly string[]): string {
  const last = missing.at(-1) ?? "";
  const list = missing.length > 1 ? `${missing.slice(0, -1).join(", ")} and ${last}` : last;
  return `This key can't read ${list}. In ${PAYMENT_PROVIDER_NAMES[provider]}, set ${missing.length > 1 ? "them" : "it"} to Read, then try again.`;
}

/** Payload of the `testimonial.payments_refused` job: the owners' email that their key stopped. */
export const PaymentsRefusedPayload = z.object({
  project: z.string().min(1),
  slug: z.string().min(1),
  provider: z.enum(PAYMENT_PROVIDERS),
});
export type PaymentsRefusedPayload = z.infer<typeof PaymentsRefusedPayload>;

/** The jobs Worker's task that asks about testimonials due a look. */
export const PURCHASES_CHECK = { task: "purchases.check" } as const;
