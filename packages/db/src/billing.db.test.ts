import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Client } from "pg";
import { uuidv7 } from "uuidv7";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  getBillingCustomer,
  getSubscriptionDetails,
  getSubscriptionPlan,
  markPendingUpgrade,
  pendingUpgradeOf,
  saveBillingCustomer,
} from "./billing.ts";
import type { Db } from "./outbox.ts";
import { member, organization, user } from "./schema/auth.ts";
import { billingCustomer, subscription } from "./schema/billing.ts";
import type { WorkspaceId } from "./tenant.ts";
import { createTestDatabase } from "./test-database.ts";
import { ensureWorkspace, findWorkspace, workspacePlan } from "./workspace.ts";

// Billing rows (Phase 6 slice 1). The account pays, not the workspace (owner, 2026-12-16):
// one person never reads or writes another's rows, and a workspace's plan is its owner's.

let drop: () => Promise<void>;
let client: Client;
let db: Db;

type Person = { userId: string; ws: WorkspaceId };

async function newUser(): Promise<string> {
  const userId = uuidv7();
  await db
    .insert(user)
    .values({ id: userId, name: "Test", email: `${userId}@example.test`, emailVerified: true });
  return userId;
}

async function person(): Promise<Person> {
  const userId = await newUser();
  return { userId, ws: (await ensureWorkspace(db, userId)).id };
}

async function subscribe(userId: string, planKey: string, status: string): Promise<void> {
  await db.insert(subscription).values({
    userId,
    provider: "dodo",
    providerCustomerId: `cus_${uuidv7()}`,
    providerSubscriptionId: `sub_${uuidv7()}`,
    planKey,
    status,
  });
}

beforeAll(async () => {
  const made = await createTestDatabase();
  drop = made.drop;
  client = new Client({ connectionString: made.url });
  await client.connect();
  db = drizzle(client);
});

afterAll(async () => {
  await client.end();
  await drop();
});

describe("billing customer", () => {
  it("is none until saved, then the saved one", async () => {
    const a = await person();
    expect(await getBillingCustomer(a.userId, db)).toBeNull();
    const saved = await saveBillingCustomer(a.userId, db, {
      provider: "dodo",
      providerCustomerId: "cus_a",
    });
    expect(saved).toEqual({ provider: "dodo", providerCustomerId: "cus_a" });
    expect(await getBillingCustomer(a.userId, db)).toEqual(saved);
  });

  it("keeps the first customer when a second is saved", async () => {
    const a = await person();
    await saveBillingCustomer(a.userId, db, { provider: "dodo", providerCustomerId: "cus_first" });
    const again = await saveBillingCustomer(a.userId, db, {
      provider: "dodo",
      providerCustomerId: "cus_second",
    });
    expect(again.providerCustomerId).toBe("cus_first");
  });

  it("keeps the first of two saved at once", async () => {
    const a = await person();
    const [one, two] = await Promise.all([
      saveBillingCustomer(a.userId, db, { provider: "dodo", providerCustomerId: "cus_one" }),
      saveBillingCustomer(a.userId, db, { provider: "dodo", providerCustomerId: "cus_two" }),
    ]);
    expect(one).toEqual(two);
    const rows = await db
      .select()
      .from(billingCustomer)
      .where(eq(billingCustomer.userId, a.userId));
    expect(rows).toHaveLength(1);
  });

  it("person A cannot read B's customer, and saving for A leaves B's alone", async () => {
    const a = await person();
    const b = await person();
    await saveBillingCustomer(b.userId, db, { provider: "dodo", providerCustomerId: "cus_b" });
    expect(await getBillingCustomer(a.userId, db)).toBeNull();
    await saveBillingCustomer(a.userId, db, { provider: "dodo", providerCustomerId: "cus_a2" });
    expect((await getBillingCustomer(b.userId, db))?.providerCustomerId).toBe("cus_b");
    expect((await getBillingCustomer(a.userId, db))?.providerCustomerId).toBe("cus_a2");
  });

  it("one provider customer cannot belong to two people", async () => {
    const a = await person();
    const b = await person();
    await saveBillingCustomer(a.userId, db, { provider: "dodo", providerCustomerId: "cus_shared" });
    await expect(
      saveBillingCustomer(b.userId, db, { provider: "dodo", providerCustomerId: "cus_shared" }),
    ).rejects.toThrow();
  });

  it("stays when the workspace is deleted, and goes with the person", async () => {
    const a = await person();
    await saveBillingCustomer(a.userId, db, { provider: "dodo", providerCustomerId: "cus_kept" });
    await db.delete(organization).where(eq(organization.id, a.ws));
    expect((await getBillingCustomer(a.userId, db))?.providerCustomerId).toBe("cus_kept");
    await db.delete(user).where(eq(user.id, a.userId));
    expect(await getBillingCustomer(a.userId, db)).toBeNull();
  });
});

