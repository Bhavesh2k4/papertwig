import type { IdeaComments } from "@papertwig/core/comment";
import { PUBLIC_IDEA_STATUSES } from "@papertwig/core/feedback";
import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { buildIdeaComments, markCommentsDue, shownComments } from "./comment-copy.ts";
import { queueFeedbackWebhooks } from "./feedback-webhook.ts";
import type { Db, Tx } from "./outbox.ts";
import { boardOfSlug, queueBoardSnapshots } from "./public-board.ts";
import { emailVoter, type VoteError, votableIdea } from "./public-vote.ts";
import { board, comment, idea, voter } from "./schema/feedback.ts";

// Comments on a feedback board's ideas, from the pages Worker (Phase 7 slice 4;
// ARCHITECTURE.md, Feedback board). Not a tenant repository: the workspace comes from the
// host's project, never from request input. As for votes (public-vote.ts), the commenter is
// either the confirmed voter the browser's signed cookie names, or the one its typed
// address finds; that comment then waits for the emailed link. A comment that shows marks
// its idea's copy due and queues the board's rebuild (sent delayed by the pages Worker).

type Posted = { id: string; createdAt: string };

export type KnownCommentResult =
  /** `jobIds`: the board's rebuild, to send delayed; `webhookJobIds` (slice 10), now. */
  | { ok: true; comment: Posted; jobIds: string[]; webhookJobIds: string[] }
  | { ok: false; error: VoteError | "unknown_voter" };

/**
 * A comment from a browser this host remembers (`voterId` from its signed cookie): shown
 * from the next rebuild. `unknown_voter` when that voter is gone, unconfirmed or of another
 * project: the page then asks for the email. A name given replaces the one kept.
 */
export async function commentAsKnown(
  db: Db,
  key: CryptoKey,
  input: { projectSlug: string; voterId: string; ideaId: string; body: string; name: string },
): Promise<KnownCommentResult> {
  return db.transaction(async (tx): Promise<KnownCommentResult> => {
    const found = await votableIdea(tx, input.projectSlug, input.ideaId, PUBLIC_IDEA_STATUSES);
    if (!found.ok) return found;
    const ws = found.board.workspaceId;
    const [known] = await tx
      .update(voter)
      .set(input.name ? { name: input.name } : { updatedAt: sql`now()` })
      .where(
        and(
          eq(voter.workspaceId, ws),
          eq(voter.projectId, found.board.projectId),
          eq(voter.id, input.voterId),
          isNotNull(voter.confirmedAt),
        ),
      )
      .returning({ id: voter.id });
    if (!known) return { ok: false, error: "unknown_voter" };
    const posted = await insertComment(tx, ws, input.ideaId, known.id, input.body, true);
    await markCommentsDue(tx, ws, [input.ideaId]);
    const jobIds = await queueBoardSnapshots(tx, key, eq(board.id, found.board.boardId));
    const webhookJobIds = await queueFeedbackWebhooks(tx, ws, key, [
      {
        event: "feedback.comment.created",
        subjectId: posted.id,
        subjectAt: new Date(posted.createdAt),
      },
    ]);
    return { ok: true, comment: posted, jobIds, webhookJobIds };
  });
}

export type EmailCommentResult =
  | { ok: true; state: "check_email"; comment: Posted; jobId: string }
  | { ok: true; state: "sent_already"; comment: Posted }
  | { ok: false; error: VoteError };

/**
 * A comment from a browser this host doesn't remember: kept waiting, never shown, under the
 * project's voter for this inbox, until a link is opened (public-vote.ts emailVoter).
 */
export async function commentByEmail(
  db: Db,
  key: CryptoKey,
  input: {
    projectSlug: string;
    ideaId: string;
    body: string;
    name: string;
    email: string;
    tokenHash: string;
    url: string;
    now: Date;
  },
): Promise<EmailCommentResult> {
  return db.transaction(async (tx): Promise<EmailCommentResult> => {
    const found = await votableIdea(tx, input.projectSlug, input.ideaId, PUBLIC_IDEA_STATUSES);
    if (!found.ok) return found;
    const linked = await emailVoter(tx, key, found.board, { ...input, kind: "comment" });
    const ws = found.board.workspaceId;
    const posted = await insertComment(tx, ws, input.ideaId, linked.voterId, input.body, false);
    return linked.state === "check_email"
      ? { ok: true, state: "check_email", comment: posted, jobId: linked.jobId }
      : { ok: true, state: "sent_already", comment: posted };
  });
}

async function insertComment(
  tx: Tx,
  ws: string,
  ideaId: string,
  voterId: string,
  body: string,
  confirmed: boolean,
): Promise<Posted> {
  const [row] = await tx
    .insert(comment)
    .values({
      id: uuidv7(),
      workspaceId: ws,
      ideaId,
      voterId,
      body,
      confirmedAt: confirmed ? sql`now()` : null,
    })
    .returning({ id: comment.id, createdAt: comment.createdAt });
  if (!row) throw new Error("comment insert returned no row");
  return { id: row.id, createdAt: row.createdAt.toISOString() };
}

/**
 * The comments of the public idea `ideaId` on the board at `projectSlug`, read from the
 * database: the pages Worker's fallback when the idea's KV copy is missing. Null when there
 * is no such idea.
 */
export async function readIdeaCommentsOfSlug(
  db: Db,
  projectSlug: string,
  ideaId: string,
): Promise<{ boardId: string; workspaceId: string; copy: IdeaComments } | null> {
  return db.transaction(async (tx) => {
    const found = await boardOfSlug(tx, projectSlug);
    if (!found?.open) return null;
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
      );
    if (!row) return null;
    const copy = await buildIdeaComments(tx, found.workspaceId, ideaId);
    return { boardId: found.boardId, workspaceId: found.workspaceId, copy };
  });
}

/**
 * The pages Worker found no KV copy of an idea's comments: marks it due and queues the
 * board's rebuild, unless one is waiting already (it then writes this copy too).
 */
export async function queueCommentsRebuild(
  db: Db,
  key: CryptoKey,
  found: { boardId: string; workspaceId: string },
  ideaId: string,
): Promise<string[]> {
  return db.transaction(async (tx) => {
    await markCommentsDue(tx, found.workspaceId, [ideaId]);
    return queueBoardSnapshots(tx, key, eq(board.id, found.boardId));
  });
}

/**
 * A visitor's report of a comment shown on the board at `projectSlug` (slice 4b): adds one
 * to its count for the owner, and changes nothing public. False when no such comment shows
 * there (hidden, waiting, another project's, or the board closed).
 */
export async function reportComment(
  db: Db,
  projectSlug: string,
  commentId: string,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const found = await boardOfSlug(tx, projectSlug);
    if (!found?.open) return false;
    const ws = found.workspaceId;
    const rows = await tx
      .update(comment)
      .set({ reportCount: sql`${comment.reportCount} + 1` })
      .where(
        and(
          shownComments(ws),
          eq(comment.id, commentId),
          sql`${comment.ideaId} in (select ${idea.id} from ${idea} where ${idea.workspaceId} = ${ws} and ${idea.boardId} = ${found.boardId} and ${inArray(idea.status, [...PUBLIC_IDEA_STATUSES])})`,
        ),
      )
      .returning({ id: comment.id });
    return rows.length > 0;
  });
}
