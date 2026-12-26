import type { CollectLogo, StoredCollectPage } from "@papertwig/core/testimonial-collect";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { organization, user } from "./auth.ts";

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
    // Dandelion Testimonials (Phase 8 slice 1): the collection form at `/testimonial` takes
    // testimonials only while the owner has it on; off by default, so an unused project
    // cannot collect spam.
    testimonialsOpen: boolean("testimonials_open").notNull().default(false),
    // The collection form's own words, questions and theme (Phase 10; core
    // testimonial-collect.ts): only what its owner changed, null for nothing. Its logo apart,
    // as its file is saved by another request.
    collectPage: jsonb("collect_page").$type<StoredCollectPage>(),
    collectLogo: jsonb("collect_logo").$type<CollectLogo>(),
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
    check("project_collect_page_object", sql`jsonb_typeof(${t.collectPage}) = 'object'`),
    check("project_collect_logo_object", sql`jsonb_typeof(${t.collectLogo}) = 'object'`),
  ],
);

// A star one person puts on a project, so it stays at the top of their sidebar. Per person,
// not per workspace: a teammate's stars are their own. The composite key keeps a star
// inside the project's workspace, and both go with the project or the person.
export const projectStar = pgTable(
  "project_star",
  {
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "project_star_pk", columns: [t.userId, t.projectId] }),
    foreignKey({
      name: "project_star_project_fk",
      columns: [t.workspaceId, t.projectId],
      foreignColumns: [project.workspaceId, project.id],
    }).onDelete("cascade"),
    index("project_star_workspace_user_idx").on(t.workspaceId, t.userId),
  ],
);