describe("subscription and plan", () => {
  it("a new workspace is on Free with no subscription", async () => {
    const a = await person();
    expect((await findWorkspace(db, a.userId))?.plan).toBe("free");
    expect(await workspacePlan(db, a.ws)).toBe("free");
    expect(await getSubscriptionPlan(a.userId, db)).toBeNull();
  });

  it("the owner's active subscription gives the workspace its plan everywhere", async () => {
    const a = await person();
    await subscribe(a.userId, "pro", "active");
    expect((await findWorkspace(db, a.userId))?.plan).toBe("pro");
    expect((await ensureWorkspace(db, a.userId)).plan).toBe("pro");
    expect(await workspacePlan(db, a.ws)).toBe("pro");
    expect(await getSubscriptionPlan(a.userId, db)).toEqual({ planKey: "pro", status: "active" });
  });

  it.each(["on_hold", "paused", "cancelled", "failed", "expired"])(
    "a %s subscription without a failed payment is Free",
    async (status) => {
      const a = await person();
      await subscribe(a.userId, "starter", status);
      expect((await findWorkspace(db, a.userId))?.plan).toBe("free");
      expect(await workspacePlan(db, a.ws)).toBe("free");
    },
  );

  it("a first checkout still processing gives its plan for three days, then Free", async () => {
    const a = await person();
    await subscribe(a.userId, "starter", "pending");
    expect(await workspacePlan(db, a.ws)).toBe("starter");
    await db
      .update(subscription)
      .set({ statusSince: new Date(Date.now() - 3 * 24 * 60 * 60 * 1000) })
      .where(eq(subscription.userId, a.userId));
    expect((await findWorkspace(db, a.userId))?.plan).toBe("free");
  });

  it("person B's subscription gives A nothing, and A cannot read it", async () => {
    const a = await person();
    const b = await person();
    await subscribe(b.userId, "pro", "active");
    expect((await findWorkspace(db, a.userId))?.plan).toBe("free");
    expect(await workspacePlan(db, a.ws)).toBe("free");
    expect(await getSubscriptionPlan(a.userId, db)).toBeNull();
    expect(await workspacePlan(db, b.ws)).toBe("pro");
  });

  it("a member's workspace has the owner's plan, not the member's", async () => {
    const owner = await person();
    const guest = await newUser();
    await db.insert(member).values({
      id: uuidv7(),
      organizationId: owner.ws,
      userId: guest,
      role: "member",
      createdAt: new Date(),
    });
    // The guest's own Pro plan does not lift the owner's workspace.
    await subscribe(guest, "pro", "active");
    expect((await findWorkspace(db, guest))?.plan).toBe("free");
    expect(await workspacePlan(db, owner.ws)).toBe("free");
    // The owner's Starter does.
    await subscribe(owner.userId, "starter", "active");
    expect((await findWorkspace(db, guest))?.plan).toBe("starter");
    expect(await workspacePlan(db, owner.ws)).toBe("starter");
  });

  it("deleting the workspace leaves the subscription, so the next one has the plan", async () => {
    const a = await person();
    await subscribe(a.userId, "starter", "active");
    await db.delete(organization).where(eq(organization.id, a.ws));
    const next = await ensureWorkspace(db, a.userId);
    expect(next.id).not.toBe(a.ws);
    expect(next.plan).toBe("starter");
  });

  it("refuses a plan or status that is not ours", async () => {
    const a = await person();
    await expect(subscribe(a.userId, "free", "active")).rejects.toThrow();
    await expect(subscribe(a.userId, "enterprise", "active")).rejects.toThrow();
    await expect(subscribe(a.userId, "pro", "trialing")).rejects.toThrow();
  });

  it("one subscription per person", async () => {
    const a = await person();
    await subscribe(a.userId, "starter", "active");
    await expect(subscribe(a.userId, "pro", "active")).rejects.toThrow();
  });
});

