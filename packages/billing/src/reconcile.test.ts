import {
  type BillingProvider,
  NEEDED_BILLING_EVENTS,
  type ProviderSubscription,
} from "@papertwig/core/billing";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type Alert, type CheckDeps, checkBilling } from "./reconcile.ts";
import type { WebhookStore } from "./webhook.ts";

const SUB: ProviderSubscription = {
  subscriptionId: "sub_1",
  customerId: "cus_1",
  planKey: "pro",
  interval: "monthly",
  status: "active",
  currentPeriodEnd: new Date("2027-01-16T00:00:00Z"),
  cancelAtPeriodEnd: false,
  scheduledChange: null,
  extraDomains: 0,
};

const URL = "https://papertwig.com/api/billing/dodo";
const NOW = new Date("2026-12-16T12:03:00Z");

function provider(overrides: Partial<BillingProvider> = {}): BillingProvider {
  return {
    name: "dodo",
    createCustomer: vi.fn(),
    createCheckout: vi.fn(),
    createPortal: vi.fn(),
    verifyWebhook: vi.fn(),
    getSubscription: vi.fn(async (id: string) => ({
      ok: true as const,
      subscription: { ...SUB, subscriptionId: id },
    })),
    subscriptionOfPayment: vi.fn(),
    previewChange: vi.fn(),
    changePlan: vi.fn(),
    setExtraDomains: vi.fn(),
    previewExtraDomains: vi.fn(),
    cancelScheduledChange: vi.fn(),
    resume: vi.fn(),
    paymentOutcome: vi.fn(),
    subscriptionsOf: vi.fn(async () => ({ ok: true as const, subscriptionIds: [] })),
    webhookEndpoint: vi.fn(async () => ({
      ok: true as const,
      endpoint: { disabled: false, eventTypes: null },
    })),
    ...overrides,
  };
}

function store(save: WebhookStore["save"] = vi.fn(async () => "unchanged" as const)): WebhookStore {
  return {
    record: vi.fn(),
    lock: vi.fn(async () => {}),
    userOf: vi.fn(async () => "user-1"),
    pendingUpgrade: vi.fn(async () => null),
    markPending: vi.fn(),
    save,
  };
}

function deps(overrides: Partial<CheckDeps> = {}, s = store()) {
  const alerts: Alert[] = [];
  const marked: unknown[] = [];
  const d: CheckDeps = {
    provider: provider(),
    transaction: (fn) => fn(s),
    now: () => NOW,
    webhookUrl: URL,
    checkEndpoint: false,
    subscriptionsToCheck: vi.fn(async () => ["sub_1", "sub_2"]),
    customersToCheck: vi.fn(async () => []),
    markChecked: vi.fn(async (target) => {
      marked.push(target);
    }),
    alert: vi.fn(async (alert) => {
      alerts.push(alert);
    }),
    ...overrides,
  };
  return { d, alerts, marked };
}

beforeEach(() => {
  for (const level of ["log", "warn", "error"] as const) {
    vi.spyOn(console, level).mockImplementation(() => {});
  }
});
afterEach(() => vi.restoreAllMocks());

