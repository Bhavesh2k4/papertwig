import { PUBLIC_IDEA_STATUSES } from "@papertwig/core/feedback";
import { PENDING_VOTE_DAYS } from "@papertwig/core/vote";
import {
  normaliseEmail,
  VERIFY_LINK_TTL_MS,
  VERIFY_RESEND_AFTER_MS,
} from "@papertwig/core/waitlist";
import { canonicalEmail } from "@papertwig/core/waitlist-referral";
import { and, eq, gt, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { type Db, insertResolvedOutbox, type Tx } from "./outbox.ts";
import { boardOfSlug, queueBoardSnapshots, type SlugBoard } from "./public-board.ts";
import { board, idea, vote, voter } from "./schema/feedback.ts";
import { project } from "./schema/project.ts";

// Votes on a feedback board, from the pages Worker and the jobs Worker's cleanup (Phase 7
// slice 1b; ARCHITECTURE.md, Feedback board). Not a tenant repository: the workspace comes
// from the host's project, never from request input. A vote's voter is either the one the
// browser's signed cookie names, checked here to be confirmed and of this project, or the
// one its typed address finds; that vote then waits for its emailed link.

export type VoteError = "not_found" | "closed";

/** The board at `projectSlug` when it takes votes, with the public idea `ideaId` on it. */
async function votableIdea(
  tx: Tx,
  projectSlug: string,
  ideaId: string,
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
        inArray(idea.status, [...PUBLIC_IDEA_STATUSES]),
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
    const email = normaliseEmail(input.email);
    const [row] = await tx
      .insert(voter)
      .values({
        id: uuidv7(),
        workspaceId: ws,
        projectId: found.board.projectId,
        emailNormalised: email,
        emailCanonical: canonicalEmail(email),
      })
      .onConflictDoUpdate({
        target: [voter.projectId, voter.emailCanonical],
        set: { updatedAt: sql`now()` },
      })
      .returning({ id: voter.id, email: voter.emailNormalised, sentAt: voter.sentAt });
    if (!row) throw new Error("voter upsert returned no row");

    await tx
      .insert(vote)
      .values({ workspaceId: ws, ideaId: input.ideaId, voterId: row.id })
      .onConflictDoNothing();

    const resend =
      row.sentAt === null || input.now.getTime() - row.sentAt.getTime() >= VERIFY_RESEND_AFTER_MS;
    if (!resend) return { ok: true, state: "sent_already" };
    await tx
      .update(voter)
      .set({ tokenHash: input.tokenHash, sentAt: input.now })
      .where(and(eq(voter.workspaceId, ws), eq(voter.id, row.id)));
    const job = await insertResolvedOutbox(ws, tx, key, "board.verify_email", {
      email: row.email,
      url: input.url,
      projectName: found.board.projectName,
    });
    return { ok: true, state: "check_email", jobId: job.id };
  });
}

/**
 * The emailed link: confirms the voter whose live link (made within VERIFY_LINK_TTL_MS) this
 * is, on this host's project, and their waiting votes; the link then works no more. The
 * voter's id for the browser's cookie, and the rebuild to enqueue when votes now count.
 * Null when the link isn't live here.
 */
export async function confirmVoter(
  db: Db,
  key: CryptoKey,
  input: { projectSlug: string; tokenHash: string; now: Date },
): Promise<{ voterId: string; jobIds: string[] } | null> {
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
      .set({
        confirmedAt: sql`coalesce(${voter.confirmedAt}, now())`,
        tokenHash: null,
        sentAt: null,
      })
      .where(and(eq(voter.workspaceId, ws), eq(voter.id, row.id)));
    const counted = await tx
      .update(vote)
      .set({ confirmedAt: sql`now()` })
      .where(and(eq(vote.workspaceId, ws), eq(vote.voterId, row.id), isNull(vote.confirmedAt)))
      .returning({ ideaId: vote.ideaId });
    const jobIds =
      counted.length > 0
        ? await queueBoardSnapshots(
            tx,
            key,
            and(eq(board.workspaceId, ws), eq(board.projectId, row.projectId)) ?? sql`false`,
          )
        : [];
    return { voterId: row.id, jobIds };
  });
}

/**
 * The jobs Worker's hourly cleanup, all workspaces: votes still waiting after
 * PENDING_VOTE_DAYS, then voters never confirmed in that time who wrote no idea and have no
 * vote left. Nothing public changes: waiting votes never counted.
 */
export async function deletePendingVotes(
  db: Db,
  now: Date,
): Promise<{ votes: number; voters: number }> {
  const before = new Date(now.getTime() - PENDING_VOTE_DAYS * 24 * 60 * 60 * 1000);
  const votes = await db
    .delete(vote)
    .where(and(isNull(vote.confirmedAt), lt(vote.createdAt, before)))
    .returning({ ideaId: vote.ideaId });
  const voters = await db
    .delete(voter)
    .where(
      and(
        isNull(voter.confirmedAt),
        lt(voter.createdAt, before),
        sql`not exists (select 1 from ${vote} where ${vote.workspaceId} = ${voter.workspaceId} and ${vote.voterId} = ${voter.id})`,
        sql`not exists (select 1 from ${idea} where ${idea.workspaceId} = ${voter.workspaceId} and ${idea.authorVoterId} = ${voter.id})`,
      ),
    )
    .returning({ id: voter.id });
  return { votes: votes.length, voters: voters.length };
}
