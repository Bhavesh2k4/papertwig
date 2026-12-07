import { sql } from "drizzle-orm";
import { check, integer, pgTable, primaryKey, text, timestamp } from "drizzle-orm/pg-core";
import { organization } from "./auth.ts";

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
