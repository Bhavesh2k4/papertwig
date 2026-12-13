import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { organization } from "./auth.ts";
import { form } from "./form.ts";
import { submission } from "./submission.ts";

// A stored file (Phase 3 slice 6; ARCHITECTURE.md, Upload): a visitor's answer to a file or
// signature question, or a picture-choice image the owner uploaded. The bytes are in R2
// under `w/<workspace>/f/<form>/<id>`; this row says whose they are and what they are.
// Storage used is the sum of `size` over a workspace's rows.
//
// `content_type` and the extension of `name` come from the file's own bytes (core
// file-sniff.ts), never from the browser. `submission_id` and `submission_created_at` stay
// null until a response attaches an answer file (slice 7); together they point at the
// submission's key, which includes created_at. Answer files still unattached after a day
// are deleted by the jobs Worker. Rows go with their
// form (cascade); the form's delete job removes the R2 objects.
export const upload = pgTable(
  "upload",
  {
    id: uuid("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    formId: uuid("form_id").notNull(),
    purpose: text("purpose", { enum: ["answer", "picture"] }).notNull(),
    /** The file or signature question it answers; null for a picture-choice image. */
    questionId: text("question_id"),
    name: text("name").notNull(),
    size: integer("size").notNull(),
    contentType: text("content_type").notNull(),
    submissionId: uuid("submission_id"),
    submissionCreatedAt: timestamp("submission_created_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: "upload_form_fk",
      columns: [t.workspaceId, t.formId],
      foreignColumns: [form.workspaceId, form.id],
    }).onDelete("cascade"),
    // No cascade: deleting a response (the inbox, slice 8) must remove its files first.
    foreignKey({
      name: "upload_submission_fk",
      columns: [t.workspaceId, t.submissionCreatedAt, t.submissionId],
      foreignColumns: [submission.workspaceId, submission.createdAt, submission.id],
    }),
    index("upload_workspace_form_idx").on(t.workspaceId, t.formId),
    // A batch of the responses export finds its files by response (Phase 5 slice 3).
    index("upload_workspace_submission_idx")
      .on(t.workspaceId, t.submissionId)
      .where(sql`${t.submissionId} is not null`),
    // The cleanup sweep looks across workspaces (a global lookup, tenant.test.ts).
    index("upload_unattached_idx")
      .on(t.createdAt)
      .where(sql`${t.purpose} = 'answer' and ${t.submissionId} is null`),
    check("upload_purpose", sql`${t.purpose} in ('answer', 'picture')`),
    check(
      "upload_question",
      sql`(${t.purpose} = 'answer') = (${t.questionId} is not null) and (${t.purpose} = 'answer' or ${t.submissionId} is null)`,
    ),
    check(
      "upload_submission_pair",
      sql`(${t.submissionId} is null) = (${t.submissionCreatedAt} is null)`,
    ),
    check("upload_size", sql`${t.size} > 0`),
    check("upload_name_length", sql`char_length(${t.name}) between 1 and 120`),
    check("upload_content_type", sql`char_length(${t.contentType}) between 1 and 100`),
  ],
);
