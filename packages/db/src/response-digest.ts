import type { ResponseDigestPayload } from "@papertwig/core";
import { and, asc, eq, inArray, isNull, type SQL, sql } from "drizzle-orm";
import { type Db, insertResolvedOutbox, type Tx } from "./outbox.ts";
import { member, user } from "./schema/auth.ts";
import { form } from "./schema/form.ts";
import { outbox } from "./schema/outbox.ts";
import { submission } from "./schema/submission.ts";

// The daily summary of new responses (Phase 3 slice 9), to everyone in the workspace (owner,
// 2026-12-25), for the jobs Worker. Not a
// tenant repository: the scheduled task finds the workspaces that have waiting responses,
// and each job's workspace comes from its outbox row, never from the payload (AGENTS.md).

const waiting = and(eq(submission.status, "accepted"), isNull(submission.alertedAt));

/**
 * Writes one `workspace.response_digest` outbox row (sealed with `key`) for each workspace
 * with accepted responses not yet in a summary, unless one is already waiting to run.
 * Returns the rows' ids, for the queue.
 */
export async function queueResponseDigests(db: Db, key: CryptoKey, day: string): Promise<string[]> {
  return db.transaction(async (tx) => {
    const rows = await tx
      .selectDistinct({ workspaceId: submission.workspaceId })
      .from(submission)
      .where(
        and(
          waiting,
          sql`not exists (select 1 from ${outbox} where ${outbox.workspaceId} = ${submission.workspaceId}
            and ${outbox.topic} = 'workspace.response_digest' and ${outbox.processedAt} is null)`,
        ),
      );
    const ids: string[] = [];
    for (const { workspaceId } of rows) {
      const payload: ResponseDigestPayload = { day };
      const { id } = await insertResolvedOutbox(
        workspaceId,
        tx,
        key,
        "workspace.response_digest",
        payload,
      );
      ids.push(id);
    }
    return ids;
  });
}

export type ResponseDigest = {
  /** Responses this summary took, over all forms. */
  total: number;
  /** Most responses first, then by name. */
  forms: { formId: string; name: string; count: number }[];
  /** The workspace's owner and members with a verified email, in a fixed order. */
  recipients: { userId: string; email: string }[];
};

/**
 * Takes every accepted response of the workspace not yet in a summary and marks it, in the
 * caller's transaction: if the email then fails, rolling back puts them back for the next
 * try. Concurrent claims wait on the rows' locks, so each response is taken once. Null when
 * nothing is waiting.
 */
export async function claimResponseDigest(
  tx: Tx,
  workspaceId: string,
): Promise<ResponseDigest | null> {
  const taken = await tx
    .update(submission)
    .set({ alertedAt: sql`now()` })
    .where(and(eq(submission.workspaceId, workspaceId), waiting))
    .returning({ formId: submission.formId });
  if (taken.length === 0) return null;

  const counts = new Map<string, number>();
  for (const { formId } of taken) counts.set(formId, (counts.get(formId) ?? 0) + 1);
  const names = await tx
    .select({ id: form.id, name: form.name })
    .from(form)
    .where(and(eq(form.workspaceId, workspaceId), inArray(form.id, [...counts.keys()])));
  const forms = names
    .map((f) => ({ formId: f.id, name: f.name, count: counts.get(f.id) ?? 0 }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));

  return { total: taken.length, forms, recipients: await verifiedPeople(tx, workspaceId) };
}

/** The workspace's owners with a verified address: who gets its notices and alerts. */
export async function workspaceOwners(
  tx: Db | Tx,
  workspaceId: string,
): Promise<{ userId: string; email: string }[]> {
  return verifiedPeople(tx, workspaceId, eq(member.role, "owner"));
}

/**
 * Where replies to a form's thank-you email go: the person picked, or the owner when none is
 * picked or that person has left. Null when nobody has a verified address.
 */
export async function replyAddress(
  tx: Db | Tx,
  workspaceId: string,
  userId: string | undefined,
): Promise<string | null> {
  const picked = userId ? await verifiedPeople(tx, workspaceId, eq(user.id, userId)) : [];
  const [to] = picked.length > 0 ? picked : await workspaceOwners(tx, workspaceId);
  return to?.email ?? null;
}

/** The people in the workspace now, so someone who has left gets nothing. */
async function verifiedPeople(
  tx: Db | Tx,
  workspaceId: string,
  only?: SQL,
): Promise<{ userId: string; email: string }[]> {
  return tx
    .select({ userId: user.id, email: user.email })
    .from(member)
    .innerJoin(user, eq(user.id, member.userId))
    .where(and(eq(member.organizationId, workspaceId), only, eq(user.emailVerified, true)))
    .orderBy(asc(user.id));
}
