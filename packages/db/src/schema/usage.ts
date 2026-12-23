import { sql } from "drizzle-orm";
import { check, date, integer, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
import { organization, user } from "./auth.ts";

// Monthly usage per workspace (plans.ts USAGE_METRICS), one row per metric and month.
// Things with their own rows (projects, testimonials, domains, webhooks) are counted from
// those rows instead. Raw page views never come here: a daily job adds Analytics Engine
// totals (ARCHITECTURE.md). The checks repeat plans.ts so a bad value cannot get in.
export const usageCounter = pgTable(
  "usage_counter",
  {
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    metric: text("metric").notNull(),
    period: text("period").notNull(),
    count: integer("count").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.metric, t.period] }),
    check("usage_counter_metric", sql`${t.metric} in ('responses', 'views', 'emails')`),
    check("usage_counter_period", sql`${t.period} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`),
    check("usage_counter_count", sql`${t.count} >= 0`),
  ],
);

// Monthly usage per account (Phase 6b slice 1; owner, 2026-12-17): the plan's limits count
// all of an owner's workspaces together, so responses and emails are added here too, under
// the workspace's owner, beside the workspace's own row above. Deleting a workspace leaves
// its month here, so a month can't be reset by deleting and making a workspace. Hidden
// responses from an earlier month are added here only, when this month shows them (release.ts;
// account.ts returnedIn reads how many from the difference). Views are summed from stats_daily
// instead (never blocking). Not a tenant table: keyed by person, like `subscription`.
export const accountUsage = pgTable(
  "account_usage",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    metric: text("metric").notNull(),
    period: text("period").notNull(),
    count: integer("count").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.metric, t.period] }),
    check("account_usage_metric", sql`${t.metric} in ('responses', 'emails')`),
    check("account_usage_period", sql`${t.period} ~ '^[0-9]{4}-(0[1-9]|1[0-2])$'`),
    check("account_usage_count", sql`${t.count} >= 0`),
  ],
);

// MCP tool calls per owning account and UTC day (Phase 8b slice 2): the daily limit in
// plans.ts, shared by every connection that reaches the account's workspaces. The minute
// limit is counted at the edge instead (apps/mcp). Not a tenant table: keyed by person.
export const mcpCallDaily = pgTable(
  "mcp_call_daily",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    day: date("day").notNull(),
    count: integer("count").notNull().default(0),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.day] }),
    check("mcp_call_daily_count", sql`${t.count} >= 0`),
  ],
);
