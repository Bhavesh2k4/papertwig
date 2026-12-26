import { describe, expect, it } from "vitest";
import { missingMessage } from "./purchase.ts";
import { stripeKeyProblem, stripeReader } from "./stripe-purchase.ts";

const KEY = "rk_test_abcdefghij1234567890";
const charge = (over: object = {}) => ({
  id: "ch_1",
  status: "succeeded",
  paid: true,
  captured: true,
  refunded: false,
  disputed: false,
  amount: 1900,
  ...over,
});

/** Stripe with these answers by path and the parameter that picks them; empty lists otherwise. */
function stripe(answers: Record<string, unknown>) {
  const asked: { url: URL; init: RequestInit }[] = [];
  const reader = stripeReader(async (link, init) => {
    const url = new URL(link);
    asked.push({ url, init });
    const path = url.pathname.replace("/v1/", "");
    const by = ["email", "customer_details[email]", "customer", "payment_intent"]
      .map((name) => url.searchParams.get(name))
      .find((v) => v !== null);
    const answer = answers[by ? `${path}:${by}` : path] ?? { data: [] };
    if (answer instanceof Error) throw answer;
    return typeof answer === "number"
      ? new Response("{}", { status: answer })
      : Response.json(answer);
  });
  return { reader, asked };
}
const list = (...data: object[]) => ({ data });

describe("finding a payment by email", () => {
  it("finds a customer's payment, asking only one host, with the key and only to read", async () => {
    const { reader, asked } = stripe({
      "customers:ada@example.com": list({ id: "cus_1" }),
      "charges:cus_1": list(charge({ id: "ch_0", status: "failed", paid: false }), charge()),
    });
    expect(await reader.find(KEY, "ada@example.com")).toEqual({ ok: true, value: "ch_1" });
    for (const { url, init } of asked) {
      expect(url.origin).toBe("https://api.stripe.com");
      expect(init.method).toBeUndefined();
      expect(init.redirect).toBe("manual");
      expect(new Headers(init.headers).get("authorization")).toBe(`Basic ${btoa(`${KEY}:`)}`);
      expect(new Headers(init.headers).get("stripe-version")).toMatch(/^\d{4}-/);
    }
  });

  it("finds a customer saved with a capital first letter", async () => {
    const { reader } = stripe({
      "customers:Ada@example.com": list({ id: "cus_2" }),
      "charges:cus_2": list(charge()),
    });
    expect(await reader.find(KEY, "ada@example.com")).toEqual({ ok: true, value: "ch_1" });
  });

  it("finds someone who paid as a guest, and a subscription's customer, by their checkout", async () => {
    const session = { customer: null, payment_intent: "pi_1", payment_status: "paid" };
    const guest = stripe({
      "checkout/sessions:ada@example.com": list(session),
      "charges:pi_1": list(charge({ id: "ch_guest" })),
    });
    expect(await guest.reader.find(KEY, "ada@example.com")).toEqual({
      ok: true,
      value: "ch_guest",
    });
    const subscriber = stripe({
      "checkout/sessions:ada@example.com": list({
        customer: "cus_9",
        payment_intent: null,
        payment_status: "paid",
      }),
      "charges:cus_9": list(charge({ id: "ch_sub" })),
    });
    expect(await subscriber.reader.find(KEY, "ada@example.com")).toEqual({
      ok: true,
      value: "ch_sub",
    });
    const unpaid = stripe({
      "checkout/sessions:ada@example.com": list({ ...session, payment_status: "unpaid" }),
      "charges:pi_1": list(charge()),
    });
    expect(await unpaid.reader.find(KEY, "ada@example.com")).toEqual({ ok: true, value: null });
  });

  it.each([
    ["refunded in full", { refunded: true }],
    ["disputed", { disputed: true }],
    ["free", { amount: 0 }],
    ["only held, never taken", { captured: false }],
    ["pending", { status: "pending" }],
    ["failed", { status: "failed", paid: false }],
  ])("doesn't count a payment that is %s", async (_, over) => {
    const { reader } = stripe({
      "customers:ada@example.com": list({ id: "cus_1" }),
      "charges:cus_1": list(charge(over)),
      "charges/ch_1": charge(over),
    });
    expect(await reader.find(KEY, "ada@example.com")).toEqual({ ok: true, value: null });
    expect(await reader.stands(KEY, "ch_1")).toEqual({ ok: true, value: false });
  });

  it("asks a bounded number of times, however many customers share the email", async () => {
    const { reader, asked } = stripe({
      "customers:ada@example.com": list(
        ...Array.from({ length: 100 }, (_, i) => ({ id: `cus_${i}` })),
      ),
    });
    expect(await reader.find(KEY, "ada@example.com")).toEqual({ ok: true, value: null });
    expect(asked.length).toBeLessThanOrEqual(9);
  });

  it("tells a refused key and no answer from no payment", async () => {
    const customers = (answer: unknown) => stripe({ "customers:ada@example.com": answer }).reader;
    const refused = { ok: false, problem: "refused" };
    const unavailable = { ok: false, problem: "unavailable" };
    expect(await customers(401).find(KEY, "ada@example.com")).toEqual(refused);
    expect(await customers(403).find(KEY, "ada@example.com")).toEqual(refused);
    for (const answer of [429, 500, 302, { odd: true }, new Error("down")])
      expect(await customers(answer).find(KEY, "ada@example.com")).toEqual(unavailable);
    expect(await customers(400).find(KEY, "ada@example.com")).toEqual({ ok: true, value: null });
  });
});

