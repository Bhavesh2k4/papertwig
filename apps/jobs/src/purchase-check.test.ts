import { PURCHASES_CHECK } from "@papertwig/core/purchase";
import type { PurchaseToCheck } from "@papertwig/db/purchase-check";
import { log } from "@papertwig/platform/log";
import { describe, expect, it, vi } from "vitest";
import { checkPurchases, PURCHASES_RUN } from "./purchase-check.ts";

// Phase 10: "Verified purchase", with Stripe and the database as stand-ins.

const due = (n: number, over: Partial<PurchaseToCheck> = {}): PurchaseToCheck[] =>
  Array.from({ length: n }, (_, i) => ({
    id: `t-${i}`,
    email: `buyer${i}@example.com`,
    purchaseId: null,
    connectionId: `c-${i}`,
    provider: "stripe",
    secret: "sealed",
    ...over,
  }));
const charge = (over = {}) => ({
  id: "ch_1",
  status: "succeeded",
  paid: true,
  captured: true,
  refunded: false,
  disputed: false,
  amount: 100,
  ...over,
});

/** Stripe where `buyers` have paid, `ch_1` is as given, or every answer is `status`. */
function stripe(buyers: string[], known: object = charge(), status = 200) {
  return vi.fn(async (raw: string) => {
    if (status !== 200) return new Response("{}", { status });
    const url = new URL(raw);
    if (url.pathname.endsWith("/charges/ch_1")) return Response.json(known);
    const email = url.searchParams.get("email");
    if (email) return Response.json({ data: buyers.includes(email) ? [{ id: "cus_1" }] : [] });
    const paid = url.searchParams.has("customer");
    return Response.json({ data: paid ? [charge({ id: "ch_new" })] : [] });
  });
}

function deps(rows: PurchaseToCheck[], fetch: ReturnType<typeof stripe>) {
  return {
    due: vi.fn(async () => rows),
    open: vi.fn(async () => "rk_live_secret"),
    fetch,
    save: vi.fn(async (one: PurchaseToCheck, found: string | null) => ({
      purchase: found ? ("paid" as const) : ("none" as const),
      jobIds: found ? [`wall-${one.id}`] : [],
    })),
    failed: vi.fn(async (_id: string, _problem: "refused" | "unavailable") => ["mail"]),
    dropRefused: vi.fn(async () => ({ projects: 0, jobIds: [] as string[] })),
    later: vi.fn(),
  };
}

describe("checkPurchases", () => {
  it("saves who has paid and who hasn't, and queues the walls", async () => {
    const d = deps(due(2), stripe(["buyer0@example.com"]));
    await checkPurchases(d);
    expect(d.save.mock.calls.map(([one, found]) => [one.id, found])).toEqual([
      ["t-0", "ch_new"],
      ["t-1", null],
    ]);
    expect(d.later.mock.calls).toEqual([[{ id: "wall-t-0" }, 0]]);
    expect(d.failed).not.toHaveBeenCalled();
  });

  it("keeps a payment that stands, and looks for another once it is refunded", async () => {
    const [one] = due(1, { purchaseId: "ch_1" });
    if (!one) throw new Error("none due");
    const stands = deps([one], stripe([]));
    await checkPurchases(stands);
    expect(stands.fetch).toHaveBeenCalledTimes(1);
    expect(stands.save).toHaveBeenCalledWith(one, "ch_1");

    const refunded = deps([one], stripe([], charge({ refunded: true })));
    await checkPurchases(refunded);
    expect(refunded.save).toHaveBeenCalledWith(one, null);

    const again = deps([one], stripe(["buyer0@example.com"], charge({ refunded: true })));
    await checkPurchases(again);
    expect(again.save).toHaveBeenCalledWith(one, "ch_new");
  });

  it.each([
    [401, "refused"],
    [500, "unavailable"],
  ])(
    "changes nothing on %i, and leaves that key alone but asks for the others",
    async (status, problem) => {
      const same = due(2, { connectionId: "c-same" });
      const d = deps(same, stripe([], charge(), status));
      await checkPurchases(d);
      expect(d.save).not.toHaveBeenCalled();
      expect(d.failed.mock.calls).toEqual([["c-same", problem]]);
      expect(d.later.mock.calls).toEqual([[{ id: "mail" }, 0]]);

      const others = deps(due(2), stripe([], charge(), status));
      await checkPurchases(others);
      expect(others.failed).toHaveBeenCalledTimes(2);
    },
  );

  it("starts another run after a full one, and rebuilds walls whose marks were dropped", async () => {
    const d = deps(due(PURCHASES_RUN), stripe([]));
    d.dropRefused.mockResolvedValue({ projects: 1, jobIds: ["wall-old"] });
    await checkPurchases(d);
    expect(d.later.mock.calls).toEqual([
      [{ id: "wall-old" }, 0],
      [PURCHASES_CHECK, 0],
    ]);
  });

  it("never asks more than Workers Free allows in a run, nor logs an email or key", async () => {
    const info = vi.spyOn(log, "info").mockImplementation(() => {});
    const d = deps(
      due(PURCHASES_RUN, { purchaseId: "ch_1" }),
      stripe([], charge({ refunded: true })),
    );
    await checkPurchases(d);
    expect(d.fetch.mock.calls.length).toBeLessThan(50);
    expect(JSON.stringify(info.mock.calls)).not.toMatch(/example\.com|rk_live|ch_/);
    info.mockRestore();
  });
});
