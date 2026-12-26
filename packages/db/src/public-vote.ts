import { type IdeaStatus, VOTABLE_IDEA_STATUSES } from "@papertwig/core/feedback";
import { PENDING_VOTE_DAYS } from "@papertwig/core/vote";
import {
  normaliseEmail,
  VERIFY_LINK_TTL_MS,
  VERIFY_RESEND_AFTER_MS,
} from "@papertwig/core/waitlist";
import { canonicalEmail } from "@papertwig/core/waitlist-referral";
import { and, eq, gt, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { markCommentsDue } from "./comment-copy.ts";
import { queueFeedbackWebhooks } from "./feedback-webhook.ts";
import { type Db, insertResolvedOutbox, type Tx } from "./outbox.ts";
import { boardOfSlug, queueBoardSnapshots, type SlugBoard } from "./public-board.ts";
import { board, comment, idea, vote, voter } from "./schema/feedback.ts";
import { project } from "./schema/project.ts";

// Votes on a feedback board, from the pages Worker and the jobs Worker's cleanup (Phase 7
// slice 1b; ARCHITECTURE.md, Feedback board). Not a tenant repository: the workspace comes
// from the host's project, never from request input. A vote's voter is either the one the
// browser's signed cookie names, checked here to be confirmed and of this project, or the
// one its typed address finds; that vote then waits for its emailed link.

export type VoteError = "not_found" | "closed";

/**
 * The board at `projectSlug` when it takes votes and comments, with the idea `ideaId` on it
 * in one of `statuses`: votes leave shipped ideas out (slice 5), comments take any public.
 */
export async function votableIdea(
  tx: Tx,
  projectSlug: string,
  ideaId: string,
  statuses: readonly IdeaStatus[] = VOTABLE_IDEA_STATUSES,
): Promise<{ ok: true; board: SlugBoard } | { ok: false; error: VoteError }> {
  const found = await boardOfSlug(tx, projectSlug);
  if (!found) return { ok: false, error: "not_found" };
  if (!found.open) return { ok: false, error: "closed" };
  const [row] = await tx
    .select({ id: idea.id })
    .from(idea)
    .where(
      and(
        eq(idea.workspaceId, found.workspaceId),
        eq(idea.boardId, found.boardId),
        eq(idea.id, ideaId),
        inArray(idea.status, [...statuses]),
      ),
    )
    // A merge (db idea-owner.ts) locks the idea for update: a vote waits for it, then reads
    // the idea again and finds it declined, so no vote is left on a merged idea.
    .for("key share");
  return row ? { ok: true, board: found } : { ok: false, error: "closed" };
}

export type KnownVoteResult =
  | { ok: true; state: "counted" | "removed"; jobIds: string[] }
  | { ok: false; error: VoteError | "unknown_voter" };

/**
 * A vote, or taking one back, from a browser that host remembers (`voterId` from its signed
 * cookie). `unknown_voter` when that voter is gone, unconfirmed or of another project: the
 * page then asks for the email again. Counted at once; a change queues the board's rebuild
 * (the pages Worker sends it delayed, so a burst of votes is one rebuild).
 */
export async function voteAsKnown(
  db: Db,
  key: CryptoKey,
  input: { projectSlug: string; voterId: string; ideaId: string; vote: boolean },
): Promise<KnownVoteResult> {
  return db.transaction(async (tx): Promise<KnownVoteResult> => {
    const found = await votableIdea(tx, input.projectSlug, input.ideaId);
    if (!found.ok) return found;
    const ws = found.board.workspaceId;
    const [known] = await tx
      .select({ id: voter.id })
      .from(voter)
      .where(
        and(
          eq(voter.workspaceId, ws),
          eq(voter.projectId, found.board.projectId),
          eq(voter.id, input.voterId),
          isNotNull(voter.confirmedAt),
        ),
      );
    if (!known) return { ok: false, error: "unknown_voter" };

    const changed = input.vote
      ? await tx
          .insert(vote)
          .values({
            workspaceId: ws,
            ideaId: input.ideaId,
            voterId: known.id,
            confirmedAt: sql`now()`,
          })
          .onConflictDoUpdate({
            target: [vote.ideaId, vote.voterId],
            set: { confirmedAt: sql`now()` },
            setWhere: isNull(vote.confirmedAt),
          })
          .returning({ ideaId: vote.ideaId })
      : await tx
          .delete(vote)
          .where(
            and(
              eq(vote.workspaceId, ws),
              eq(vote.ideaId, input.ideaId),
              eq(vote.voterId, known.id),
            ),
          )
          .returning({ ideaId: vote.ideaId });
    const jobIds =
      changed.length > 0
        ? await queueBoardSnapshots(tx, key, eq(board.id, found.board.boardId))
        : [];
    return { ok: true, state: input.vote ? "counted" : "removed", jobIds };
  });
}

export type EmailVoteResult =
  | { ok: true; state: "check_email"; jobId: string }
  | { ok: true; state: "sent_already" }
  | { ok: false; error: VoteError };

/**
 * A vote from a browser that host doesn't remember: kept waiting, under the project's voter
 * for this inbox (made if new), until a link is opened. A new link (`tokenHash`, its `url`)
 * goes out unless one went in the last VERIFY_RESEND_AFTER_MS; it replaces the last one.
 * The email goes to the address the voter first typed (one inbox, core canonicalEmail).
 */
export async function voteByEmail(
  db: Db,
  key: CryptoKey,
  input: {
    projectSlug: string;
    ideaId: string;
    email: string;
    tokenHash: string;
    url: string;
    now: Date;
  },
): Promise<EmailVoteResult> {
  return db.transaction(async (tx): Promise<EmailVoteResult> => {
    const found = await votableIdea(tx, input.projectSlug, input.ideaId);
    if (!found.ok) return found;
    const ws = found.board.workspaceId;
    const linked = await emailVoter(tx, key, found.board, { ...input, kind: "vote" });
    await tx
      .insert(vote)
      .values({ workspaceId: ws, ideaId: input.ideaId, voterId: linked.voterId })
      .onConflictDoNothing();
    return linked.state === "check_email"
      ? { ok: true, state: "check_email", jobId: linked.jobId }
      : { ok: true, state: "sent_already" };
  });
}

export type EmailedVoter =
  | { voterId: string; state: "check_email"; jobId: string }
  | { voterId: string; state: "sent_already" };

/**
 * The project's voter for this inbox (made if new; a name given replaces the one kept), and
 * a new link (`tokenHash`, its `url`) emailed to them unless one went in the last
 * VERIFY_RESEND_AFTER_MS; it replaces the last one. The email goes to the address the voter
 * first typed (one inbox, core canonicalEmail). For a vote or a comment (slice 4).
 */
export async function emailVoter(
  tx: Tx,
  key: CryptoKey,
  found: SlugBoard,
  input: {
    email: string;
    name?: string;
    tokenHash: string;
    url: string;
    now: Date;
    kind: "vote" | "comment";
  },
): Promise<EmailedVoter> {
  const ws = found.workspaceId;
  const email = normaliseEmail(input.email);
  const name = input.name ? input.name : null;
  const [row] = await tx
    .insert(voter)
    .values({
      id: uuidv7(),
      workspaceId: ws,
      projectId: found.projectId,
      emailNormalised: email,
      emailCanonical: canonicalEmail(email),
      name,
    })
    .onConflictDoUpdate({
      target: [voter.projectId, voter.emailCanonical],
      set: { name: sql`coalesce(excluded.name, ${voter.name})`, updatedAt: sql`now()` },
    })
    .returning({ id: voter.id, email: voter.emailNormalised, sentAt: voter.sentAt });
  if (!row) throw new Error("voter upsert returned no row");

  const resend =
    row.sentAt === null || input.now.getTime() - row.sentAt.getTime() >= VERIFY_RESEND_AFTER_MS;
  if (!resend) return { voterId: row.id, state: "sent_already" };
  await tx
    .update(voter)
    .set({ tokenHash: input.tokenHash, sentAt: input.now })
    .where(and(eq(voter.workspaceId, ws), eq(voter.id, row.id)));
  const job = await insertResolvedOutbox(ws, tx, key, "board.verify_email", {
    email: row.email,
    url: input.url,
    projectName: found.projectName,
    kind: input.kind,
  });
  return { voterId: row.id, state: "check_email", jobId: job.id };
}

/**
 * The emailed link: confirms the voter whose live link (made within VERIFY_LINK_TTL_MS) this
 * is, on this host's project, and their waiting votes and comments (slice 4). The link keeps
 * working until it expires or a newer one replaces it, so opening it twice, or in another
 * browser, never asks for a new email (owner, 2026-12-24). The voter's id for the browser's
 * cookie, the rebuild to enqueue when something now shows, and the idea of the newest comment
 * confirmed, to go back to. Null when the link isn't live here. `webhookJobIds`: the comments'
 * webhooks (slice 10), to enqueue now.
 */
export async function confirmVoter(
  db: Db,
  key: CryptoKey,
  input: { projectSlug: string; tokenHash: string; now: Date },
): Promise<{
  voterId: string;
  jobIds: string[];
  webhookJobIds: string[];
  commentIdeaId: string | null;
} | null> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ id: voter.id, workspaceId: voter.workspaceId, projectId: voter.projectId })
      .from(voter)
      .innerJoin(
        project,
        and(eq(project.workspaceId, voter.workspaceId), eq(project.id, voter.projectId)),
      )
      .where(
        and(
          eq(voter.tokenHash, input.tokenHash),
          gt(voter.sentAt, new Date(input.now.getTime() - VERIFY_LINK_TTL_MS)),
          eq(project.slug, input.projectSlug),
        ),
      )
      .for("update", { of: voter });
    if (!row) return null;
    const ws = row.workspaceId;
    await tx
      .update(voter)
      .set({ confirmedAt: sql`coalesce(${voter.confirmedAt}, now())` })
      .where(and(eq(voter.workspaceId, ws), eq(voter.id, row.id)));
    const counted = await tx
      .update(vote)
      .set({ confirmedAt: sql`now()` })
      .where(and(eq(vote.workspaceId, ws), eq(vote.voterId, row.id), isNull(vote.confirmedAt)))
      .returning({ ideaId: vote.ideaId });
    const posted = await tx
      .update(comment)
      .set({ confirmedAt: sql`now()` })
      .where(
        and(eq(comment.workspaceId, ws), eq(comment.voterId, row.id), isNull(comment.confirmedAt)),
      )
      .returning({ id: comment.id, ideaId: comment.ideaId, createdAt: comment.createdAt });
    await markCommentsDue(tx, ws, [...new Set(posted.map((p) => p.ideaId))]);
    const newest = posted.reduce<(typeof posted)[number] | null>(
      (a, b) => (a && a.createdAt >= b.createdAt ? a : b),
      null,
    );
    const jobIds =
      counted.length > 0 || posted.length > 0
        ? await queueBoardSnapshots(
            tx,
            key,
            and(eq(board.workspaceId, ws), eq(board.projectId, row.projectId)) ?? sql`false`,
          )
        : [];
    const webhookJobIds = await queueFeedbackWebhooks(
      tx,
      ws,
      key,
      posted.map((p) => ({
        event: "feedback.comment.created" as const,
        subjectId: p.id,
        subjectAt: p.createdAt,
      })),
    );
    return { voterId: row.id, jobIds, webhookJobIds, commentIdeaId: newest?.ideaId ?? null };
  });
}

