import { VERIFY_LINK_TTL_MS } from "@papertwig/core/waitlist";
import { and, eq, sql } from "drizzle-orm";
import type { Db } from "./outbox.ts";
import { form } from "./schema/form.ts";
import { project } from "./schema/project.ts";
import { waitlist, waitlistEntry } from "./schema/waitlist.ts";

// A waitlist member's link as the pages Worker reads it (Phase 4 slice 5; ARCHITECTURE.md,
// Waitlist status). Like public-waitlist.ts, not a tenant repository: the workspace comes
// from the entry the token's hash finds on the host's project, never from request input,
// and the referral counts are scoped by it.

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
      boost: number;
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
    boost: row.boost,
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