describe("subscription details", () => {
  it("none without a subscription; A cannot read B's", async () => {
    const a = await person();
    const b = await person();
    await subscribe(b.userId, "pro", "active");
    expect(await getSubscriptionDetails(a.userId, db)).toBeNull();
    expect((await getSubscriptionDetails(b.userId, db))?.planKey).toBe("pro");
  });

  it("gives the plan, interval, cancel and waiting switch", async () => {
    const a = await person();
    const at = new Date("2027-12-16T00:00:00Z");
    await db.insert(subscription).values({
      userId: a.userId,
      provider: "dodo",
      providerCustomerId: `cus_${uuidv7()}`,
      providerSubscriptionId: "sub_details",
      planKey: "pro",
      status: "active",
      interval: "yearly",
      currentPeriodEnd: at,
      cancelAtPeriodEnd: true,
      scheduledPlanKey: "starter",
      scheduledInterval: "monthly",
      scheduledAt: at,
      extraDomains: 3,
      scheduledExtraDomains: 0,
      extraSeats: 2,
      scheduledExtraSeats: 2,
    });
    expect(await getSubscriptionDetails(a.userId, db)).toEqual({
      providerSubscriptionId: "sub_details",
      status: "active",
      planKey: "pro",
      current: { plan: "pro", interval: "yearly" },
      currentPeriodEnd: at,
      cancelAtPeriodEnd: true,
      scheduledChange: { plan: "starter", interval: "monthly", at, extraDomains: 0, extraSeats: 2 },
      extraDomains: 3,
      extraSeats: 2,
      entitlement: {
        planKey: "pro",
        status: "active",
        statusSince: expect.any(Date),
        paymentFailedAt: null,
        pendingUpgrade: null,
      },
      upgradeFailed: null,
    });
  });

  it("has no current choice before the interval is known (saved before slice 4)", async () => {
    const a = await person();
    await subscribe(a.userId, "starter", "active");
    expect(await getSubscriptionDetails(a.userId, db)).toMatchObject({
      current: null,
      cancelAtPeriodEnd: false,
      scheduledChange: null,
    });
  });

  it("refuses an unknown interval, and a waiting switch missing a part", async () => {
    const row = (userId: string) => ({
      userId,
      provider: "dodo",
      providerCustomerId: `cus_${uuidv7()}`,
      providerSubscriptionId: `sub_${uuidv7()}`,
      planKey: "pro",
      status: "active",
    });
    const a = await person();
    await expect(
      db.insert(subscription).values({ ...row(a.userId), interval: "weekly" }),
    ).rejects.toThrow();
    await expect(
      db.insert(subscription).values({ ...row(a.userId), scheduledPlanKey: "starter" }),
    ).rejects.toThrow();
    await expect(
      db.insert(subscription).values({
        ...row(a.userId),
        scheduledPlanKey: "free",
        scheduledInterval: "monthly",
        scheduledAt: new Date(),
        scheduledExtraDomains: 0,
        scheduledExtraSeats: 0,
      }),
    ).rejects.toThrow();
  });

  it("refuses negative extras, and waiting extras without a waiting switch", async () => {
    const a = await person();
    const row = {
      userId: a.userId,
      provider: "dodo",
      providerCustomerId: `cus_${uuidv7()}`,
      providerSubscriptionId: `sub_${uuidv7()}`,
      planKey: "pro",
      status: "active",
    };
    await expect(db.insert(subscription).values({ ...row, extraDomains: -1 })).rejects.toThrow();
    await expect(db.insert(subscription).values({ ...row, extraSeats: -1 })).rejects.toThrow();
    await expect(
      db.insert(subscription).values({ ...row, scheduledExtraDomains: 1 }),
    ).rejects.toThrow();
    await expect(
      db.insert(subscription).values({ ...row, scheduledExtraSeats: 1 }),
    ).rejects.toThrow();
    await expect(
      db.insert(subscription).values({
        ...row,
        scheduledPlanKey: "pro",
        scheduledInterval: "monthly",
        scheduledAt: new Date(),
      }),
    ).rejects.toThrow();
  });
});

describe("payment waits (owner, 2026-12-16)", () => {
  const row = (userId: string) => ({
    userId,
    provider: "dodo",
    providerCustomerId: `cus_${uuidv7()}`,
    providerSubscriptionId: `sub_${uuidv7()}`,
    planKey: "starter",
    status: "active",
  });

  it("refuses an upgrade or a failed-upgrade note missing a part, or not ours", async () => {
    const a = await person();
    await expect(
      db.insert(subscription).values({ ...row(a.userId), pendingPlanKey: "pro" }),
    ).rejects.toThrow();
    await expect(
      db.insert(subscription).values({
        ...row(a.userId),
        pendingPlanKey: "enterprise",
        pendingInterval: "monthly",
        pendingPaymentId: "pay_1",
        pendingSince: new Date(),
      }),
    ).rejects.toThrow();
    await expect(
      db.insert(subscription).values({ ...row(a.userId), upgradeFailedPlanKey: "pro" }),
    ).rejects.toThrow();
  });

  it("an upgrade waiting for its payment gives the new plan; A's never reaches B", async () => {
    const a = await person();
    const b = await person();
    const aRow = row(a.userId);
    await db.insert(subscription).values(aRow);
    await db.insert(subscription).values(row(b.userId));
    await db.transaction((tx) =>
      markPendingUpgrade(tx, "dodo", aRow.providerSubscriptionId, {
        plan: "pro",
        interval: "yearly",
        paymentId: "pay_1",
        since: new Date(),
      }),
    );
    expect(await workspacePlan(db, a.ws)).toBe("pro");
    expect(await workspacePlan(db, b.ws)).toBe("starter");
    expect(await db.transaction((tx) => pendingUpgradeOf(tx, a.userId))).toMatchObject({
      providerSubscriptionId: aRow.providerSubscriptionId,
      plan: "pro",
      interval: "yearly",
      paymentId: "pay_1",
    });
    expect(await db.transaction((tx) => pendingUpgradeOf(tx, b.userId))).toBeNull();
  });
});