/**
 * The voter for an email Google proved (core google-email.ts), made if new and confirmed, for the
 * browser's cookie; null when the board isn't open. What waits under this email stays waiting:
 * anyone could have typed it, so only its emailed link, or pressing again here, lets it through.
 */
export async function voterByProvedEmail(
  db: Db,
  projectSlug: string,
  email: string,
): Promise<string | null> {
  return db.transaction(async (tx) => {
    const found = await boardOfSlug(tx, projectSlug);
    if (!found?.open) return null;
    const emailNormalised = normaliseEmail(email);
    const [row] = await tx
      .insert(voter)
      .values({
        id: uuidv7(),
        workspaceId: found.workspaceId,
        projectId: found.projectId,
        emailNormalised,
        emailCanonical: canonicalEmail(emailNormalised),
        confirmedAt: sql`now()`,
      })
      .onConflictDoUpdate({
        target: [voter.projectId, voter.emailCanonical],
        set: { confirmedAt: sql`coalesce(${voter.confirmedAt}, now())`, updatedAt: sql`now()` },
      })
      .returning({ id: voter.id });
    if (!row) throw new Error("voter upsert returned no row");
    return row.id;
  });
}

/**
 * The jobs Worker's hourly cleanup, all workspaces: votes and comments (slice 4) still
 * waiting after PENDING_VOTE_DAYS, then voters never confirmed in that time who wrote no
 * idea and have no vote or comment left. Nothing public changes: waiting ones never showed.
 *
 * One waits longer while its voter's latest link still works.
 */
