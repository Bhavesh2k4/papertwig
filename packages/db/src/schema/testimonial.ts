import { AVATAR_TYPES, TESTIMONIAL_STATUSES } from "@papertwig/core/testimonial";
import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { organization } from "./auth.ts";
import { project } from "./project.ts";

// Dandelion Testimonials (Phase 8; ARCHITECTURE.md, Testimonials). Slice 1: what a visitor
// sent through the project's collection form. Every row has the person's consent to publish
// (`consent_at`, a check); only approved ones are ever public (slice 3).
//
// The avatar, when there is one, is in R2 at `w/<workspace>/t/<project>/<id>` (platform
// avatarKey), its type found from its bytes and its metadata removed (core
// image-metadata.ts); `avatar_type` and `avatar_size` are both set or both null. Avatars do
// not count against file storage (owner, 2026-12-22): the plan's testimonial cap bounds
// them. `submit_key` is made once per page load, so a retried submit is stored once.
// Rows go with their project (cascade); the project's delete job removes the avatars.
export const testimonial = pgTable(
  "testimonial",
  {
    id: uuid("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull(),
    rating: smallint("rating").notNull(),
    text: text("text").notNull(),
    authorName: text("author_name").notNull(),
    authorRole: text("author_role"),
    avatarType: text("avatar_type", { enum: AVATAR_TYPES }),
    avatarSize: integer("avatar_size"),
    status: text("status", { enum: TESTIMONIAL_STATUSES }).notNull().default("pending"),
    consentAt: timestamp("consent_at", { withTimezone: true }).notNull(),
    submitKey: uuid("submit_key"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    foreignKey({
      name: "testimonial_project_fk",
      columns: [t.workspaceId, t.projectId],
      foreignColumns: [project.workspaceId, project.id],
    }).onDelete("cascade"),
    unique("testimonial_project_submit_key_unique").on(t.projectId, t.submitKey),
    index("testimonial_workspace_project_idx").on(t.workspaceId, t.projectId, t.createdAt),
    check("testimonial_rating", sql`${t.rating} between 1 and 5`),
    check("testimonial_text_length", sql`char_length(${t.text}) between 1 and 2000`),
    check("testimonial_author_name_length", sql`char_length(${t.authorName}) between 1 and 80`),
    check("testimonial_author_role_length", sql`char_length(${t.authorRole}) <= 100`),
    check(
      "testimonial_status",
      sql`${t.status} in (${sql.raw(TESTIMONIAL_STATUSES.map((s) => `'${s}'`).join(", "))})`,
    ),
    check(
      "testimonial_avatar",
      sql`(${t.avatarType} is null) = (${t.avatarSize} is null) and (${t.avatarType} is null or ${t.avatarType} in (${sql.raw(AVATAR_TYPES.map((s) => `'${s}'`).join(", "))}))`,
    ),
    check("testimonial_avatar_size", sql`${t.avatarSize} between 1 and 1048576`),
  ],
);
