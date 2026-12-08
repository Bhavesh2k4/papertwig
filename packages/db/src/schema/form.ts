import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { organization } from "./auth.ts";
import { project } from "./project.ts";

// A Magpie form (Phase 3 slice 4). The builder saves `draft_schema`, checked by core's
// FormDraft before it gets here; publish (slice 5) adds form_version and
// published_version_id. `draft_revision` goes up by one on every save, so a save from a
// stale tab is refused instead of overwriting newer work. The project key includes
// workspace_id, so a form can only be in its own workspace's project.
export const form = pgTable(
  "form",
  {
    id: uuid("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull(),
    kind: text("kind", { enum: ["form", "waitlist"] })
      .notNull()
      .default("form"),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    status: text("status", { enum: ["draft"] })
      .notNull()
      .default("draft"),
    draftSchema: jsonb("draft_schema").notNull(),
    draftRevision: integer("draft_revision").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    foreignKey({
      name: "form_project_fk",
      columns: [t.workspaceId, t.projectId],
      foreignColumns: [project.workspaceId, project.id],
    }).onDelete("cascade"),
    unique("form_project_slug_unique").on(t.projectId, t.slug),
    index("form_workspace_created_idx").on(t.workspaceId, t.createdAt),
    check("form_kind", sql`${t.kind} in ('form', 'waitlist')`),
    check("form_status", sql`${t.status} in ('draft')`),
    check("form_name_length", sql`char_length(${t.name}) between 1 and 60`),
    check(
      "form_slug_format",
      sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(${t.slug}) between 1 and 60`,
    ),
    check("form_draft_object", sql`jsonb_typeof(${t.draftSchema}) = 'object'`),
    check("form_draft_revision", sql`${t.draftRevision} >= 0`),
  ],
);
