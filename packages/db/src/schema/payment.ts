import { PAYMENT_PROVIDERS } from "@papertwig/core/purchase";
import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { organization } from "./auth.ts";
import { project } from "./project.ts";

// The payment provider a project's "Verified purchase" asks (Phase 10; core purchase.ts), one a
// project. `secret` is the owner's read-only key, sealed with WEBHOOK_ENCRYPTION_KEY (core
// seal.ts, bound to this row's id) and never shown again; `key_end` is its last four letters.
// Another key is another row, so a check under way with the old one saves nothing. `refused_at`:
// since when the provider refuses the key; `retry_at`: not asked before then.
export const paymentConnection = pgTable(
  "payment_connection",
  {
    id: uuid("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull(),
    provider: text("provider", { enum: PAYMENT_PROVIDERS }).notNull(),
    secret: jsonb("secret").notNull(),
    keyEnd: text("key_end").notNull(),
    refusedAt: timestamp("refused_at", { withTimezone: true }),
    retryAt: timestamp("retry_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: "payment_connection_project_fk",
      columns: [t.workspaceId, t.projectId],
      foreignColumns: [project.workspaceId, project.id],
    }).onDelete("cascade"),
    unique("payment_connection_project_unique").on(t.projectId),
    index("payment_connection_workspace_idx").on(t.workspaceId, t.projectId),
    check(
      "payment_connection_provider",
      sql`${t.provider} in (${sql.raw(PAYMENT_PROVIDERS.map((p) => `'${p}'`).join(", "))})`,
    ),
    check("payment_connection_key_end", sql`char_length(${t.keyEnd}) = 4`),
  ],
);
