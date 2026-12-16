import { sql } from "drizzle-orm";
import { check, pgTable, primaryKey, text, timestamp, unique } from "drizzle-orm/pg-core";
import { user } from "./auth.ts";

// Billing (Phase 6; ARCHITECTURE.md, Billing). The account pays, not the workspace (owner,
// 2026-12-16): one row each per person, and every workspace they own has their plan. Not
// tenant tables: they belong to a person, found from the session (tenant.test.ts).

// The person's customer at the payment provider, made just before their first checkout so
// the customer portal can be opened for them.
export const billingCustomer = pgTable(
  "billing_customer",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    providerCustomerId: text("provider_customer_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("billing_customer_provider_customer_unique").on(t.provider, t.providerCustomerId)],
);

// The person's subscription, written from the provider's webhooks (Phase 6 slice 2). A
// workspace's plan is its owner's (workspace.ts, core planOf), never read live from the
// provider. Status and plan repeat core billing.ts's lists.
export const subscription = pgTable(
  "subscription",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => user.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    providerCustomerId: text("provider_customer_id").notNull(),
    providerSubscriptionId: text("provider_subscription_id").notNull(),
    planKey: text("plan_key").notNull(),
    status: text("status").notNull(),
    currentPeriodEnd: timestamp("current_period_end", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique("subscription_provider_subscription_unique").on(t.provider, t.providerSubscriptionId),
    check("subscription_plan_key", sql`${t.planKey} in ('starter', 'pro')`),
    check(
      "subscription_status",
      sql`${t.status} in ('pending', 'active', 'on_hold', 'paused', 'cancelled', 'failed', 'expired', 'past_due')`,
    ),
  ],
);

// One row per webhook event handled (Phase 6 slice 2), keyed by the provider's delivery id
// (`webhook-id`, the same on every retry), so an event changes a plan once. Only the id and
// type: the body names the customer and their email, which we do not keep.
export const billingEvent = pgTable(
  "billing_event",
  {
    provider: text("provider").notNull(),
    eventId: text("event_id").notNull(),
    type: text("type").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [primaryKey({ columns: [t.provider, t.eventId] })],
);
