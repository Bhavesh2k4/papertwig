import type { WaitlistVerifyPayload } from "@papertwig/core";
import { type PagesSite, pagesHost } from "@papertwig/core/pages-url";
import { HELD_EMAIL_DAYS } from "@papertwig/core/release";
import { hashVerifyToken, newVerifyToken } from "@papertwig/core/waitlist";
import { statusLink } from "@papertwig/core/waitlist-status";
import { and, asc, eq, gt, isNotNull, isNull, type SQL, sql } from "drizzle-orm";
import { ownerOf, workspacesOf } from "./account.ts";
import { type Db, insertResolvedOutbox, type Tx } from "./outbox.ts";
import { form } from "./schema/form.ts";
import { project } from "./schema/project.ts";
import { waitlistEntry } from "./schema/waitlist.ts";

// The confirmation emails of waitlist signups an upgrade unlocked (Phase 9 slice 5;
// ARCHITECTURE.md, "What a limit held back"), for the jobs Worker. release.ts lists the
// signup and marks it (`verify_held_at`); each then gets its first link, longest-held first, a
// few an hour, so thousands unlocked at once don't crowd out everyone else's email.
//
// Not a tenant repository: this goes by owner, over all their workspaces, so accounts can take
// turns. Owners come from the marked rows, never from input.

const DAY_MS = 24 * 60 * 60 * 1000;

/** Signups waiting for their email, not too old for it. */
export const heldEntry = (now: Date): SQL | undefined =>
  and(
    isNotNull(waitlistEntry.verifyHeldAt),
    isNull(waitlistEntry.verifiedAt),
    gt(waitlistEntry.createdAt, new Date(now.getTime() - HELD_EMAIL_DAYS * DAY_MS)),
  );

/** The accounts, as their owners' ids, with a signup waiting for its email. */
export async function accountsWithHeldEmails(db: Db, now: Date): Promise<string[]> {
  const held = db
    .selectDistinct({ workspaceId: waitlistEntry.workspaceId })
    .from(waitlistEntry)
    .where(heldEntry(now))
    .as("held");
  const owners = await db
    .selectDistinct({ userId: sql<string | null>`${ownerOf(sql`${held.workspaceId}`)}` })
    .from(held);
  return owners.flatMap((o) => o.userId ?? []);
}

/** The account's signup whose email has waited longest, locked; none another run holds. */
function longestHeld(tx: Tx, userId: string, now: Date) {
  return tx
    .select({
      id: waitlistEntry.id,
      workspaceId: waitlistEntry.workspaceId,
      email: waitlistEntry.emailNormalised,
      formName: form.name,
      slug: project.slug,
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
    .where(and(sql`${waitlistEntry.workspaceId} in ${workspacesOf(userId)}`, heldEntry(now)))
    .orderBy(asc(waitlistEntry.verifyHeldAt), asc(waitlistEntry.createdAt), asc(waitlistEntry.id))
    .limit(1)
    .for("update", { of: waitlistEntry, skipLocked: true });
}

/**
 * Gives the account's longest-held signup its link and queues the email: the outbox row's id,
 * for the queue, or null when none waits. The mark comes off in the same transaction, so
 * nobody is sent two. Rows being joined, confirmed or sent right now are passed over.
 */
export async function sendHeldEmail(
  db: Db,
  key: CryptoKey,
  site: PagesSite,
  userId: string,
  now: Date,
): Promise<string | null> {
  const token = newVerifyToken();
  const tokenHash = await hashVerifyToken(token);
  return db.transaction(async (tx) => {
    const [entry] = await longestHeld(tx, userId, now);
    if (!entry) return null;
    const { workspaceId, id } = entry;
    await tx
      .update(waitlistEntry)
      .set({ verifyTokenHash: tokenHash, verifySentAt: now, verifyHeldAt: null })
      .where(and(eq(waitlistEntry.workspaceId, workspaceId), eq(waitlistEntry.id, id)));
    const payload: WaitlistVerifyPayload = {
      email: entry.email,
      url: statusLink(`${site.protocol}//${pagesHost(site, entry.slug)}`, token),
      formName: entry.formName,
    };
    return (await insertResolvedOutbox(workspaceId, tx, key, "waitlist.verify_email", payload)).id;
  });
}