export async function deletePendingVotes(
  db: Db,
  now: Date,
): Promise<{ votes: number; comments: number; voters: number }> {
  const before = new Date(now.getTime() - PENDING_VOTE_DAYS * 24 * 60 * 60 * 1000);
  const liveSince = new Date(now.getTime() - VERIFY_LINK_TTL_MS);
  const notSoon = (row: typeof vote | typeof comment) =>
    sql`not exists (select 1 from ${voter} where ${voter.workspaceId} = ${row.workspaceId} and ${voter.id} = ${row.voterId} and ${voter.sentAt} > ${liveSince})`;
  const votes = await db
    .delete(vote)
    .where(and(isNull(vote.confirmedAt), lt(vote.createdAt, before), notSoon(vote)))
    .returning({ ideaId: vote.ideaId });
  const comments = await db
    .delete(comment)
    .where(and(isNull(comment.confirmedAt), lt(comment.createdAt, before), notSoon(comment)))
    .returning({ id: comment.id });
  const voters = await db
    .delete(voter)
    .where(
      and(
        isNull(voter.confirmedAt),
        lt(voter.createdAt, before),
        sql`not exists (select 1 from ${vote} where ${vote.workspaceId} = ${voter.workspaceId} and ${vote.voterId} = ${voter.id})`,
        sql`not exists (select 1 from ${idea} where ${idea.workspaceId} = ${voter.workspaceId} and ${idea.authorVoterId} = ${voter.id})`,
        sql`not exists (select 1 from ${comment} where ${comment.workspaceId} = ${voter.workspaceId} and ${comment.voterId} = ${voter.id})`,
      ),
    )
    .returning({ id: voter.id });
  return { votes: votes.length, comments: comments.length, voters: voters.length };
}
