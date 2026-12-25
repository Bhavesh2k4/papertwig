import { VERIFY_LINK_TTL_MS } from "@papertwig/core/waitlist";
import { orderOf, type WaitlistOrder } from "@papertwig/core/waitlist-position";
import { and, eq, gt, isNotNull, or, sql } from "drizzle-orm";
import type { Db } from "./outbox.ts";
import { form } from "./schema/form.ts";
import { project } from "./schema/project.ts";
import { submission } from "./schema/submission.ts";
import { upload } from "./schema/upload.ts";
import { waitlist, waitlistEntry } from "./schema/waitlist.ts";

// A waitlist member's link as the pages Worker reads it (Phase 4 slice 5; ARCHITECTURE.md,
// Waitlist status). Like public-waitlist.ts, not a tenant repository: the workspace comes
// from the entry the token's hash finds on the host's project, never from request input,
// and the referral counts are scoped by it.
//
// Leaving (slice 7): the same link lets the person remove themselves, from the confirm
// button's page or the status page. Their response goes, and the entry with it.

/** What a person's link shows: the confirm button, or (once confirmed) their status. */
export type EntryLink =
  | { state: "confirm"; formName: string }
  | {
      state: "status";
      formName: string;
      formSlug: string;
      /** False when the form is unpublished: there is nothing to share then. */
      published: boolean;
      /** Null until the positions job has placed the entry (at most a minute or so). */
      position: number | null;
      refCode: string;
      /** Whether friends move people up here. */
      order: WaitlistOrder;
      /** Friends who joined through the code and counted for this entry. */
      counted: number;
      /** Friends who joined through the code and have not confirmed. */
      pending: number;
    };

/**
 * What the link with this hash shows on this project's host: the confirm button while it
 * is a live, unconfirmed link; the entry's status once confirmed, with no expiry; null for
 * anything else (expired, replaced, another project's, unknown, or the entry is gone).
 */
export async function findEntryLink(
  db: Db,
  projectSlug: string,
  tokenHash: string,
  now: Date,
): Promise<EntryLink | null> {
  const [row] = await db
    .select({
      id: waitlistEntry.id,
      workspaceId: waitlistEntry.workspaceId,
      formId: waitlistEntry.formId,
      verifiedAt: waitlistEntry.verifiedAt,
      verifySentAt: waitlistEntry.verifySentAt,
      position: waitlistEntry.position,
      refCode: waitlistEntry.refCode,
      formName: form.name,
      formSlug: form.slug,
      formStatus: form.status,
      boost: waitlist.referralBoost,
    })
    .from(waitlistEntry)
    .innerJoin(
      form,
      and(eq(form.workspaceId, waitlistEntry.workspaceId), eq(form.id, waitlistEntry.formId)),
    )
    .innerJoin(
      project,
      and(eq(project.workspaceId, form.workspaceId), eq(project.id, form.projectId)),
    )
    .innerJoin(
      waitlist,
      and(
        eq(waitlist.workspaceId, waitlistEntry.workspaceId),
        eq(waitlist.formId, waitlistEntry.formId),
      ),
    )
    .where(and(eq(waitlistEntry.verifyTokenHash, tokenHash), eq(project.slug, projectSlug)));
  if (!row) return null;
  if (row.verifiedAt === null) {
    const live =
      row.verifySentAt !== null && row.verifySentAt.getTime() > now.getTime() - VERIFY_LINK_TTL_MS;
    return live ? { state: "confirm", formName: row.formName } : null;
  }
  return {
    state: "status",
    formName: row.formName,
    formSlug: row.formSlug,
    published: row.formStatus === "published",
    position: row.position,
    refCode: row.refCode,
    order: orderOf(row.boost),
    ...(await friendsOf(db, row)),
  };
}

/** The friends who joined through this entry's code, by the referrer index. */
async function friendsOf(
  db: Db,
  entry: { id: string; workspaceId: string; formId: string },
): Promise<{ counted: number; pending: number }> {
  const [friends] = await db
    .select({
      counted: sql<number>`count(*) filter (where ${waitlistEntry.referralCountedAt} is not null)::int`,
      pending: sql<number>`count(*) filter (where ${waitlistEntry.verifiedAt} is null)::int`,
    })
    .from(waitlistEntry)
    .where(
      and(
        eq(waitlistEntry.workspaceId, entry.workspaceId),
        eq(waitlistEntry.formId, entry.formId),
        eq(waitlistEntry.referredBy, entry.id),
      ),
    );
  return { counted: friends?.counted ?? 0, pending: friends?.pending ?? 0 };
}

/**
 * The person whose link this is leaves the waitlist (Phase 4 slice 7): their response is
 * deleted, and its entry with it (cascade), as the owner's Remove does. Works on the links
 * findEntryLink shows: a live unconfirmed one, or a confirmed one. Their friends stay, no
 * longer referred; a confirmed entry's going marks positions as changed (trigger). The
 * email can join again. True when something was removed; false for a dead link, another
 * project's, or a second press.
 */
export async function leaveWaitlist(
  db: Db,
  projectSlug: string,
  tokenHash: string,
  now: Date,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        workspaceId: waitlistEntry.workspaceId,
        formId: waitlistEntry.formId,
        submissionId: waitlistEntry.submissionId,
      })
      .from(waitlistEntry)
      .innerJoin(
        form,
        and(eq(form.workspaceId, waitlistEntry.workspaceId), eq(form.id, waitlistEntry.formId)),
      )
      .innerJoin(
        project,
        and(eq(project.workspaceId, form.workspaceId), eq(project.id, form.projectId)),
      )
      .where(
        and(
          eq(waitlistEntry.verifyTokenHash, tokenHash),
          eq(project.slug, projectSlug),
          or(
            isNotNull(waitlistEntry.verifiedAt),
            gt(waitlistEntry.verifySentAt, new Date(now.getTime() - VERIFY_LINK_TTL_MS)),
          ),
        ),
      )
      .for("update", { of: waitlistEntry });
    if (!row) return false;
    // As submission.ts dropSubmissions, which takes a signed-in WorkspaceId: the response's
    // files are detached (the jobs Worker's sweep deletes them within a day), then it goes.
    await tx
      .update(upload)
      .set({ submissionId: null, submissionCreatedAt: null })
      .where(
        and(
          eq(upload.workspaceId, row.workspaceId),
          eq(upload.formId, row.formId),
          eq(upload.submissionId, row.submissionId),
        ),
      );
    const gone = await tx
      .delete(submission)
      .where(
        and(
          eq(submission.workspaceId, row.workspaceId),
          eq(submission.formId, row.formId),
          eq(submission.id, row.submissionId),
        ),
      )
      .returning({ id: submission.id });
    return gone.length > 0;
  });
}
