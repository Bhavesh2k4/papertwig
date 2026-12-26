import type { FormLook } from "@papertwig/core/form-look";
import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  type PgTableExtraConfigValue,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { organization } from "./auth.ts";
import { project } from "./project.ts";

// A Pitcher form (Phase 3 slice 4). The builder saves `draft_schema`, checked by core's
// FormDraft before it gets here. `draft_revision` goes up by one on every save, so a save
// from a stale tab is refused instead of overwriting newer work. The project key includes
// workspace_id, so a form can only be in its own workspace's project. Publishing (slice 5)
// freezes the draft into a form_version and points `published_version_id` at it; the
// composite key means it can only point at one of this form's own versions.
// `password_hash` (builder refresh, DECISIONS 2026-12-12) gates the public page.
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
    status: text("status", { enum: ["draft", "published"] })
      .notNull()
      .default("draft"),
    draftSchema: jsonb("draft_schema").notNull(),
    draftRevision: integer("draft_revision").notNull().default(0),
    publishedVersionId: uuid("published_version_id"),
    /**
     * A visitor must type this password to see the form (core form-password).
     * PBKDF2, never the password. Not versioned: setting or removing it applies at once.
     */
    passwordHash: text("password_hash"),
    /**
     * The QR code's design on the Share tab (Phase 5 slice 5; core qr.ts QrStyle), or null
     * for the plain code. Not versioned: saving applies at once.
     */
    qrStyle: jsonb("qr_style"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  // Annotated: form and form_version refer to each other, which TypeScript cannot infer.
  (t): PgTableExtraConfigValue[] => [
    foreignKey({
      name: "form_project_fk",
      columns: [t.workspaceId, t.projectId],
      foreignColumns: [project.workspaceId, project.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "form_published_version_fk",
      columns: [t.workspaceId, t.id, t.publishedVersionId],
      foreignColumns: [formVersion.workspaceId, formVersion.formId, formVersion.id],
    }),
    unique("form_project_slug_unique").on(t.projectId, t.slug),
    unique("form_workspace_id_unique").on(t.workspaceId, t.id),
    // One waitlist per project (owner, 2026-12-24): it becomes the project's site (Phase 11).
    uniqueIndex("form_project_waitlist_unique").on(t.projectId).where(sql`${t.kind} = 'waitlist'`),
    index("form_workspace_created_idx").on(t.workspaceId, t.createdAt),
    check("form_kind", sql`${t.kind} in ('form', 'waitlist')`),
    check("form_status", sql`${t.status} in ('draft', 'published')`),
    check(
      "form_status_published",
      sql`(${t.status} = 'published') = (${t.publishedVersionId} is not null)`,
    ),
    check("form_name_length", sql`char_length(${t.name}) between 1 and 60`),
    check(
      "form_slug_format",
      sql`${t.slug} ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(${t.slug}) between 1 and 60`,
    ),
    check("form_draft_object", sql`jsonb_typeof(${t.draftSchema}) = 'object'`),
    check("form_draft_revision", sql`${t.draftRevision} >= 0`),
  ],
);

// A published version of a form (Phase 3 slice 5): the draft as it was when the owner
// published, numbered 1, 2, 3 per form. Never changed: a trigger in migration 0005 refuses
// any UPDATE, so a response always points at exactly the questions it answered. Deleted
// only with its form.
export const formVersion = pgTable(
  "form_version",
  {
    id: uuid("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    formId: uuid("form_id").notNull(),
    number: integer("number").notNull(),
    schema: jsonb("schema").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t): PgTableExtraConfigValue[] => [
    foreignKey({
      name: "form_version_form_fk",
      columns: [t.workspaceId, t.formId],
      foreignColumns: [form.workspaceId, form.id],
    }).onDelete("cascade"),
    unique("form_version_number_unique").on(t.formId, t.number),
    unique("form_version_workspace_form_id_unique").on(t.workspaceId, t.formId, t.id),
    index("form_version_workspace_form_idx").on(t.workspaceId, t.formId),
    check("form_version_number", sql`${t.number} >= 1`),
    check("form_version_schema_object", sql`jsonb_typeof(${t.schema}) = 'object'`),
  ],
);

// A look saved from one form to use on the workspace's others (Phase 10): colours, fonts and
// shapes, never a picture, which belongs to its form. Forms copy it, so deleting one changes none.
export const formTheme = pgTable(
  "form_theme",
  {
    id: uuid("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    look: jsonb("look").$type<FormLook>().notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("form_theme_workspace_created_idx").on(t.workspaceId, t.createdAt),
    check("form_theme_name_length", sql`char_length(${t.name}) between 1 and 40`),
    check("form_theme_look_object", sql`jsonb_typeof(${t.look}) = 'object'`),
  ],
);

// A code emailed to someone filling in a form whose email question asks for one (owner,
// 2026-12-26; core email-code.ts). `id` is a random UUID only that browser is told: once
// `confirmed_at` is set it is the proof the submit route asks for. Deleted after a day.
export const emailCode = pgTable(
  "email_code",
  {
    id: uuid("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** What it was asked for on: a form, or a project's testimonial page. */
    formId: uuid("form_id"),
    projectId: uuid("project_id"),
    /** Trimmed and lower case. */
    email: text("email").notNull(),
    codeHash: text("code_hash").notNull(),
    tries: integer("tries").notNull().default(0),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull(),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
  },
  (t) => [
    foreignKey({
      name: "email_code_form_fk",
      columns: [t.workspaceId, t.formId],
      foreignColumns: [form.workspaceId, form.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "email_code_project_fk",
      columns: [t.workspaceId, t.projectId],
      foreignColumns: [project.workspaceId, project.id],
    }).onDelete("cascade"),
    check("email_code_place", sql`(${t.formId} is null) <> (${t.projectId} is null)`),
    index("email_code_project_idx").on(t.workspaceId, t.projectId, t.sentAt),
    index("email_code_address_idx").on(t.workspaceId, t.email, t.sentAt),
    index("email_code_form_idx").on(t.workspaceId, t.formId, t.sentAt),
    index("email_code_sent_idx").on(t.sentAt),
    check("email_code_tries", sql`${t.tries} between 0 and 5`),
  ],
);
