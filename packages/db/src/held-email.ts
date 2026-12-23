import type { BoardVerifyPayload, WaitlistVerifyPayload } from "@papertwig/core";
import { type PagesSite, pagesHost } from "@papertwig/core/pages-url";
import { currentPeriod, PLANS } from "@papertwig/core/plans";
import { HELD_EMAIL_DAYS, RETURNED_SHARE } from "@papertwig/core/release";
import { voteLink } from "@papertwig/core/vote";
import { hashVerifyToken, newVerifyToken } from "@papertwig/core/waitlist";
import { linkToken, statusLink } from "@papertwig/core/waitlist-status";
import { and, asc, eq, gt, inArray, isNotNull, isNull, type SQL, sql } from "drizzle-orm";
import { union } from "drizzle-orm/pg-core";
import { ownerOf, workspacesOf } from "./account.ts";
import { type Db, insertResolvedOutbox, type Tx } from "./outbox.ts";
import { comment, vote, voter } from "./schema/feedback.ts";
import { form } from "./schema/form.ts";
import { project } from "./schema/project.ts";
import { accountUsage } from "./schema/usage.ts";
import { waitlistEntry } from "./schema/waitlist.ts";
import { userPlans } from "./workspace.ts";

// Confirmation emails held back (Phase 9 slice 5; ARCHITECTURE.md, "What a limit held
// back"), for the jobs Worker. A waitlist signup or a voter is marked (`verify_held_at`,
// `held_at`) when the account had no emails left this month, or, for a signup, when the
// response was itself hidden (release.ts). Once the account has emails again, each gets a
// fresh link, longest-held first; the email is then counted as any other when it is sent.
//
// Not a tenant repository: the allowance is the account's, so this goes by owner, over all
// their workspaces. Owners come from the marked rows, never from input.

/** The month had no email left for a signup's link (an outbox job's `url`): sent later. */
export async function holdEntry(tx: Tx, workspaceId: string, url: string): Promise<void> {
  const tokenHash = await hashOf(url);
  if (!tokenHash) return;
  await tx
    .update(waitlistEntry)
    .set({ verifyHeldAt: sql`now()` })
    .where(
      and(
        eq(waitlistEntry.workspaceId, workspaceId),
        eq(waitlistEntry.verifyTokenHash, tokenHash),
        isNull(waitlistEntry.verifiedAt),
      ),
    );
}

/** The same for a vote's or a comment's link. */
export async function holdVoter(tx: Tx, workspaceId: string, url: string): Promise<void> {
  const tokenHash = await hashOf(url);
  if (!tokenHash) return;
  await tx
    .update(voter)
    .set({ heldAt: sql`now()` })
    .where(and(eq(voter.workspaceId, workspaceId), eq(voter.tokenHash, tokenHash)));
}

async function hashOf(url: string): Promise<string | null> {
  const token = linkToken(url);
  return token && hashVerifyToken(token);
}

const DAY_MS = 24 * 60 * 60 * 1000;
/** Signups, votes and comments older than this get no late email. */
const since = (now: Date) => new Date(now.getTime() - HELD_EMAIL_DAYS * DAY_MS);

/** Signups waiting for their email, not too old for it. */
export const heldEntry = (now: Date): SQL | undefined =>
  and(
    isNotNull(waitlistEntry.verifyHeldAt),
    isNull(waitlistEntry.verifiedAt),
    gt(waitlistEntry.createdAt, since(now)),
  );

/** The voter has a vote (or comment) waiting to be confirmed, not too old for an email. */
const waitingVote = (now: Date) =>
  sql<boolean>`exists (select 1 from ${vote} where ${vote.workspaceId} = ${voter.workspaceId} and ${vote.voterId} = ${voter.id} and ${vote.confirmedAt} is null and ${vote.createdAt} > ${since(now)})`;
const waitingComment = (now: Date) =>
  sql<boolean>`exists (select 1 from ${comment} where ${comment.workspaceId} = ${voter.workspaceId} and ${comment.voterId} = ${voter.id} and ${comment.confirmedAt} is null and ${comment.createdAt} > ${since(now)})`;
const heldVoter = (now: Date) =>
  and(isNotNull(voter.heldAt), sql`(${waitingVote(now)} or ${waitingComment(now)})`);

