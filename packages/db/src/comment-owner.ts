import { and, desc, eq, sql } from "drizzle-orm";
import { markCommentsDue } from "./comment-copy.ts";
import { queue } from "./feedback.ts";
import type { Db } from "./outbox.ts";
import { comment, idea, voter } from "./schema/feedback.ts";
import type { WorkspaceId } from "./tenant.ts";

// Tenant repository for the owner's tools on comments (Phase 7 slice 4b): an idea's
// comments in the dashboard, hiding, showing and deleting one. Like idea-owner.ts, every
// statement is scoped by the workspace and the project's board, and each change marks the
// idea's comments copy due and queues the board's rebuild at once (`jobIds`), so a hidden
// comment leaves the board within about a minute.

/** The most comments an idea's dashboard page lists, newest first. */
export const IDEA_COMMENTS_LIMIT = 500;

export type OwnerComment = {
  id: string;
  body: string;
  name: string | null;
  /** The commenter's address: the owner and members see it, never the public. */
  email: string;
  /** Shown once confirmed by the commenter's emailed link (or a remembered browser). */
  confirmed: boolean;
  hidden: boolean;
  /** Times visitors reported it (slice 4b); the owner decides. */
  reports: number;
  createdAt: Date;
};

export type CommentChange = { ok: true; jobIds: string[] } | { ok: false; error: "not_found" };

/** The idea's comments, newest first, waiting ones included. */
export async function listIdeaComments(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  ideaId: string,
): Promise<OwnerComment[]> {
  return db
    .select({
      id: comment.id,
      body: comment.body,
      name: voter.name,
      email: voter.emailNormalised,
      confirmed: sql<boolean>`${comment.confirmedAt} is not null`,
      hidden: sql<boolean>`${comment.hiddenAt} is not null`,
      reports: comment.reportCount,
      createdAt: comment.createdAt,
    })
    .from(comment)
    .innerJoin(voter, and(eq(voter.workspaceId, workspaceId), eq(voter.id, comment.voterId)))
    .where(
      and(
        eq(comment.workspaceId, workspaceId),
        eq(comment.ideaId, ideaId),
        onBoardOf(workspaceId, projectId),
      ),
    )
    .orderBy(desc(comment.createdAt), desc(comment.id))
    .limit(IDEA_COMMENTS_LIMIT);
}

/** Hides a comment from the board, or shows it again. A waiting one can only be deleted. */
export async function setCommentHidden(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  projectId: string,
  commentId: string,
  hidden: boolean,
): Promise<CommentChange> {
  return db.transaction(async (tx): Promise<CommentChange> => {
    const [row] = await tx
      .update(comment)
      .set({ hiddenAt: hidden ? sql`now()` : null, updatedAt: sql`now()` })
      .where(
        and(commentOf(workspaceId, projectId, commentId), sql`${comment.confirmedAt} is not null`),
      )
      .returning({ ideaId: comment.ideaId });
    if (!row) return { ok: false, error: "not_found" };
    await markCommentsDue(tx, workspaceId, [row.ideaId]);
    return { ok: true, jobIds: await queue(workspaceId, tx, key, projectId) };
  });
}

/** Deletes a comment for good. */
export async function deleteComment(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  projectId: string,
  commentId: string,
): Promise<CommentChange> {
  return db.transaction(async (tx): Promise<CommentChange> => {
    const [row] = await tx
      .delete(comment)
      .where(commentOf(workspaceId, projectId, commentId))
      .returning({ ideaId: comment.ideaId });
    if (!row) return { ok: false, error: "not_found" };
    await markCommentsDue(tx, workspaceId, [row.ideaId]);
    return { ok: true, jobIds: await queue(workspaceId, tx, key, projectId) };
  });
}

/** The comment's idea is on the project's board. */
function onBoardOf(workspaceId: WorkspaceId, projectId: string) {
  return sql`${comment.ideaId} in (select ${idea.id} from ${idea} join board on board.id = ${idea.boardId} where ${idea.workspaceId} = ${workspaceId} and board.workspace_id = ${workspaceId} and board.project_id = ${projectId})`;
}

function commentOf(workspaceId: WorkspaceId, projectId: string, commentId: string) {
  return and(
    eq(comment.workspaceId, workspaceId),
    eq(comment.id, commentId),
    onBoardOf(workspaceId, projectId),
  );
}
