import { sql } from "drizzle-orm";
import { check, foreignKey, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { organization } from "./auth.ts";
import { form } from "./form.ts";
import { submission } from "./submission.ts";

// One person on a waitlist (Phase 4 slice 2; ARCHITECTURE.md, Waitlist): a form of kind
// `waitlist` holds each email once (core normaliseEmail), however often it is sent. The
// entry points at the response that created it and goes with it, and with its form.
//
// `verify_token_hash` is the SHA-256 of the latest confirmation link's token (the token is
// never stored); `verify_sent_at` is when that link was made, which dates its expiry and
// the resend cooldown (core waitlist.ts). Both are cleared once `verified_at` is set.
// Referrals and positions (slices 3 and 4) add their own columns.
export const waitlistEntry = pgTable(
  "waitlist_entry",
  {
    id: uuid("id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    formId: uuid("form_id").notNull(),
    submissionId: uuid("submission_id").notNull(),
    submissionCreatedAt: timestamp("submission_created_at", { withTimezone: true }).notNull(),
    emailNormalised: text("email_normalised").notNull(),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    verifyTokenHash: text("verify_token_hash"),
    verifySentAt: timestamp("verify_sent_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    foreignKey({
      name: "waitlist_entry_form_fk",
      columns: [t.workspaceId, t.formId],
      foreignColumns: [form.workspaceId, form.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "waitlist_entry_submission_fk",
      columns: [t.workspaceId, t.submissionCreatedAt, t.submissionId],
      foreignColumns: [submission.workspaceId, submission.createdAt, submission.id],
    }).onDelete("cascade"),
    unique("waitlist_entry_form_email_unique").on(t.formId, t.emailNormalised),
    unique("waitlist_entry_token_unique").on(t.verifyTokenHash),
    check(
      "waitlist_entry_email",
      sql`char_length(${t.emailNormalised}) between 3 and 254 and ${t.emailNormalised} = lower(btrim(${t.emailNormalised}))`,
    ),
    check(
      "waitlist_entry_token_hash",
      sql`${t.verifyTokenHash} is null or ${t.verifyTokenHash} ~ '^[0-9a-f]{64}$'`,
    ),
    check(
      "waitlist_entry_verified_clears_token",
      sql`${t.verifiedAt} is null or ${t.verifyTokenHash} is null`,
    ),
  ],
);