describe("checkBilling", () => {
  it("reads each due subscription again and stays quiet when ours matches", async () => {
    const { d, alerts, marked } = deps();
    const report = await checkBilling(d);
    expect(report).toMatchObject({ checked: 2, fixed: [], found: [], unread: 0, alerts: [] });
    expect(d.subscriptionsToCheck).toHaveBeenCalledWith(NOW, 5);
    expect(marked).toEqual([{ subscriptionId: "sub_1" }, { subscriptionId: "sub_2" }]);
    expect(alerts).toEqual([]);
  });

  it("fixes a subscription ours had wrong and emails what it found", async () => {
    const save = vi.fn(async (_user: string, state: { providerSubscriptionId: string }) =>
      state.providerSubscriptionId === "sub_2" ? ("saved" as const) : ("unchanged" as const),
    );
    const { d, alerts } = deps({}, store(save));
    const report = await checkBilling(d);
    expect(report.fixed).toEqual(["sub_2"]);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({
      kind: "missed_events",
      subject: "Billing check fixed 1 subscription",
    });
    expect(alerts[0]?.lines.join(" ")).toContain("Out of date: sub_2");
  });

  it("finds a checkout's subscription whose webhook never came", async () => {
    const save = vi.fn(async () => "saved" as const);
    const p = provider({
      subscriptionsOf: vi.fn(async () => ({
        ok: true as const,
        subscriptionIds: ["sub_new", "sub_old"],
      })),
    });
    const { d, alerts, marked } = deps(
      {
        provider: p,
        subscriptionsToCheck: vi.fn(async () => []),
        customersToCheck: vi.fn(async () => ["cus_9"]),
      },
      store(save),
    );
    const report = await checkBilling(d);
    expect(report.found).toEqual(["sub_new"]);
    expect(p.getSubscription).toHaveBeenCalledWith("sub_new");
    expect(p.getSubscription).toHaveBeenCalledTimes(1);
    expect(marked).toEqual([{ customerId: "cus_9" }]);
    expect(alerts[0]?.lines.join(" ")).toContain("Never saved after checkout: sub_new");
  });

  it("leaves a checkout that was never paid alone", async () => {
    const { d, alerts } = deps({
      subscriptionsToCheck: vi.fn(async () => []),
      customersToCheck: vi.fn(async () => ["cus_9"]),
    });
    const report = await checkBilling(d);
    expect(report).toMatchObject({ checked: 1, found: [], unread: 0 });
    expect(alerts).toEqual([]);
  });

  it("marks a subscription that can't be read, so it can't hold up the rest", async () => {
    const p = provider({
      getSubscription: vi.fn(async () => ({ ok: false as const, error: "unavailable" as const })),
    });
    const { d, marked } = deps({
      provider: p,
      subscriptionsToCheck: vi.fn(async () => ["sub_1"]),
      customersToCheck: vi.fn(async () => ["cus_9"]),
    });
    const report = await checkBilling(d);
    expect(report.unread).toBe(1);
    expect(marked).toEqual([{ subscriptionId: "sub_1" }, { customerId: "cus_9" }]);
  });

  it("emails when every read failed, not when one did", async () => {
    const down = provider({
      getSubscription: vi.fn(async () => ({ ok: false as const, error: "unavailable" as const })),
    });
    const all = deps({ provider: down });
    expect((await checkBilling(all.d)).alerts).toEqual(["check_failed"]);

    let first = true;
    const flaky = provider({
      getSubscription: vi.fn(async (id: string) => {
        if (first) {
          first = false;
          return { ok: false as const, error: "unavailable" as const };
        }
        return { ok: true as const, subscription: { ...SUB, subscriptionId: id } };
      }),
    });
    const one = deps({ provider: flaky });
    const report = await checkBilling(one.d);
    expect(report.unread).toBe(1);
    expect(report.alerts).toEqual([]);
  });

  it("checks the endpoint only when asked", async () => {
    const p = provider();
    await checkBilling(deps({ provider: p }).d);
    expect(p.webhookEndpoint).not.toHaveBeenCalled();
    await checkBilling(deps({ provider: p, checkEndpoint: true }).d);
    expect(p.webhookEndpoint).toHaveBeenCalledWith(URL);
  });

  it.each([
    { endpoint: null, subject: "Billing webhook endpoint is missing" },
    {
      endpoint: { disabled: true, eventTypes: null },
      subject: "Billing webhook endpoint is disabled",
    },
    {
      endpoint: { disabled: false, eventTypes: ["subscription.active"] },
      subject: "Billing webhook endpoint is missing events",
    },
  ])("emails when the endpoint is wrong: $subject", async ({ endpoint, subject }) => {
    const p = provider({ webhookEndpoint: vi.fn(async () => ({ ok: true as const, endpoint })) });
    const { d, alerts } = deps({ provider: p, checkEndpoint: true });
    await checkBilling(d);
    expect(alerts).toEqual([expect.objectContaining({ kind: "endpoint", subject })]);
  });

  it("is quiet about an endpoint sending every needed event", async () => {
    const p = provider({
      webhookEndpoint: vi.fn(async () => ({
        ok: true as const,
        endpoint: { disabled: false, eventTypes: [...NEEDED_BILLING_EVENTS] },
      })),
    });
    const { d, alerts } = deps({ provider: p, checkEndpoint: true });
    await checkBilling(d);
    expect(alerts).toEqual([]);
  });

  it("finishes the run when the alert email fails", async () => {
    const save = vi.fn(async () => "saved" as const);
    const { d } = deps(
      {
        alert: vi.fn(async () => {
          throw new Error("resend down");
        }),
      },
      store(save),
    );
    const report = await checkBilling(d);
    expect(report).toMatchObject({ fixed: ["sub_1", "sub_2"], alerts: ["missed_events"] });
  });
});
