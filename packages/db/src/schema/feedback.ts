import { POST_TAGS } from "@papertwig/core/changelog";
import { IDEA_STATUSES } from "@papertwig/core/feedback";
import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  pgTable,
  primaryKey,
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
    // Slice 6: the changelog's KV copy needs writing; the next board.snapshot job writes it
    // and clears this (db changelog-copy.ts), so votes never rewrite the changelog.
    changelogDue: boolean("changelog_due").notNull().default(false),
    // Slice 8: the weekly email to the people who follow its ideas (paid plans). The week
    // being sent (its Monday), the last person emailed (ids ascending, so a job picks up
    // after them), how many went and when the month's emails ran out (db feedback-digest.ts).
    digestsOn: boolean("digests_on").notNull().default(false),
    digestWeek: date("digest_week", { mode: "string" }),
    digestCursor: uuid("digest_cursor"),
    digestSent: integer("digest_sent").notNull().default(0),
    digestStoppedAt: timestamp("digest_stopped_at", { withTimezone: true }),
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

// Someone who suggested an idea or voted on a project's board. One per inbox
// per project: `email_canonical` is the address without plus tag or Gmail dots (core
// canonicalEmail), `email_normalised` the one they typed (trimmed, lower case), where emails
// go. `name` is the last one they gave, shown on the board; null shows "Someone".
// `confirmed_at` is set when they first confirm their email by link (slice 1b).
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
    // The latest emailed link (slice 1b): its token's SHA-256 (the token is never stored) and
    // when it was made, which dates its expiry and the resend wait (core waitlist.ts's).
    // Both are cleared once the link is used, so it works once.
    tokenHash: text("token_hash"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    // Phase 9 slice 5: the link's email is held back since then, as the month had no emails
    // left; the jobs Worker sends it with a fresh link once there are some (held-email.ts).
    heldAt: timestamp("held_at", { withTimezone: true }),
    // Slice 7: they opened an email's unsubscribe link, so the project's updates (a post
    // shipping their idea, later digests) skip them; confirmation links still go.
    unsubscribedAt: timestamp("unsubscribed_at", { withTimezone: true }),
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
    unique("voter_token_unique").on(t.tokenHash),
    // The jobs Worker's cleanup of voters never confirmed, all workspaces (db public-board.ts).
    index("voter_unconfirmed_idx").on(t.createdAt).where(sql`${t.confirmedAt} is null`),
    // Voters whose confirmation email waits, longest first (held-email.ts).
    index("voter_held_idx").on(t.workspaceId, t.heldAt).where(sql`${t.heldAt} is not null`),
  ],
);

// An idea on a board. It waits as `pending` until the owner or a member approves it (`open`)
// or declines it; only open, planned, in-progress and shipped ideas are public (core
// PUBLIC_IDEA_STATUSES). Removing its category or its author clears only that column
// (`SET NULL (column)`, written by hand in migration 0032).
// Slice 3: a duplicate merged into another idea keeps `merged_into_id` and is declined (the
// check below), so it is never public; its votes moved to the other idea. `official_reply`
// is the owner's one reply, shown on the board with `replied_at` (set on each save).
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
    mergedIntoId: uuid("merged_into_id"),
    officialReply: text("official_reply"),
    repliedAt: timestamp("replied_at", { withTimezone: true }),
    // Slice 4: its comments' KV copy needs writing; the next board.snapshot job writes it
    // (or deletes it) and clears this (db public-comment.ts).
    commentsDue: boolean("comments_due").notNull().default(false),
    // Slice 5: when the owner last set its status; null until then (its created_at stands
    // in). Orders the roadmap's Shipped column.
    statusChangedAt: timestamp("status_changed_at", { withTimezone: true }),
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
    // Deleting an idea clears only this column (`SET NULL (column)`, by hand in 0034).
    foreignKey({
      name: "idea_merged_into_fk",
      columns: [t.workspaceId, t.mergedIntoId],
      foreignColumns: [t.workspaceId, t.id],
    }).onDelete("set null"),
    index("idea_board_status_idx").on(t.workspaceId, t.boardId, t.status, t.createdAt),
    // The ideas merged into one (a merge re-points them; deletes check the key).
    index("idea_merged_into_idx")
      .on(t.workspaceId, t.mergedIntoId)
      .where(sql`${t.mergedIntoId} is not null`),
    unique("idea_workspace_id_unique").on(t.workspaceId, t.id),
    check(
      "idea_status",
      sql`${t.status} in (${sql.raw(IDEA_STATUSES.map((s) => `'${s}'`).join(", "))})`,
    ),
    check("idea_merged_declined", sql`${t.mergedIntoId} is null or ${t.status} = 'declined'`),
    check("idea_reply", sql`(${t.officialReply} is null) = (${t.repliedAt} is null)`),
  ],
);

// One voter's vote for one idea (slice 1b). Unique per (idea, voter), so a double click or a
// race keeps one. `confirmed_at` is set when it counts: at once from a browser this host
// remembers, else when that browser's emailed link is opened. Counts come from these rows
// when the board's snapshot is built; no counter is updated per vote.
export const vote = pgTable(
  "vote",
  {
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    ideaId: uuid("idea_id").notNull(),
    voterId: uuid("voter_id").notNull(),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "vote_pkey", columns: [t.ideaId, t.voterId] }),
    foreignKey({
      name: "vote_idea_fk",
      columns: [t.workspaceId, t.ideaId],
      foreignColumns: [idea.workspaceId, idea.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "vote_voter_fk",
      columns: [t.workspaceId, t.voterId],
      foreignColumns: [voter.workspaceId, voter.id],
    }).onDelete("cascade"),
    index("vote_voter_idx").on(t.workspaceId, t.voterId),
    // The jobs Worker's cleanup of votes never confirmed, all workspaces (db public-board.ts).
    index("vote_pending_idx").on(t.createdAt).where(sql`${t.confirmedAt} is null`),
  ],
);