/**
 * The accounts, as their owners' ids, with an email held back and room for it: these may use
 * RETURNED_SHARE of the month's emails, and new signups and votes always have the rest.
 */
export async function accountsWithHeldEmails(db: Db, now: Date): Promise<string[]> {
  const held = union(
    db.select({ workspaceId: waitlistEntry.workspaceId }).from(waitlistEntry).where(heldEntry(now)),
    db.select({ workspaceId: voter.workspaceId }).from(voter).where(heldVoter(now)),
  ).as("held");
  const owners = await db
    .selectDistinct({ userId: sql<string | null>`${ownerOf(sql`${held.workspaceId}`)}` })
    .from(held);
  const userIds = owners.flatMap((o) => o.userId ?? []);
  if (userIds.length === 0) return [];
  const plans = await userPlans(db, userIds);
  const month = await db
    .select({ userId: accountUsage.userId, emails: accountUsage.count })
    .from(accountUsage)
    .where(
      and(
        inArray(accountUsage.userId, userIds),
        eq(accountUsage.metric, "emails"),
        eq(accountUsage.period, currentPeriod(now)),
      ),
    );
  const used = new Map(month.map((m) => [m.userId, m.emails]));
  return userIds.filter((id) => {
    const { emails } = PLANS[plans.get(id) ?? "free"].limits;
    return (used.get(id) ?? 0) < Math.floor(emails * RETURNED_SHARE);
  });
}

/** The account's signup whose email has waited longest, locked; none another run holds. */
function longestHeldEntry(tx: Tx, userId: string, now: Date) {
  return tx
    .select({
      id: waitlistEntry.id,
      workspaceId: waitlistEntry.workspaceId,
      heldAt: waitlistEntry.verifyHeldAt,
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

/** The same for a voter; `votes`: a vote waits for the link, not only a comment. */
function longestHeldVoter(tx: Tx, userId: string, now: Date) {
  return tx
    .select({
      id: voter.id,
      workspaceId: voter.workspaceId,
      heldAt: voter.heldAt,
      email: voter.emailNormalised,
      projectName: project.name,
      slug: project.slug,
      votes: waitingVote(now),
    })
    .from(voter)
    .innerJoin(
      project,
      and(eq(project.workspaceId, voter.workspaceId), eq(project.id, voter.projectId)),
    )
    .where(and(sql`${voter.workspaceId} in ${workspacesOf(userId)}`, heldVoter(now)))
    .orderBy(asc(voter.heldAt), asc(voter.id))
    .limit(1)
    .for("update", { of: voter, skipLocked: true });
}

/**
 * Gives the account's longest-held signup or voter a fresh link and queues its email: the
 * outbox row's id, for the queue, or null when none is held. The mark comes off in the same
 * transaction, so nobody is sent two. Rows being joined, confirmed or sent right now are
 * passed over.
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
  const origin = (slug: string) => `${site.protocol}//${pagesHost(site, slug)}`;
  return db.transaction(async (tx) => {
    const [entry] = await longestHeldEntry(tx, userId, now);
    const [person] = await longestHeldVoter(tx, userId, now);
    if (entry && (!person || Number(entry.heldAt) <= Number(person.heldAt))) {
      const { workspaceId, id } = entry;
      await tx
        .update(waitlistEntry)
        .set({ verifyTokenHash: tokenHash, verifySentAt: now, verifyHeldAt: null })
        .where(and(eq(waitlistEntry.workspaceId, workspaceId), eq(waitlistEntry.id, id)));
      const payload: WaitlistVerifyPayload = {
        email: entry.email,
        url: statusLink(origin(entry.slug), token),
        formName: entry.formName,
      };
      return (await insertResolvedOutbox(workspaceId, tx, key, "waitlist.verify_email", payload))
        .id;
    }
    if (!person) return null;
    const { workspaceId, id } = person;
    await tx
      .update(voter)
      .set({ tokenHash, sentAt: now, heldAt: null })
      .where(and(eq(voter.workspaceId, workspaceId), eq(voter.id, id)));
    const payload: BoardVerifyPayload = {
      email: person.email,
      url: voteLink(origin(person.slug), token),
      projectName: person.projectName,
      kind: person.votes ? "vote" : "comment",
    };
    return (await insertResolvedOutbox(workspaceId, tx, key, "board.verify_email", payload)).id;
  });
}
