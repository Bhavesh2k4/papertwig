import { IDEA_STATUSES } from "@papertwig/core/feedback";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { organization } from "./auth.ts";
import { project } from "./project.ts";

// Acorn Feedback (Phase 7; ARCHITECTURE.md, Feedback board). One board per project, made
// when the owner opens it; `enabled` false closes it again without losing anything.
// `snapshot_queued_at` is set while a `board.snapshot` job waits (db feedback.ts), so a
// burst of changes is one rebuild; the job clears it before it reads the board.
export const board = pgTable(
  "board",
  {
    id: uuid("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull(),
    enabled: boolean("enabled").notNull().default(true),
    allowNewIdeas: boolean("allow_new_ideas").notNull().default(true),
    snapshotQueuedAt: timestamp("snapshot_queued_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    foreignKey({
      name: "board_project_fk",
      columns: [t.workspaceId, t.projectId],
      foreignColumns: [project.workspaceId, project.id],
    }).onDelete("cascade"),
    unique("board_project_unique").on(t.projectId),
    unique("board_workspace_id_unique").on(t.workspaceId, t.id),
  ],
);

// A board's categories (owner-defined, instead of several boards). Names are unique per
// board whatever their case; `position` orders them (new ones last).
export const ideaCategory = pgTable(
  "idea_category",
  {
    id: uuid("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    boardId: uuid("board_id").notNull(),
    name: text("name").notNull(),
    position: integer("position").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    foreignKey({
      name: "idea_category_board_fk",
      columns: [t.workspaceId, t.boardId],
      foreignColumns: [board.workspaceId, board.id],
    }).onDelete("cascade"),
    uniqueIndex("idea_category_board_name_unique").on(t.boardId, sql`lower(${t.name})`),
    unique("idea_category_workspace_id_unique").on(t.workspaceId, t.id),
  ],
);

// Someone who suggested an idea on a project's board (votes come in slice 1b). One per inbox
// per project: `email_canonical` is the address without plus tag or Gmail dots (core
// canonicalEmail), `email_normalised` the one they typed (trimmed, lower case), where emails
// go. `name` is the last one they gave, shown on the board; null shows "Someone".
// `confirmed_at` is set when they confirm their email (slice 1b).
export const voter = pgTable(
  "voter",
  {
    id: uuid("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull(),
    emailNormalised: text("email_normalised").notNull(),
    emailCanonical: text("email_canonical").notNull(),
    name: text("name"),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    foreignKey({
      name: "voter_project_fk",
      columns: [t.workspaceId, t.projectId],
      foreignColumns: [project.workspaceId, project.id],
    }).onDelete("cascade"),
    unique("voter_project_email_unique").on(t.projectId, t.emailCanonical),
    unique("voter_workspace_id_unique").on(t.workspaceId, t.id),
  ],
);

// An idea on a board. It waits as `pending` until the owner or a member approves it (`open`)
// or declines it; only open, planned, in-progress and shipped ideas are public (core
// PUBLIC_IDEA_STATUSES). Removing its category or its author clears only that column
// (`SET NULL (column)`, written by hand in migration 0032).
export const idea = pgTable(
  "idea",
  {
    id: uuid("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    boardId: uuid("board_id").notNull(),
    categoryId: uuid("category_id"),
    authorVoterId: uuid("author_voter_id"),
    title: text("title").notNull(),
    details: text("details").notNull().default(""),
    status: text("status", { enum: IDEA_STATUSES }).notNull().default("pending"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    foreignKey({
      name: "idea_board_fk",
      columns: [t.workspaceId, t.boardId],
      foreignColumns: [board.workspaceId, board.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "idea_category_fk",
      columns: [t.workspaceId, t.categoryId],
      foreignColumns: [ideaCategory.workspaceId, ideaCategory.id],
    }).onDelete("set null"),
    foreignKey({
      name: "idea_author_fk",
      columns: [t.workspaceId, t.authorVoterId],
      foreignColumns: [voter.workspaceId, voter.id],
    }).onDelete("set null"),
    index("idea_board_status_idx").on(t.workspaceId, t.boardId, t.status, t.createdAt),
    check(
      "idea_status",
      sql`${t.status} in (${sql.raw(IDEA_STATUSES.map((s) => `'${s}'`).join(", "))})`,
    ),
  ],
);
