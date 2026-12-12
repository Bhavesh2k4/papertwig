import type { WaitlistVerifyPayload } from "@papertwig/core";
import { VERIFY_LINK_TTL_MS, VERIFY_RESEND_AFTER_MS } from "@papertwig/core/waitlist";
import { and, eq, gt, isNull, lt, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { type Db, insertResolvedOutbox, type Tx } from "./outbox.ts";
import { form } from "./schema/form.ts";
import { project } from "./schema/project.ts";
import { submissionKey } from "./schema/submission.ts";
import { usageCounter } from "./schema/usage.ts";
import { waitlistEntry } from "./schema/waitlist.ts";

// Waitlist entries as the pages Worker writes them (Phase 4 slice 2). Like
// public-submission.ts, not a tenant repository: the workspace comes from the published
// form the host resolves to (joins), or from the host's project and the token (verify),
// never from request input. Every statement is scoped by it.

/** A waitlist response's email and its confirmation link, made by the submit handler. */
export type WaitlistJoin = {
  /** core normaliseEmail. */
  email: string;
  /** core hashVerifyToken of the link's token. */
  tokenHash: string;
  /** Sealed into the waitlist.verify_email job. */
  payload: WaitlistVerifyPayload;
  key: CryptoKey;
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
    .set({ verifyTokenHash: input.join.tokenHash, verifySentAt: input.now })
    .where(
      and(
        eq(waitlistEntry.workspaceId, workspaceId),
        eq(waitlistEntry.formId, input.formId),
        eq(waitlistEntry.emailNormalised, input.join.email),
      ),
    );
  return { keyTaken: false, jobId: await queueVerifyEmail(tx, workspaceId, input.join) };
}

/** A new entry for an accepted response, and the job that emails its link. */
export async function addEntry(
  tx: Tx,
  workspaceId: string,
  input: { formId: string; submissionId: string; createdAt: Date; join: WaitlistJoin },
): Promise<string> {
  await tx.insert(waitlistEntry).values({
    id: uuidv7(),
    workspaceId,
    formId: input.formId,
    submissionId: input.submissionId,
    submissionCreatedAt: input.createdAt,
    emailNormalised: input.join.email,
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

/** Two joins with one email at once: the second one's insert hits the unique email. */
export function isEntryTaken(err: unknown): boolean {
  for (let e: unknown = err; e instanceof Error; e = e.cause) {
    const pg = e as Error & { code?: unknown; constraint?: unknown };
    if (pg.code === "23505" && pg.constraint === "waitlist_entry_form_email_unique") return true;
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
    .select({ id: waitlistEntry.id, workspaceId: waitlistEntry.workspaceId, formName: form.name })
    .from(waitlistEntry)
    .innerJoin(
      form,
      and(eq(form.workspaceId, waitlistEntry.workspaceId), eq(form.id, waitlistEntry.formId)),
    )
    .innerJoin(
      project,
      and(eq(project.workspaceId, form.workspaceId), eq(project.id, form.projectId)),
    );

/** The waitlist's name when `tokenHash` is a live link on this project's host; else null. */
export async function findVerifyLink(
  db: Db,
  projectSlug: string,
  tokenHash: string,
  now: Date,
): Promise<{ formName: string } | null> {
  const [row] = await joined(db).where(liveLink(projectSlug, tokenHash, now));
  return row ? { formName: row.formName } : null;
}

/**
 * Confirms the entry whose live link this is, once: the token is cleared, so the link
 * stops working. Null when it is not a live link on this project's host.
 */
export async function verifyEntry(
  db: Db,
  projectSlug: string,
  tokenHash: string,
  now: Date,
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
      .set({ verifiedAt: now, verifyTokenHash: null, verifySentAt: null })
      .where(and(eq(waitlistEntry.workspaceId, row.workspaceId), eq(waitlistEntry.id, row.id)));
    return { formName: row.formName };
  });
}

/**
 * Takes one email from the workspace's monthly allowance, in the job's transaction, if
 * there is one left: true when taken. One statement, so two jobs at once cannot both take
 * the last one. The workspace is the outbox row's. A rolled-back send gives it back.
 */
export async function takeEmail(
  tx: Tx,
  workspaceId: string,
  period: string,
  limit: number,
): Promise<boolean> {
  if (limit < 1) return false;
  const rows = await tx
    .insert(usageCounter)
    .values({ workspaceId, metric: "emails", period, count: 1 })
    .onConflictDoUpdate({
      target: [usageCounter.workspaceId, usageCounter.metric, usageCounter.period],
      set: { count: sql`${usageCounter.count} + 1`, updatedAt: new Date() },
      setWhere: lt(usageCounter.count, limit),
    })
    .returning({ count: usageCounter.count });
  return rows.length > 0;
}
