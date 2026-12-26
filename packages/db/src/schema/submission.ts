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
  uuid,
} from "drizzle-orm/pg-core";
import { organization } from "./auth.ts";
import { form, formVersion } from "./form.ts";

// A response to a published form (Phase 3 slice 7; ARCHITECTURE.md, Submit). The key
// includes created_at so the table can be partitioned by time later without changing what
// points at it (upload, submission_key). `version_id` is the version the visitor answered;
// versions never change, so a response always matches its questions.
//
// status: `accepted`; `over_quota` (stored, counted and hidden past the plan's monthly
// responses, PRODUCT.md, until an upgrade makes room: release.ts); `spam`
// (the honeypot was filled; not counted). `email` stays null until the waitlist (Phase 4)
// fills it. `join_ref`: for a waitlist signup stored hidden, the friend's `?ref=` code it
// came with, so the referral still counts once it is released (Phase 9 slice 5). `counted`:
// this response has added to the workspace's monthly usage (slice 8). Spam is not counted
// until the owner restores it; marking a counted response as spam keeps it counted, so moving
// it back and forth counts it once. `variables`: what the form's variables came to, such as a
// quiz score, worked out on the server from the answers; empty for responses from before
// 2026-12-25. `proved_email`: the first answer to a "Verify email" question, lower case, whose
// address a code proved is theirs (Phase 10); null for responses from before. `alerted_at`: when the owners' daily summary took this
// response (slice 9); set at insert for spam and over_quota, which are not summarised (a
// released one is, in the next summary), and for rows from before.
export const submission = pgTable(
  "submission",
  {
    id: uuid("id").notNull(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    formId: uuid("form_id").notNull(),
    versionId: uuid("version_id").notNull(),
    answers: jsonb("answers").notNull(),
    hidden: jsonb("hidden").notNull(),
    variables: jsonb("variables").notNull().default({}),
    email: text("email"),
    joinRef: text("join_ref"),
    provedEmail: text("proved_email"),
    status: text("status", { enum: ["accepted", "over_quota", "spam"] }).notNull(),
    counted: boolean("counted").notNull(),
    alertedAt: timestamp("alerted_at", { withTimezone: true }),
  },
  (t) => [
    primaryKey({ name: "submission_pk", columns: [t.workspaceId, t.createdAt, t.id] }),
    foreignKey({
      name: "submission_form_fk",
      columns: [t.workspaceId, t.formId],
      foreignColumns: [form.workspaceId, form.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "submission_version_fk",
      columns: [t.workspaceId, t.formId, t.versionId],
      foreignColumns: [formVersion.workspaceId, formVersion.formId, formVersion.id],
    }).onDelete("cascade"),
    index("submission_workspace_form_created_idx").on(t.workspaceId, t.formId, t.createdAt),
    // Responses waiting for the daily summary: at most a day's worth, so finding and taking
    // them stays fast however many responses a workspace has.
    index("submission_unalerted_idx")
      .on(t.workspaceId, t.formId)
      .where(sql`${t.status} = 'accepted' and ${t.alertedAt} is null`),
    // Hidden responses, for the release of the oldest first (release.ts).
    index("submission_over_quota_idx")
      .on(t.workspaceId, t.createdAt, t.id)
      .where(sql`${t.status} = 'over_quota'`),
    check("submission_status", sql`${t.status} in ('accepted', 'over_quota', 'spam')`),
    check("submission_counted", sql`${t.status} = 'spam' or ${t.counted}`),
    check("submission_answers_object", sql`jsonb_typeof(${t.answers}) = 'object'`),
    check("submission_hidden_object", sql`jsonb_typeof(${t.hidden}) = 'object'`),
    check("submission_variables_object", sql`jsonb_typeof(${t.variables}) = 'object'`),
    check("submission_email_length", sql`char_length(${t.email}) between 3 and 254`),
    check(
      "submission_proved_email",
      sql`${t.provedEmail} = lower(${t.provedEmail}) and char_length(${t.provedEmail}) between 3 and 320`,
    ),
    check("submission_join_ref", sql`${t.joinRef} ~ '^[0-9a-hjkmnp-tv-z]{10}$'`),
  ],
);

// One row per response, keyed by the idempotency key the form's page made for that fill:
// a double click or a retry finds the key and stores nothing new. A separate table so the
// uniqueness rule survives partitioning `submission` (ARCHITECTURE.md).
export const submissionKey = pgTable(
  "submission_key",
  {
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    formId: uuid("form_id").notNull(),
    idempotencyKey: uuid("idempotency_key").notNull(),
    submissionId: uuid("submission_id").notNull(),
    submissionCreatedAt: timestamp("submission_created_at", { withTimezone: true }).notNull(),
  },
  (t) => [
    primaryKey({ name: "submission_key_pk", columns: [t.formId, t.idempotencyKey] }),
    foreignKey({
      name: "submission_key_submission_fk",
      columns: [t.workspaceId, t.submissionCreatedAt, t.submissionId],
      foreignColumns: [submission.workspaceId, submission.createdAt, submission.id],
    }).onDelete("cascade"),
  ],
);
