import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

// Spike-only table. Not part of the product schema.
export const spikePing = pgTable(
  "spike_ping",
  {
    id: uuid("id").primaryKey(),
    workspaceId: uuid("workspace_id").notNull(),
    body: text("body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("spike_ping_workspace_created_idx").on(t.workspaceId, t.createdAt)],
);

export type SpikePing = typeof spikePing.$inferSelect;
