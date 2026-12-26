import { INVITE_MESSAGE_MAX } from "@papertwig/core/testimonial-invite";
import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { organization } from "./auth.ts";
import { project } from "./project.ts";

// A customer asked by email to leave a testimonial (Phase 10; core testimonial-invite.ts), once
// a project. `email` is lower case; `message` is the owner's, as it was when they were added.
// `queued_at`: when an email to them was last given to the queue, which the daily limits count;
// `sent_at` and `reminded_at`: when each went out. `failed_at`: the address takes no email. Who
// unsubscribed stays, so they are never asked again.
export const testimonialInvite = pgTable(
  "testimonial_invite",
  {
    id: uuid("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    projectId: uuid("project_id").notNull(),
    email: text("email").notNull(),
    message: text("message").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    queuedAt: timestamp("queued_at", { withTimezone: true }),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    remindedAt: timestamp("reminded_at", { withTimezone: true }),
    repliedAt: timestamp("replied_at", { withTimezone: true }),
    unsubscribedAt: timestamp("unsubscribed_at", { withTimezone: true }),
    failedAt: timestamp("failed_at", { withTimezone: true }),
  },
  (t) => [
    foreignKey({
      name: "testimonial_invite_project_fk",
      columns: [t.workspaceId, t.projectId],
      foreignColumns: [project.workspaceId, project.id],
    }).onDelete("cascade"),
    unique("testimonial_invite_project_email_unique").on(t.projectId, t.email),
    index("testimonial_invite_workspace_idx").on(t.workspaceId, t.projectId, t.id),
    // The jobs Worker's look for emails due, all workspaces.
    index("testimonial_invite_due_idx")
      .on(t.createdAt)
      .where(
        sql`${t.remindedAt} is null and ${t.repliedAt} is null and ${t.unsubscribedAt} is null and ${t.failedAt} is null`,
      ),
    check("testimonial_invite_email", sql`${t.email} = lower(${t.email})`),
    check(
      "testimonial_invite_message",
      sql`char_length(${t.message}) between 1 and ${sql.raw(String(INVITE_MESSAGE_MAX))}`,
    ),
    check("testimonial_invite_reminded", sql`${t.remindedAt} is null or ${t.sentAt} is not null`),
  ],
);
