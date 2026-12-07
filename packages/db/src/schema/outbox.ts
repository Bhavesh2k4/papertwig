import { sql } from "drizzle-orm";
import { check, index, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

// Side effects to run after a request (AGENTS.md: email, webhooks and snapshot rebuilds go
// through the outbox and a queue). The payload is sealed with OUTBOX_KEY and cleared once
// processed. workspace_id is null only for system topics such as the sign-in email, which
// has no workspace; it is text to match Better Auth's organization.id (DECISIONS.md).
export const outbox = pgTable(
  "outbox",
  {
    id: uuid("id").primaryKey(),
    workspaceId: text("workspace_id"),
    topic: text("topic").notNull(),
    payload: jsonb("payload"),
    attempts: integer("attempts").notNull().default(0),
    lastErrorCode: text("last_error_code"),
    processedAt: timestamp("processed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("outbox_unprocessed_created_idx").on(t.createdAt).where(sql`${t.processedAt} is null`),
    check(
      "outbox_workspace_required",
      sql`${t.workspaceId} is not null or ${t.topic} like 'auth.%'`,
    ),
  ],
);