describe("a payment found before", () => {
  it("stands until it is refunded in full, and not in another account", async () => {
    const { reader } = stripe({
      "charges/ch_1": charge(),
      "charges/ch_2": 404,
      "charges/ch_3": 500,
    });
    expect(await reader.stands(KEY, "ch_1")).toEqual({ ok: true, value: true });
    expect(await reader.stands(KEY, "ch_2")).toEqual({ ok: true, value: false });
    expect(await reader.stands(KEY, "ch_3")).toEqual({ ok: false, problem: "unavailable" });
  });
});

describe("a pasted key", () => {
  const live = { allowTest: false };
  it("is a restricted one, in live mode", () => {
    expect(stripeKeyProblem("rk_live_abcdefghij1234567890", live)).toBeNull();
    expect(stripeKeyProblem(KEY, { allowTest: true })).toBeNull();
    expect(stripeKeyProblem(KEY, live)).toMatch(/test key/);
    expect(stripeKeyProblem("sk_live_abcdefghij1234567890", live)).toMatch(/move money/);
    expect(stripeKeyProblem("pk_live_abcdefghij1234567890", live)).toMatch(/publishable/);
    for (const odd of ["", "hello", "rk_live_", "rk_live_abc def ghi jkl", "rk_live_abcdefghij\n1"])
      expect(stripeKeyProblem(odd, live)).toMatch(/rk_live_/);
  });

  it("is tried on everything it must read", async () => {
    expect(await stripe({}).reader.checkKey(KEY)).toEqual({ ok: true });
    expect(await stripe({ charges: 403, "checkout/sessions": 403 }).reader.checkKey(KEY)).toEqual({
      ok: false,
      problem: "unfit",
      message: missingMessage("stripe", ["Charges", "Checkout Sessions"]),
    });
    expect(await stripe({ customers: 401 }).reader.checkKey(KEY)).toEqual({
      ok: false,
      problem: "refused",
    });
    expect(await stripe({ charges: new Error("down") }).reader.checkKey(KEY)).toEqual({
      ok: false,
      problem: "unavailable",
    });
    expect(missingMessage("stripe", ["Charges"])).toContain(
      "can't read Charges. In Stripe, set it to Read",
    );
    expect(missingMessage("stripe", ["Customers", "Charges"])).toContain("Customers and Charges");
  });
});
