import { sql } from "drizzle-orm";
import { check, index, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { organization } from "./auth.ts";

// A project groups a workspace's forms, boards and walls, and its slug is the public
// subdomain (`<slug>.papertwig.link`), unique across all workspaces. The format check
// repeats packages/core/src/project.ts so a bad slug cannot get in another way. Reserved
// words are checked in core only, because that list may grow.
export const project = pgTable(
  "project",
  {
    id: uuid("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique("project_slug_unique").on(t.slug),
    // Target of tenant tables' composite foreign keys (form), so a row cannot point at
    // another workspace's project.
    unique("project_workspace_id_unique").on(t.workspaceId, t.id),
    index("project_workspace_created_idx").on(t.workspaceId, t.createdAt),
    check(
      "project_slug_format",
      sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(${t.slug}) between 3 and 40`,
    ),
    check("project_name_length", sql`char_length(${t.name}) between 1 and 60`),
  ],
);
