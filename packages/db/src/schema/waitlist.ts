import { DEFAULT_REFERRAL_BOOST, MAX_REFERRAL_BOOST } from "@papertwig/core/waitlist-position";
import { sql } from "drizzle-orm";
import {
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
import { form } from "./form.ts";
import { submission } from "./submission.ts";

// A waitlist's own state (Phase 4 slice 4; ARCHITECTURE.md, Waitlist position): one row per
// form of kind `waitlist`, made by its first join. `next_seq` is the last `join_seq` given
// out; `referral_boost` the places a counted referral is worth (core waitlist-position.ts).
// Positions are recalculated by a job, at most once a minute: anything that can move them
// adds one to `positions_version` (a confirm, here; deleting a confirmed entry, by the
// trigger in migration 0013), and the jobs Worker (nudged, or at a check run) queues a job
// when it is ahead of `positions_queued_version` and the last was queued a minute ago or more. Version
// numbers, not times: a change that commits just after a job was queued is never missed.
export const waitlist = pgTable(
  "waitlist",
  {
    formId: uuid("form_id").primaryKey(),
    workspaceId: text("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    nextSeq: integer("next_seq").notNull().default(0),
    referralBoost: integer("referral_boost").notNull().default(DEFAULT_REFERRAL_BOOST),
    positionsVersion: integer("positions_version").notNull().default(0),
    positionsQueuedVersion: integer("positions_queued_version").notNull().default(0),
    positionsQueuedAt: timestamp("positions_queued_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    foreignKey({
      name: "waitlist_form_fk",
      columns: [t.workspaceId, t.formId],
      foreignColumns: [form.workspaceId, form.id],
    }).onDelete("cascade"),
    unique("waitlist_workspace_form_unique").on(t.workspaceId, t.formId),
    // The jobs Worker looks for changed waitlists across all workspaces.
    index("waitlist_positions_due_idx")
      .on(t.formId)
      .where(sql`${t.positionsVersion} <> ${t.positionsQueuedVersion}`),
    check("waitlist_next_seq", sql`${t.nextSeq} >= 0`),
    check(
      "waitlist_referral_boost",
      sql`${t.referralBoost} between 0 and ${sql.raw(String(MAX_REFERRAL_BOOST))}`,
    ),
  ],
);

// One person on a waitlist (Phase 4 slice 2; ARCHITECTURE.md, Waitlist): a form of kind
// `waitlist` holds each email once (core normaliseEmail), however often it is sent. The
// entry points at the response that created it and goes with it, and with its form.
//
// `verify_token_hash` is the SHA-256 of the latest confirmation link's token (the token is
// never stored); `verify_sent_at` is when that link was made, which dates its expiry and
// the resend cooldown (core waitlist.ts). Confirming clears `verify_sent_at` only: the same
// link is then the person's status page, for good (slice 5, core waitlist-status.ts).
// `verify_held_at`: the confirmation email is held back, since when: the month had no emails
// left, or the signup itself was hidden until now. The jobs Worker sends it with a fresh
// link once the account has emails again (held-email.ts, Phase 9 slice 5).
//
// Referrals (slice 3; core waitlist-referral.ts): `ref_code` is the entry's own `?ref=`
// code; `referred_by` the entry whose code the person joined with, on the same form (its
// key includes the form; deleting the referrer clears only this column, by hand in
// migration 0012, as drizzle-kit cannot write `SET NULL (column)`). `email_canonical` is
// the inbox without plus tag or Gmail dots; `referral_counted_at` is when the confirmed
// invitee counted for their referrer, and one inbox counts once per form (unique index).
// Positions (slice 4): `join_seq` is the entry's place in joining order, from its
// waitlist's counter (the waitlist key makes sure the row exists); `position` is set by the
// positions job, for confirmed entries only.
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
    verifyHeldAt: timestamp("verify_held_at", { withTimezone: true }),
    refCode: text("ref_code").notNull(),
    referredBy: uuid("referred_by"),
    emailCanonical: text("email_canonical").notNull(),
    referralCountedAt: timestamp("referral_counted_at", { withTimezone: true }),
    joinSeq: integer("join_seq").notNull(),
    position: integer("position"),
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
    foreignKey({
      name: "waitlist_entry_waitlist_fk",
      columns: [t.workspaceId, t.formId],
      foreignColumns: [waitlist.workspaceId, waitlist.formId],
    }).onDelete("cascade"),
    unique("waitlist_entry_form_join_seq_unique").on(t.formId, t.joinSeq),
    unique("waitlist_entry_form_email_unique").on(t.formId, t.emailNormalised),
    unique("waitlist_entry_token_unique").on(t.verifyTokenHash),
    unique("waitlist_entry_ref_code_unique").on(t.refCode),
    unique("waitlist_entry_workspace_form_id_unique").on(t.workspaceId, t.formId, t.id),
    foreignKey({
      name: "waitlist_entry_referrer_fk",
      columns: [t.workspaceId, t.formId, t.referredBy],
      foreignColumns: [t.workspaceId, t.formId, t.id],
    }).onDelete("set null"),
    index("waitlist_entry_workspace_form_referrer_idx").on(t.workspaceId, t.formId, t.referredBy),
    // Entries whose confirmation email waits, oldest first (held-email.ts).
    index("waitlist_entry_held_idx")
      .on(t.workspaceId, t.createdAt)
      .where(sql`${t.verifyHeldAt} is not null`),
    uniqueIndex("waitlist_entry_counted_unique")
      .on(t.formId, t.emailCanonical)
      .where(sql`${t.referralCountedAt} is not null`),
    check(
      "waitlist_entry_email",
      sql`char_length(${t.emailNormalised}) between 3 and 254 and ${t.emailNormalised} = lower(btrim(${t.emailNormalised}))`,
    ),
    check(
      "waitlist_entry_token_hash",
      sql`${t.verifyTokenHash} is null or ${t.verifyTokenHash} ~ '^[0-9a-f]{64}$'`,
    ),
    check("waitlist_entry_ref_code", sql`${t.refCode} ~ '^[0-9a-hjkmnp-tv-z]{10}$'`),
    check("waitlist_entry_not_own_referrer", sql`${t.referredBy} <> ${t.id}`),
    check(
      "waitlist_entry_counted_verified",
      sql`${t.referralCountedAt} is null or ${t.verifiedAt} is not null`,
    ),
    check("waitlist_entry_join_seq", sql`${t.joinSeq} > 0`),
    check(
      "waitlist_entry_position",
      sql`${t.position} is null or (${t.position} > 0 and ${t.verifiedAt} is not null)`,
    ),
  ],
);
