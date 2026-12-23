import { sql } from "drizzle-orm";
import {
  check,
  date,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { organization } from "./auth.ts";

// Daily form analytics (Phase 5 slice 7; ARCHITECTURE.md, Views and form funnel). The jobs
// Worker rebuilds yesterday's and today's rows from Analytics Engine once an hour, so a row
// is replaced, never added to. Raw events never come here. `resource_type` is `form` (forms
// and waitlists) or, from the Phase 8 exit gate, `wall` (a testimonial wall: views only);
// `resource_id` is not a foreign key because the type varies, so deleting a form or wall
// deletes its rows in the same transaction (form.ts queueFormCleanup, wall-stats.ts).
// `questions` is { "<question id>": { "seen": n, "passed": n } } (core form-events.ts).
export const statsDaily = pgTable(
  "stats_daily",
  {
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    resourceType: text("resource_type", { enum: ["form", "wall"] }).notNull(),
    resourceId: uuid("resource_id").notNull(),
    day: date("day", { mode: "string" }).notNull(),
    views: integer("views").notNull().default(0),
    starts: integer("starts").notNull().default(0),
    completions: integer("completions").notNull().default(0),
    questions: jsonb("questions").notNull().default({}),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique("stats_daily_resource_day").on(t.workspaceId, t.resourceType, t.resourceId, t.day),
    check("stats_daily_resource_type", sql`${t.resourceType} in ('form', 'wall')`),
    check(
      "stats_daily_counts",
      sql`${t.views} >= 0 and ${t.starts} >= 0 and ${t.completions} >= 0`,
    ),
    check("stats_daily_questions", sql`jsonb_typeof(${t.questions}) = 'object'`),
  ],
);
