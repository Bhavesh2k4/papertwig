import { describe, expect, it } from "vitest";
import { dodoKeyProblem, dodoReader } from "./dodo-purchase.ts";
import { missingMessage } from "./purchase.ts";

const LIVE = "dodo_live_AbCd1234.notarealsecret";
const TEST = "dodo_test_AbCd1234.notarealsecret";
const payment = (over: object = {}) => ({
  payment_id: "pay_1",
  status: "succeeded",
  total_amount: 1900,
  refund_status: null,
  dispute_status: null,
  ...over,
});
/** One payment asked for by its id has its disputes, not their status. */
const one = (over: object = {}) => ({
  ...payment(),
  dispute_status: undefined,
  disputes: [],
  ...over,
});
const me = (scopes: string[], allowed_cidrs: string[] = []) => ({
  business_id: "bus_1",
  live_mode: true,
  credential: { type: "api_key", scopes, allowed_cidrs },
});
const READ = ["customers:read", "payments:read"];

/** Dodo with these answers by path and the parameter that picks them; empty lists otherwise. */
function dodo(answers: Record<string, unknown>) {
  const asked: { url: URL; init: RequestInit }[] = [];
  const reader = dodoReader(async (link, init) => {
    const url = new URL(link);
    asked.push({ url, init });
    const by = url.searchParams.get("email") ?? url.searchParams.get("customer_id");
    const path = url.pathname.slice(1);
    const answer = answers[by ? `${path}:${by}` : path] ?? { items: [] };
    if (answer instanceof Error) throw answer;
    return typeof answer === "number"
      ? Response.json({ code: "X" }, { status: answer })
      : Response.json(answer);
  });
  return { reader, asked };
}
const items = (...rows: object[]) => ({ items: rows });

describe("finding a payment by email", () => {
  it("finds a customer's payment, asking only Dodo, with the key and only to read", async () => {
    const answers = {
      "customers:ada@example.com": items({ customer_id: "cus_1" }),
      "payments:cus_1": items(payment({ payment_id: "pay_0", refund_status: "full" }), payment()),
    };
    for (const [key, host] of [
      [LIVE, "https://live.dodopayments.com"],
      [TEST, "https://test.dodopayments.com"],
    ] as const) {
      const { reader, asked } = dodo(answers);
      expect(await reader.find(key, "ada@example.com")).toEqual({ ok: true, value: "pay_1" });
      for (const { url, init } of asked) {
        expect(url.origin).toBe(host);
        expect(init.method).toBeUndefined();
        expect(init.redirect).toBe("manual");
        expect(new Headers(init.headers).get("authorization")).toBe(`Bearer ${key}`);
      }
    }
  });

  it("finds a customer saved with a capital first letter", async () => {
    const { reader } = dodo({
      "customers:Ada@example.com": items({ customer_id: "cus_2" }),
      "payments:cus_2": items(payment({ refund_status: "partial" })),
    });
    expect(await reader.find(LIVE, "ada@example.com")).toEqual({ ok: true, value: "pay_1" });
  });

  it.each([
    ["refunded in full", { refund_status: "full" }, {}],
    ["disputed", { dispute_status: "dispute_opened" }, { disputes: [{ dispute_id: "dp_1" }] }],
    ["free", { total_amount: 0 }, {}],
    ["failed", { status: "failed" }, {}],
    ["still under way", { status: null }, {}],
  ])("doesn't count a payment that is %s", async (_, listed, alone) => {
    const { reader } = dodo({
      "customers:ada@example.com": items({ customer_id: "cus_1" }),
      "payments:cus_1": items(payment(listed)),
      "payments/pay_1": one({ ...listed, ...alone }),
    });
    expect(await reader.find(LIVE, "ada@example.com")).toEqual({ ok: true, value: null });
    expect(await reader.stands(LIVE, "pay_1")).toEqual({ ok: true, value: false });
  });

  it("asks a bounded number of times, however many customers share the email", async () => {
    const { reader, asked } = dodo({
      "customers:ada@example.com": items(
        ...Array.from({ length: 100 }, (_, i) => ({ customer_id: `cus_${i}` })),
      ),
    });
    expect(await reader.find(LIVE, "ada@example.com")).toEqual({ ok: true, value: null });
    expect(asked.length).toBeLessThanOrEqual(7);
  });

  it("tells a refused key and no answer from no payment", async () => {
    const customers = (answer: unknown) => dodo({ "customers:ada@example.com": answer }).reader;
    for (const status of [401, 403])
      expect(await customers(status).find(LIVE, "ada@example.com")).toEqual({
        ok: false,
        problem: "refused",
      });
    for (const answer of [429, 500, 302, { odd: true }, new Error("down")])
      expect(await customers(answer).find(LIVE, "ada@example.com")).toEqual({
        ok: false,
        problem: "unavailable",
      });
    expect(await customers(400).find(LIVE, "ada@example.com")).toEqual({ ok: true, value: null });
  });
});

describe("a payment found before", () => {
  it("stands until it is refunded in full, and not in another account", async () => {
    const { reader } = dodo({
      "payments/pay_1": one({ refund_status: "partial" }),
      "payments/pay_2": 404,
      "payments/pay_3": 500,
    });
    expect(await reader.stands(LIVE, "pay_1")).toEqual({ ok: true, value: true });
    expect(await reader.stands(LIVE, "pay_2")).toEqual({ ok: true, value: false });
    expect(await reader.stands(LIVE, "pay_3")).toEqual({ ok: false, problem: "unavailable" });
  });
});

describe("a pasted key", () => {
  it("is a Dodo one, in live mode", () => {
    const live = { allowTest: false };
    expect(dodoKeyProblem(LIVE, live)).toBeNull();
    expect(dodoKeyProblem(TEST, { allowTest: true })).toBeNull();
    expect(dodoKeyProblem(TEST, live)).toMatch(/test key/);
    for (const odd of [
      "",
      "hello",
      "dodo_live_",
      "dodo_live_abc def ghi jkl",
      "rk_live_abcdefghij12",
    ])
      expect(dodoKeyProblem(odd, live)).toMatch(/dodo_live_/);
  });

  it("must read customers and payments, change nothing and work from anywhere", async () => {
    const check = (answer: unknown) => dodo({ me: answer }).reader.checkKey(LIVE);
    expect(await check(me(READ))).toEqual({ ok: true });
    expect(await check(me([...READ, "products:read"]))).toEqual({ ok: true });
    expect(await check(me(["payments:read"]))).toEqual({
      ok: false,
      problem: "unfit",
      message: missingMessage("dodo", ["Customers"]),
    });
    for (const scopes of [
      ["customers:write", "payments:read"],
      [...READ, "refunds:write"],
    ])
      expect(await check(me(scopes))).toMatchObject({
        problem: "unfit",
        message: expect.stringContaining("change things"),
      });
    expect(await check(me(READ, ["203.0.113.9/32"]))).toMatchObject({
      problem: "unfit",
      message: expect.stringContaining("IP addresses"),
    });
    expect(await check(401)).toEqual({ ok: false, problem: "refused" });
    expect(await check(new Error("down"))).toEqual({ ok: false, problem: "unavailable" });
  });
});
