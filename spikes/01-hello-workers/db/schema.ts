import { sql } from "drizzle-orm";
import { check, index, integer, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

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

// Side effects to run after commit (docs/ARCHITECTURE.md). The payload is sealed with
// OUTBOX_KEY (lib/outbox-crypto.ts) and cleared once processed. workspace_id is null only
// for system topics such as the sign-in email, which has no workspace (docs/DECISIONS.md).
// workspace_id is text to match Better Auth's organization.id.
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
    check("outbox_workspace_required", sql`${t.workspaceId} is not null or ${t.topic} like 'auth.%'`),
  ],
);

// Spike-only: stands in for an external side effect in db/outbox-checks.ts and the
// deployed forced-failure test. Drop it when Phase 0 closes.
export const spikeEffect = pgTable("spike_effect", {
  outboxId: uuid("outbox_id").primaryKey(),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

// Spike-only stand-in for the product `project` table (slice 6). slug is globally unique
// and is the subdomain under PAGES_DOMAIN. workspace_id is text to match the outbox.
export const spikeProject = pgTable("spike_project", {
  id: uuid("id").primaryKey(),
  workspaceId: text("workspace_id").notNull(),
  slug: text("slug").notNull().unique("spike_project_slug_unique"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

export type SpikeProject = typeof spikeProject.$inferSelect;
