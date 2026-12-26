import { z } from "zod";
import { askPayments, LOOKED_THROUGH, PAYMENT_TIMEOUT_MS, spellingsOf } from "./payment-ask.ts";
import {
  missingMessage,
  type PaymentAnswer,
  type PaymentFetch,
  type PaymentReader,
} from "./purchase.ts";

// Dodo Payments, asked whether an email has paid (Phase 10; purchase.ts), with an API key of the
// owner's that may only read. Unlike Stripe's, the key itself doesn't show that, but Dodo says
// what it may do (`GET /me`), so one that can change anything is refused. Every payment there has
// a customer, so guests need no search of their own. Only GETs, to Dodo's two fixed hosts.
// `fetch` is passed in, so it is tested without the network. The key and emails are never logged.

const HOSTS = {
  live: "https://live.dodopayments.com",
  test: "https://test.dodopayments.com",
} as const;
const KEY = /^dodo_(live|test)_[A-Za-z0-9._~+/=-]{10,250}$/;
const PAYMENT_ID = /^pay_[A-Za-z0-9]+$/;
/** What the key must read: Dodo's name for it, and its scope. */
const READS = [
  ["Customers", "customers:read"],
  ["Payments", "payments:read"],
] as const;
/** "Invalid" for something that is no email, and "not found". */
const UNKNOWN = [400, 404, 422];

const Customers = z.object({ items: z.array(z.object({ customer_id: z.string() })) });
const money = {
  payment_id: z.string().regex(PAYMENT_ID),
  status: z.string().nullish(),
  total_amount: z.number(),
  refund_status: z.string().nullish(),
};
const Payments = z.object({
  items: z.array(z.object({ ...money, dispute_status: z.string().nullish() })),
});
// One payment lists its disputes where the list gives the latest one's status.
const Payment = z.object({ ...money, disputes: z.array(z.unknown()) });
const Me = z.object({
  credential: z.object({ scopes: z.array(z.string()), allowed_cidrs: z.array(z.string()) }),
});

/** Money that was taken and kept: not free or refunded in full. */
const kept = (p: { status?: string | null; total_amount: number; refund_status?: string | null }) =>
  p.status === "succeeded" && p.total_amount > 0 && p.refund_status !== "full";

export function dodoReader(fetch: PaymentFetch): PaymentReader {
  const ask = <T extends z.ZodType>(
    shape: T,
    key: string,
    path: string,
    params: Record<string, string> = {},
  ) =>
    askPayments(
      shape,
      () =>
        fetch(
          `${HOSTS[KEY.exec(key)?.[1] === "test" ? "test" : "live"]}/${path}?${new URLSearchParams(params)}`,
          {
            headers: { authorization: `Bearer ${key}` },
            redirect: "manual",
            signal: AbortSignal.timeout(PAYMENT_TIMEOUT_MS),
          },
        ),
      UNKNOWN,
    );

  async function find(key: string, email: string): Promise<PaymentAnswer<string | null>> {
    const customers: string[] = [];
    for (const spelling of spellingsOf(email)) {
      const found = await ask(Customers, key, "customers", { email: spelling, page_size: "100" });
      if (!found.ok) return found;
      if (found.value !== "gone") customers.push(...found.value.items.map((c) => c.customer_id));
    }
    for (const id of [...new Set(customers)].slice(0, LOOKED_THROUGH)) {
      const found = await ask(Payments, key, "payments", {
        customer_id: id,
        status: "succeeded",
        page_size: "100",
      });
      if (!found.ok) return found;
      const payment =
        found.value === "gone"
          ? undefined
          : found.value.items.find((p) => kept(p) && !p.dispute_status);
      if (payment) return { ok: true, value: payment.payment_id };
    }
    return { ok: true, value: null };
  }

  return {
    keyProblem: dodoKeyProblem,
    checkKey: async (key) => {
      const me = await ask(Me, key, "me");
      if (!me.ok) return me;
      if (me.value === "gone") return { ok: false, problem: "unavailable" };
      const { scopes, allowed_cidrs } = me.value.credential;
      const unfit = (message: string) => ({ ok: false, problem: "unfit", message }) as const;
      if (scopes.some((s) => !s.endsWith(":read")))
        return unfit("This key can also change things. Make one with nothing set to Write.");
      const missing = READS.filter(([, scope]) => !scopes.includes(scope)).map(([name]) => name);
      if (missing.length > 0) return unfit(missingMessage("dodo", missing));
      // Our requests come from Cloudflare's addresses, which change.
      if (allowed_cidrs.length > 0)
        return unfit("This key only works from certain IP addresses. Make one without that limit.");
      return { ok: true };
    },
    find,
    stands: async (key, id) => {
      const found = await ask(Payment, key, `payments/${encodeURIComponent(id)}`);
      if (!found.ok) return found;
      const value = found.value !== "gone" && kept(found.value) && !found.value.disputes.length;
      return { ok: true, value };
    },
  };
}

export function dodoKeyProblem(key: string, { allowTest }: { allowTest: boolean }): string | null {
  const kind = KEY.exec(key)?.[1];
  if (!kind) return "This isn't a Dodo Payments API key. It starts with dodo_live_.";
  if (kind === "test" && !allowTest)
    return "This is a test key. Make one in live mode, so that only real payments count.";
  return null;
}
