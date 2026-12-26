import {
  INVITES_A_DAY,
  REMIND_AFTER_DAYS,
  REMIND_UNTIL_DAYS,
  type TestimonialInvitePayload,
} from "@papertwig/core/testimonial-invite";
import { and, asc, count, eq, gt, inArray, isNull, lt, min, or, sql } from "drizzle-orm";
import { type Db, insertResolvedOutbox, type Tx } from "./outbox.ts";
import { collectionOfSlug } from "./public-testimonial.ts";
import { project } from "./schema/project.ts";
import { testimonialInvite as invite } from "./schema/testimonial-invite.ts";

// Sending the invites to leave a testimonial (Phase 10; core testimonial-invite.ts, jobs
// testimonial-invite.ts). Job code, not a tenant repository: each workspace comes from the
// stored row or the outbox row, never from input.

const DAY_MS = 24 * 3600_000;

/**
 * An email is due: the first, or the reminder. One given to the queue in the last day is left
 * alone; after that it is given again, as its job must have failed for good.
 */
function due(now: Date) {
  const ago = (days: number) => new Date(now.getTime() - days * DAY_MS);
  return and(
    isNull(invite.remindedAt),
    isNull(invite.repliedAt),
    isNull(invite.unsubscribedAt),
    isNull(invite.failedAt),
    or(isNull(invite.queuedAt), lt(invite.queuedAt, ago(1))),
    or(
      isNull(invite.sentAt),
      and(lt(invite.sentAt, ago(REMIND_AFTER_DAYS)), gt(invite.sentAt, ago(REMIND_UNTIL_DAYS))),
    ),
  );
}

/**
 * Gives the queue up to `limit` emails that are due, oldest invites first: at most `perDay` in
 * 24 hours for all customers together, and INVITES_A_DAY for a workspace, those that sent the
 * fewest going first. Nothing for a project whose page is off or locked, or whose plan has no
 * invites; its invites wait. The jobs' ids, for the queue.
 */
export async function queueInvites(
  db: Db,
  key: CryptoKey,
  { now, perDay, limit }: { now: Date; perDay: number; limit: number },
): Promise<string[]> {
  return db.transaction(async (tx) => {
    // Two runs at once take turns, or both would count the same day.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended('testimonial_invites', 0))`);
    const today = await tx
      .select({ workspaceId: invite.workspaceId, n: count() })
      .from(invite)
      .where(gt(invite.queuedAt, new Date(now.getTime() - DAY_MS)))
      .groupBy(invite.workspaceId);
    const used = new Map(today.map((t) => [t.workspaceId, t.n]));
    let left = Math.min(limit, perDay - today.reduce((n, t) => n + t.n, 0));
    if (left <= 0) return [];
    const projects = await tx
      .select({ workspaceId: invite.workspaceId, id: invite.projectId, slug: project.slug })
      .from(invite)
      .innerJoin(
        project,
        and(eq(project.workspaceId, invite.workspaceId), eq(project.id, invite.projectId)),
      )
      .where(and(due(now), eq(project.testimonialsOpen, true)))
      .groupBy(invite.workspaceId, invite.projectId, project.slug)
      .orderBy(min(invite.createdAt));
    const usedBy = (p: { workspaceId: string }) => used.get(p.workspaceId) ?? 0;
    projects.sort((a, b) => usedBy(a) - usedBy(b));
    const jobIds: string[] = [];
    for (const p of projects) {
      const room = Math.min(left, INVITES_A_DAY - usedBy(p));
      if (room <= 0) continue;
      const page = await collectionOfSlug(tx, p.slug);
      if (page?.state !== "open" || !page.invites) continue;
      const rows = await tx
        .select({ id: invite.id })
        .from(invite)
        .where(and(eq(invite.workspaceId, p.workspaceId), eq(invite.projectId, p.id), due(now)))
        .orderBy(asc(invite.createdAt), asc(invite.id))
        .limit(room)
        .for("update");
      if (rows.length === 0) continue;
      await tx
        .update(invite)
        .set({ queuedAt: now })
        .where(
          inArray(
            invite.id,
            rows.map((r) => r.id),
          ),
        );
      for (const { id } of rows) {
        const payload: TestimonialInvitePayload = { inviteId: id };
        const job = await insertResolvedOutbox(
          p.workspaceId,
          tx,
          key,
          "testimonial.invite",
          payload,
        );
        jobIds.push(job.id);
      }
      used.set(p.workspaceId, usedBy(p) + rows.length);
      left -= rows.length;
      if (left <= 0) break;
    }
    return jobIds;
  });
}

export type InviteToSend = {
  email: string;
  message: string;
  /** The first email went out before, so this is the reminder. */
  reminder: boolean;
  project: { name: string; slug: string };
};

/** The invite, held until the job ends; null when it is gone, answered or stopped since. */
export async function takeInvite(
  tx: Tx,
  workspaceId: string,
  id: string,
): Promise<InviteToSend | null> {
  const [row] = await tx
    .select({
      email: invite.email,
      message: invite.message,
      sentAt: invite.sentAt,
      name: project.name,
      slug: project.slug,
    })
    .from(invite)
    .innerJoin(
      project,
      and(eq(project.workspaceId, invite.workspaceId), eq(project.id, invite.projectId)),
    )
    .where(
      and(
        eq(invite.workspaceId, workspaceId),
        eq(invite.id, id),
        isNull(invite.remindedAt),
        isNull(invite.repliedAt),
        isNull(invite.unsubscribedAt),
        isNull(invite.failedAt),
      ),
    )
    .for("update", { of: invite });
  if (!row) return null;
  const { email, message, sentAt, name, slug } = row;
  return { email, message, reminder: sentAt !== null, project: { name, slug } };
}

/** Its email went out, or the address refused it: then it gets no more. */
export async function inviteSent(
  tx: Tx,
  workspaceId: string,
  id: string,
  outcome: "sent" | "reminded" | "failed",
): Promise<void> {
  const now = new Date();
  const change = {
    sent: { sentAt: now },
    reminded: { remindedAt: now },
    failed: { failedAt: now },
  }[outcome];
  await tx
    .update(invite)
    .set(change)
    .where(and(eq(invite.workspaceId, workspaceId), eq(invite.id, id)));
}
