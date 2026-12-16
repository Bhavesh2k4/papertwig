import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { organization } from "./auth.ts";
import { project } from "./project.ts";

// A project's custom domain (Phase 6 slice 6; core custom-domain.ts). One per project. A
// claim (pending) is only a claim: several workspaces may hold one for the same name until
// one proves it with the TXT record holding its token; from then on the name is that row's
// alone (the partial unique index). provider_id is Cloudflare's custom hostname id, set
// once the domain is made there; detail is Cloudflare's last word on it, for the
// dashboard. connected_at is when it first went live: a claim never connected expires.
export const customDomain = pgTable(
  "custom_domain",
  {
    id: uuid("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull(),
    hostname: text("hostname").notNull(),
    token: text("token").notNull(),
    status: text("status", { enum: ["pending", "connecting", "active", "paused"] })
      .notNull()
      .default("pending"),
    providerId: text("provider_id"),
    detail: text("detail"),
    checkedAt: timestamp("checked_at", { withTimezone: true }),
    connectedAt: timestamp("connected_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: "custom_domain_project_fk",
      columns: [t.workspaceId, t.projectId],
      foreignColumns: [project.workspaceId, project.id],
    }).onDelete("cascade"),
    unique("custom_domain_project_unique").on(t.projectId),
    unique("custom_domain_workspace_hostname_unique").on(t.workspaceId, t.hostname),
    uniqueIndex("custom_domain_hostname_proven_idx")
      .on(t.hostname)
      .where(sql`${t.status} <> 'pending'`),
    index("custom_domain_workspace_created_idx").on(t.workspaceId, t.createdAt),
    index("custom_domain_status_checked_idx").on(t.status, t.checkedAt),
    check(
      "custom_domain_status",
      sql`${t.status} in ('pending', 'connecting', 'active', 'paused')`,
    ),
    check(
      "custom_domain_hostname_format",
      sql`${t.hostname} = lower(${t.hostname}) and char_length(${t.hostname}) between 5 and 253`,
    ),
    check("custom_domain_detail_length", sql`char_length(${t.detail}) <= 200`),
  ],
);