// A comment on an idea (slice 4): plain text from a voter. Shown once `confirmed_at` is set
// (at once from a browser this host remembers, else when that browser's emailed link is
// opened) and while `hidden_at` is null (the owner hides it, slice 4b). `report_count`
// counts visitors' reports, for the owner. Waiting ones go after 30 days (public-vote.ts).
export const comment = pgTable(
  "comment",
  {
    id: uuid("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    ideaId: uuid("idea_id").notNull(),
    voterId: uuid("voter_id").notNull(),
    body: text("body").notNull(),
    confirmedAt: timestamp("confirmed_at", { withTimezone: true }),
    hiddenAt: timestamp("hidden_at", { withTimezone: true }),
    reportCount: integer("report_count").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    foreignKey({
      name: "comment_idea_fk",
      columns: [t.workspaceId, t.ideaId],
      foreignColumns: [idea.workspaceId, idea.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "comment_voter_fk",
      columns: [t.workspaceId, t.voterId],
      foreignColumns: [voter.workspaceId, voter.id],
    }).onDelete("cascade"),
    index("comment_idea_idx").on(t.workspaceId, t.ideaId, t.createdAt),
    index("comment_voter_idx").on(t.workspaceId, t.voterId),
    // The jobs Worker's cleanup of comments never confirmed, all workspaces (public-vote.ts).
    index("comment_pending_idx").on(t.createdAt).where(sql`${t.confirmedAt} is null`),
  ],
);

// A changelog post (slice 6): the owner's Markdown, a draft until published. `slug` is its
// address on the board (`/changelog/<slug>`), unique per board, fixed once first published;
// `published_at` is that first publish, kept through edits and unpublishing. The public
// pages read the board's changelog copy in KV, rendered to safe HTML when it is built.
export const changelogPost = pgTable(
  "changelog_post",
  {
    id: uuid("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    boardId: uuid("board_id").notNull(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    bodyMd: text("body_md").notNull().default(""),
    tags: text("tags", { enum: POST_TAGS }).array().notNull().default(sql`'{}'::text[]`),
    status: text("status", { enum: ["draft", "published"] })
      .notNull()
      .default("draft"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    // Slice 7: no voter is emailed before this (10 minutes after each publish); the
    // changelog.notify job waits for it. Null: never published.
    notifyAfter: timestamp("notify_after", { withTimezone: true }),
    // Slice 7: the emails stopped because the month's allowance ran out; cleared when more
    // are sent. Shown to the owner.
    noticeStoppedAt: timestamp("notice_stopped_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique("changelog_post_workspace_id_unique").on(t.workspaceId, t.id),
    foreignKey({
      name: "changelog_post_board_fk",
      columns: [t.workspaceId, t.boardId],
      foreignColumns: [board.workspaceId, board.id],
    }).onDelete("cascade"),
    unique("changelog_post_slug_unique").on(t.boardId, t.slug),
    index("changelog_post_board_idx").on(t.workspaceId, t.boardId, t.status, t.publishedAt),
    check("changelog_post_published", sql`${t.status} = 'draft' or ${t.publishedAt} is not null`),
  ],
);

// The ideas a changelog post shipped (slice 7), at most 20 a post. Publishing marks them
// shipped and emails their voters; the post's page and each idea's page link each other.
export const changelogPostIdea = pgTable(
  "changelog_post_idea",
  {
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    postId: uuid("post_id").notNull(),
    ideaId: uuid("idea_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "changelog_post_idea_pkey", columns: [t.postId, t.ideaId] }),
    foreignKey({
      name: "changelog_post_idea_post_fk",
      columns: [t.workspaceId, t.postId],
      foreignColumns: [changelogPost.workspaceId, changelogPost.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "changelog_post_idea_idea_fk",
      columns: [t.workspaceId, t.ideaId],
      foreignColumns: [idea.workspaceId, idea.id],
    }).onDelete("cascade"),
    index("changelog_post_idea_idea_idx").on(t.workspaceId, t.ideaId),
  ],
);

// One row per voter emailed about a post (slice 7): never twice, whatever is linked later,
// retried or published again. Written in the job's transaction with the email's send.
export const changelogNotice = pgTable(
  "changelog_notice",
  {
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    postId: uuid("post_id").notNull(),
    voterId: uuid("voter_id").notNull(),
    sentAt: timestamp("sent_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "changelog_notice_pkey", columns: [t.postId, t.voterId] }),
    foreignKey({
      name: "changelog_notice_post_fk",
      columns: [t.workspaceId, t.postId],
      foreignColumns: [changelogPost.workspaceId, changelogPost.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "changelog_notice_voter_fk",
      columns: [t.workspaceId, t.voterId],
      foreignColumns: [voter.workspaceId, voter.id],
    }).onDelete("cascade"),
    index("changelog_notice_voter_idx").on(t.workspaceId, t.voterId),
  ],
);
