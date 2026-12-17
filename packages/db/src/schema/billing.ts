import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  integer,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
} from "drizzle-orm/pg-core";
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
    // When the regular check (slice 5) last asked the provider for this customer's
    // subscriptions: a checkout whose webhook never came is found that way.
    checkedAt: timestamp("checked_at", { withTimezone: true }),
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
    // Phase 6 slice 4, for the Plan page. Null for rows saved before it, until the next event.
    interval: text("interval"),
    // Ends at current_period_end instead of renewing; Keep undoes it.
    cancelAtPeriodEnd: boolean("cancel_at_period_end").notNull().default(false),
    // A switch down waiting for the end of the period: all three, or none. With them, the
    // extra custom domains (Phase 6 slice 6) and seats (Phase 6b slice 4) it will have.
    scheduledPlanKey: text("scheduled_plan_key"),
    scheduledInterval: text("scheduled_interval"),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
    scheduledExtraDomains: integer("scheduled_extra_domains"),
    scheduledExtraSeats: integer("scheduled_extra_seats"),
    // Extra custom domains paid for: the add-on's quantity (Phase 6 slice 6).
    extraDomains: integer("extra_domains").notNull().default(0),
    // Extra seats paid for: the add-on's quantity (Phase 6b slice 4).
    extraSeats: integer("extra_seats").notNull().default(0),
    // When the status last changed: a first checkout still processing ("pending") gives its
    // plan for a few days from here (core planOf).
    statusSince: timestamp("status_since", { withTimezone: true }).notNull().defaultNow(),
    // The first failed payment since the plan was last paid for, null once paid again: the
    // plan stays a week from here (core planOf).
    paymentFailedAt: timestamp("payment_failed_at", { withTimezone: true }),
    // An upgrade switched to now, waiting for its payment: all four, or none. The plan is
    // given meanwhile and taken back if the payment fails (core settleUpgrade).
    pendingPlanKey: text("pending_plan_key"),
    pendingInterval: text("pending_interval"),
    pendingPaymentId: text("pending_payment_id"),
    pendingSince: timestamp("pending_since", { withTimezone: true }),
    // The last upgrade whose payment failed, for the Plan page: both, or none.
    upgradeFailedPlanKey: text("upgrade_failed_plan_key"),
    upgradeFailedAt: timestamp("upgrade_failed_at", { withTimezone: true }),
    // When the regular check (slice 5) last compared this row with the provider.
    checkedAt: timestamp("checked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique("subscription_provider_subscription_unique").on(t.provider, t.providerSubscriptionId),
    check("subscription_plan_key", sql`${t.planKey} in ('starter', 'pro')`),
    check("subscription_interval", sql`${t.interval} in ('monthly', 'yearly')`),
    check(
      "subscription_scheduled",
      sql`(${t.scheduledPlanKey} is null and ${t.scheduledInterval} is null and ${t.scheduledAt} is null) or (${t.scheduledPlanKey} in ('starter', 'pro') and ${t.scheduledInterval} in ('monthly', 'yearly') and ${t.scheduledAt} is not null)`,
    ),
    check("subscription_extra_domains", sql`${t.extraDomains} between 0 and 1000`),
    check(
      "subscription_scheduled_extra_domains",
      sql`(${t.scheduledPlanKey} is null) = (${t.scheduledExtraDomains} is null) and coalesce(${t.scheduledExtraDomains}, 0) between 0 and 1000`,
    ),
    check("subscription_extra_seats", sql`${t.extraSeats} between 0 and 1000`),
    check(
      "subscription_scheduled_extra_seats",
      sql`(${t.scheduledPlanKey} is null) = (${t.scheduledExtraSeats} is null) and coalesce(${t.scheduledExtraSeats}, 0) between 0 and 1000`,
    ),
    check(
      "subscription_pending",
      sql`(${t.pendingPlanKey} is null and ${t.pendingInterval} is null and ${t.pendingPaymentId} is null and ${t.pendingSince} is null) or (${t.pendingPlanKey} in ('starter', 'pro') and ${t.pendingInterval} in ('monthly', 'yearly') and ${t.pendingPaymentId} is not null and ${t.pendingSince} is not null)`,
    ),
    check(
      "subscription_upgrade_failed",
      sql`(${t.upgradeFailedPlanKey} is null and ${t.upgradeFailedAt} is null) or (${t.upgradeFailedPlanKey} in ('starter', 'pro') and ${t.upgradeFailedAt} is not null)`,
    ),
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
