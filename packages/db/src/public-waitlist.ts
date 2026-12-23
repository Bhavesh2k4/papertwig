import type { WaitlistVerifyPayload } from "@papertwig/core";
import { VERIFY_LINK_TTL_MS, VERIFY_RESEND_AFTER_MS } from "@papertwig/core/waitlist";
import { canonicalEmail, newRefCode, referralOutcome } from "@papertwig/core/waitlist-referral";
import { and, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { takeAccountUsage } from "./account.ts";
import { type Db, insertResolvedOutbox, type Tx } from "./outbox.ts";
import { form } from "./schema/form.ts";
import { project } from "./schema/project.ts";
import { submissionKey } from "./schema/submission.ts";
import { usageCounter } from "./schema/usage.ts";
import { waitlist, waitlistEntry } from "./schema/waitlist.ts";

// Waitlist entries as the pages Worker writes them (Phase 4 slice 2). Like
// public-submission.ts, not a tenant repository: the workspace comes from the published
// form the host resolves to (joins), or from the host's project and the token (verify),
// never from request input. Every statement is scoped by it.
//
// Referrals (slice 3): a new entry gets its own ref code, and the referrer whose code the
// link carried, looked up on this form only. Confirming counts the referral when core
// referralOutcome says so; one inbox counts once per form (waitlist_entry_counted_unique).
//
// Positions (slice 4): a new entry takes the next `join_seq` from its waitlist's row (made
// by the first join), whose lock makes joins to one waitlist take turns, as the workspace's
// usage counter already does. A confirm marks the waitlist's positions as changed; the jobs
// Worker recalculates them (waitlist-position.ts).
//
// Status (slice 5): confirming keeps the link's token, so the emailed link is then the
// person's status page (public-waitlist-status.ts).
//
// Two other ways in, for the jobs Worker (Phase 9 slice 5): release.ts lists a signup that
// was stored hidden, and held-email.ts sends a link the month had no email for. A new link or
// a confirm here takes the entry's `verify_held_at` mark off.

/** A waitlist response's email and its confirmation link, made by the submit handler. */
export type WaitlistJoin = {
  /** core normaliseEmail. */
  email: string;
  /** core hashVerifyToken of the link's token. */
  tokenHash: string;
  /** Sealed into the waitlist.verify_email job. */
  payload: WaitlistVerifyPayload;
  key: CryptoKey;
  /** core readRefCode of the link's `?ref=`; null when it had none or a bad one. */
  ref: string | null;
};

type Existing = {
  submissionId: string;
  submissionCreatedAt: Date;
  verifiedAt: Date | null;
  verifySentAt: Date | null;
};

/** The form's entry for this email, locked until the transaction ends; undefined if none. */
export async function lockEntry(
  tx: Tx,
  workspaceId: string,
  formId: string,
  email: string,
): Promise<Existing | undefined> {
  const [row] = await tx
    .select({
      submissionId: waitlistEntry.submissionId,
      submissionCreatedAt: waitlistEntry.submissionCreatedAt,
      verifiedAt: waitlistEntry.verifiedAt,
      verifySentAt: waitlistEntry.verifySentAt,
    })
    .from(waitlistEntry)
    .where(
      and(
        eq(waitlistEntry.workspaceId, workspaceId),
        eq(waitlistEntry.formId, formId),
        eq(waitlistEntry.emailNormalised, email),
      ),
    )
    .for("update");
  return row;
}

/**
 * The same email joins again. Nothing new is stored or counted; the page's idempotency key
 * points at the first response, so a retry of this request also succeeds. An unconfirmed
 * entry gets a new link once the last one is VERIFY_RESEND_AFTER_MS old. Returns the job
 * to enqueue, or null; `keyTaken` when the key was already stored (a duplicate).
 */
export async function rejoin(
  tx: Tx,
  workspaceId: string,
  input: { formId: string; idempotencyKey: string; now: Date; join: WaitlistJoin },
  existing: Existing,
): Promise<{ keyTaken: boolean; jobId: string | null }> {
  const keyed = await tx
    .insert(submissionKey)
    .values({
      workspaceId,
      formId: input.formId,
      idempotencyKey: input.idempotencyKey,
      submissionId: existing.submissionId,
      submissionCreatedAt: existing.submissionCreatedAt,
    })
    .onConflictDoNothing()
    .returning({ id: submissionKey.submissionId });
  if (keyed.length === 0) return { keyTaken: true, jobId: null };
  const due =
    existing.verifiedAt === null &&
    (existing.verifySentAt === null ||
      input.now.getTime() - existing.verifySentAt.getTime() >= VERIFY_RESEND_AFTER_MS);
  if (!due) return { keyTaken: false, jobId: null };
  await tx
    .update(waitlistEntry)
    .set({ verifyTokenHash: input.join.tokenHash, verifySentAt: input.now, verifyHeldAt: null })
    .where(
      and(
        eq(waitlistEntry.workspaceId, workspaceId),
        eq(waitlistEntry.formId, input.formId),
        eq(waitlistEntry.emailNormalised, input.join.email),
      ),
    );
  return { keyTaken: false, jobId: await queueVerifyEmail(tx, workspaceId, input.join) };
}

/**
 * A new entry for an accepted response, and the job that emails its link. The referrer is
 * the entry with the link's ref code on this same form; any other code is ignored.
 */
export async function addEntry(
  tx: Tx,
  workspaceId: string,
  input: { formId: string; submissionId: string; createdAt: Date; join: WaitlistJoin },
): Promise<string> {
  const referrer = input.join.ref
    ? await tx
        .select({ id: waitlistEntry.id })
        .from(waitlistEntry)
        .where(
          and(
            eq(waitlistEntry.workspaceId, workspaceId),
            eq(waitlistEntry.formId, input.formId),
            eq(waitlistEntry.refCode, input.join.ref),
          ),
        )
    : [];
  const [seq] = await tx
    .insert(waitlist)
    .values({ formId: input.formId, workspaceId, nextSeq: 1 })
    .onConflictDoUpdate({
      target: waitlist.formId,
      set: { nextSeq: sql`${waitlist.nextSeq} + 1`, updatedAt: input.createdAt },
      setWhere: eq(waitlist.workspaceId, workspaceId),
    })
    .returning({ next: waitlist.nextSeq });
  // The form key makes another workspace's row for this form impossible; never write one.
  if (!seq) throw new Error("waitlist belongs to another workspace");
  await tx.insert(waitlistEntry).values({
    id: uuidv7(),
    workspaceId,
    formId: input.formId,
    joinSeq: seq.next,
    submissionId: input.submissionId,
    submissionCreatedAt: input.createdAt,
    emailNormalised: input.join.email,
    emailCanonical: canonicalEmail(input.join.email),
    refCode: newRefCode(),
    referredBy: referrer[0]?.id ?? null,
    verifyTokenHash: input.join.tokenHash,
    verifySentAt: input.createdAt,
  });
  return queueVerifyEmail(tx, workspaceId, input.join);
}

async function queueVerifyEmail(tx: Tx, workspaceId: string, join: WaitlistJoin) {
  const { id } = await insertResolvedOutbox(
    workspaceId,
    tx,
    join.key,
    "waitlist.verify_email",
    join.payload,
  );
  return id;
}

/**
 * Two joins with one email at once: the second one's insert hits the unique email. Or a
 * new ref code was already taken (50 bits, so all but never). Either way, run it again.
 */
export function isEntryTaken(err: unknown): boolean {
  return (
    isUniqueViolation(err, "waitlist_entry_form_email_unique") ||
    isUniqueViolation(err, "waitlist_entry_ref_code_unique")
  );
}

function isUniqueViolation(err: unknown, constraint: string): boolean {
  for (let e: unknown = err; e instanceof Error; e = e.cause) {
    const pg = e as Error & { code?: unknown; constraint?: unknown };
    if (pg.code === "23505" && pg.constraint === constraint) return true;
  }
  return false;
}

/** Live links only: unconfirmed, made within VERIFY_LINK_TTL_MS, on this host's project. */
function liveLink(projectSlug: string, tokenHash: string, now: Date) {
  return and(
    eq(waitlistEntry.verifyTokenHash, tokenHash),
    isNull(waitlistEntry.verifiedAt),
    gt(waitlistEntry.verifySentAt, new Date(now.getTime() - VERIFY_LINK_TTL_MS)),
    eq(project.slug, projectSlug),
  );
}

const joined = (db: Db | Tx) =>
  db
    .select({
      id: waitlistEntry.id,
      workspaceId: waitlistEntry.workspaceId,
      formId: waitlistEntry.formId,
      email: waitlistEntry.emailNormalised,
      canonical: waitlistEntry.emailCanonical,
      referredBy: waitlistEntry.referredBy,
      formName: form.name,
    })
    .from(waitlistEntry)
    .innerJoin(
      form,
      and(eq(form.workspaceId, waitlistEntry.workspaceId), eq(form.id, waitlistEntry.formId)),
    )
    .innerJoin(
      project,
      and(eq(project.workspaceId, form.workspaceId), eq(project.id, form.projectId)),
    );

/**
 * Confirms the entry whose live link this is, once. The token stays: the link then shows
 * the person's status (findEntryLink). Null when it is not a live, unconfirmed link on
 * this project's host. A referred entry
 * then counts for its referrer, in the same transaction (countReferral), and the
 * waitlist's positions are marked as changed (the entry now has a place).
 */
export async function verifyEntry(
  db: Db,
  projectSlug: string,
  tokenHash: string,
  now: Date,
  isDisposable: (email: string) => boolean,
): Promise<{ formName: string } | null> {
  return db.transaction(async (tx) => {
    const [row] = await joined(tx)
      .where(liveLink(projectSlug, tokenHash, now))
      .for("update", {
        of: waitlistEntry,
      });
    if (!row) return null;
    await tx
      .update(waitlistEntry)
      .set({ verifiedAt: now, verifySentAt: null, verifyHeldAt: null })
      .where(and(eq(waitlistEntry.workspaceId, row.workspaceId), eq(waitlistEntry.id, row.id)));
    if (row.referredBy)
      await countReferral(tx, { ...row, referredBy: row.referredBy }, now, isDisposable);
    await tx
      .update(waitlist)
      .set({ positionsVersion: sql`${waitlist.positionsVersion} + 1` })
      .where(and(eq(waitlist.workspaceId, row.workspaceId), eq(waitlist.formId, row.formId)));
    return { formName: row.formName };
  });
}

/**
 * The confirmed invitee counts for their referrer, unless core referralOutcome refuses it
 * or this inbox already counted on this form (the unique index; the savepoint keeps the
 * confirmation when two variants of one inbox confirm at once).
 */
async function countReferral(
  tx: Tx,
  invitee: {
    id: string;
    workspaceId: string;
    formId: string;
    email: string;
    canonical: string;
    referredBy: string;
  },
  now: Date,
  isDisposable: (email: string) => boolean,
): Promise<void> {
  const [referrer] = await tx
    .select({ canonical: waitlistEntry.emailCanonical })
    .from(waitlistEntry)
    .where(
      and(
        eq(waitlistEntry.workspaceId, invitee.workspaceId),
        eq(waitlistEntry.formId, invitee.formId),
        eq(waitlistEntry.id, invitee.referredBy),
      ),
    );
  if (!referrer) return;
  const outcome = referralOutcome({
    inviteeEmail: invitee.email,
    inviteeCanonical: invitee.canonical,
    referrerCanonical: referrer.canonical,
    isDisposable,
  });
  if (outcome !== "counts") return;
  try {
    await tx.transaction((sp) =>
      sp
        .update(waitlistEntry)
        .set({ referralCountedAt: now })
        .where(
          and(eq(waitlistEntry.workspaceId, invitee.workspaceId), eq(waitlistEntry.id, invitee.id)),
        ),
    );
  } catch (err) {
    if (!isUniqueViolation(err, "waitlist_entry_counted_unique")) throw err;
  }
}

/**
 * Takes one email from the monthly allowance of the workspace's account, in the job's
 * transaction, if there is one left: true when taken. One statement, so two jobs at once
 * cannot both take the last one. The workspace is the outbox row's. A rolled-back send
 * gives it back.
 */
export async function takeEmail(
  tx: Tx,
  workspaceId: string,
  period: string,
  limit: number,
): Promise<boolean> {
  if (limit < 1) return false;
  // The allowance is the account's (all of the owner's workspaces); the workspace's own
  // count goes up beside it. Without an owner row the workspace counts alone.
  const account = await takeAccountUsage(tx, workspaceId, "emails", period, limit);
  if (account === "full") return false;
  const rows = await tx
    .insert(usageCounter)
    .values({ workspaceId, metric: "emails", period, count: 1 })
    .onConflictDoUpdate({
      target: [usageCounter.workspaceId, usageCounter.metric, usageCounter.period],
      set: { count: sql`${usageCounter.count} + 1`, updatedAt: new Date() },
      setWhere: account === "alone" ? lt(usageCounter.count, limit) : undefined,
    })
    .returning({ count: usageCounter.count });
  return rows.length > 0;
}
