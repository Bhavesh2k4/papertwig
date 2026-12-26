import { z } from "zod";
import type { KeyCheck, PaymentAnswer, PaymentFetch, PaymentReader } from "./purchase.ts";

// Stripe, asked whether an email has paid (Phase 10; purchase.ts), with the owner's restricted
// key: it may read customers, charges and checkout sessions, and nothing else. Only GETs, to one
// fixed host. Stripe's search is not offered to businesses in India, so customers are listed by
// email; someone who paid as a guest is found by their checkout session. `fetch` is passed in,
// so it is tested without the network. The key and emails are never logged.

const API = "https://api.stripe.com/v1";
const VERSION = "2026-12-16.endive";
const TIMEOUT_MS = 8000;
/** One email's customers, or its guest checkouts, looked through: a bound on requests. */
const LOOKED_THROUGH = 5;

const KEY = /^rk_(live|test)_[A-Za-z0-9]{10,250}$/;
const PAYMENT_ID = /^(?:ch|py)_[A-Za-z0-9]+$/;
/** What the key must read, as Stripe's page for making one names it, and where that is asked. */
const READS = [
  ["Customers", "customers"],
  ["Charges", "charges"],
  ["Checkout Sessions", "checkout/sessions"],
] as const;

const listOf = <T extends z.ZodType>(item: T) => z.object({ data: z.array(item) });
const Customers = listOf(z.object({ id: z.string() }));
const Charge = z.object({
  id: z.string().regex(PAYMENT_ID),
  status: z.string(),
  paid: z.boolean(),
  captured: z.boolean(),
  refunded: z.boolean(),
  disputed: z.boolean(),
  amount: z.number(),
});
const Charges = listOf(Charge);
const Sessions = listOf(
  z.object({
    customer: z.string().nullable(),
    payment_intent: z.string().nullable(),
    payment_status: z.string(),
  }),
);

/** Money that was taken and kept: not free, refunded in full or disputed. */
const stands = (c: z.infer<typeof Charge>) =>
  c.status === "succeeded" && c.paid && c.captured && c.amount > 0 && !c.refunded && !c.disputed;

export function stripeReader(fetch: PaymentFetch): PaymentReader {
  const get = (key: string, path: string, params: Record<string, string> = {}) =>
    fetch(`${API}/${path}?${new URLSearchParams(params)}`, {
      headers: { authorization: `Basic ${btoa(`${key}:`)}`, "stripe-version": VERSION },
      redirect: "manual",
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });

  /** The answer in `shape`; `gone` for an id, or an email, Stripe doesn't know. */
  async function ask<T extends z.ZodType>(
    shape: T,
    ...[key, path, params]: Parameters<typeof get>
  ): Promise<PaymentAnswer<z.infer<T> | "gone">> {
    try {
      const res = await get(key, path, params);
      if (res.status === 401 || res.status === 403) return { ok: false, problem: "refused" };
      if (res.status === 400 || res.status === 404) return { ok: true, value: "gone" };
      const read = res.ok ? shape.safeParse(await res.json()) : null;
      return read?.success ? { ok: true, value: read.data } : { ok: false, problem: "unavailable" };
    } catch {
      return { ok: false, problem: "unavailable" };
    }
  }

  /** The first payment that stands among the charges of each of `ids`. */
  async function standing(
    key: string,
    by: "customer" | "payment_intent",
    ids: Iterable<string>,
  ): Promise<PaymentAnswer<string | null>> {
    for (const id of [...new Set(ids)].slice(0, LOOKED_THROUGH)) {
      const found = await ask(Charges, key, "charges", { [by]: id, limit: "100" });
      if (!found.ok) return found;
      const charge = found.value === "gone" ? undefined : found.value.data.find(stands);
      if (charge) return { ok: true, value: charge.id };
    }
    return { ok: true, value: null };
  }

  async function find(key: string, email: string): Promise<PaymentAnswer<string | null>> {
    // Stripe matches capitals exactly, and phones like to start an address with one.
    const spellings = new Set([email, email.charAt(0).toUpperCase() + email.slice(1)]);
    const customers: string[] = [];
    for (const spelling of spellings) {
      const found = await ask(Customers, key, "customers", { email: spelling, limit: "100" });
      if (!found.ok) return found;
      if (found.value !== "gone") customers.push(...found.value.data.map((c) => c.id));
    }
    const byCustomer = await standing(key, "customer", customers);
    if (!byCustomer.ok || byCustomer.value) return byCustomer;

    const guests: string[] = [];
    const others: string[] = [];
    for (const spelling of spellings) {
      const found = await ask(Sessions, key, "checkout/sessions", {
        "customer_details[email]": spelling,
        status: "complete",
        limit: "100",
      });
      if (!found.ok) return found;
      if (found.value === "gone") continue;
      for (const s of found.value.data) {
        if (s.payment_status !== "paid") continue;
        if (s.payment_intent) guests.push(s.payment_intent);
        // A subscription's checkout has no payment of its own, only its customer.
        else if (s.customer && !customers.includes(s.customer)) others.push(s.customer);
      }
    }
    const asGuest = await standing(key, "payment_intent", guests);
    return !asGuest.ok || asGuest.value ? asGuest : standing(key, "customer", others);
  }

  return {
    keyProblem: stripeKeyProblem,
    checkKey: async (key) => {
      const answers = await Promise.all(
        READS.map(async ([name, path]) => {
          try {
            return { name, status: (await get(key, path, { limit: "1" })).status };
          } catch {
            return { name, status: 0 };
          }
        }),
      );
      return keyCheck(answers);
    },
    find,
    stands: async (key, id) => {
      const found = await ask(Charge, key, `charges/${encodeURIComponent(id)}`);
      if (!found.ok) return found;
      return { ok: true, value: found.value !== "gone" && stands(found.value) };
    },
  };
}

function keyCheck(answers: { name: string; status: number }[]): KeyCheck {
  if (answers.some((a) => a.status === 401)) return { ok: false, problem: "refused" };
  const missing = answers.filter((a) => a.status === 403).map((a) => a.name);
  if (missing.length > 0) return { ok: false, problem: "missing", missing };
  return answers.every((a) => a.status === 200)
    ? { ok: true }
    : { ok: false, problem: "unavailable" };
}

/** Only a restricted key is taken: a secret one could move the owner's money. */
export function stripeKeyProblem(
  key: string,
  { allowTest }: { allowTest: boolean },
): string | null {
  if (key.startsWith("sk_"))
    return "This is your secret key, which can move money. Make a restricted key instead.";
  if (key.startsWith("pk_"))
    return "This is your publishable key, which can't read payments. Make a restricted key instead.";
  const kind = KEY.exec(key)?.[1];
  if (!kind) return "This isn't a Stripe restricted key. It starts with rk_live_.";
  if (kind === "test" && !allowTest)
    return "This is a test key. Make one in live mode, so that only real payments count.";
  return null;
}
