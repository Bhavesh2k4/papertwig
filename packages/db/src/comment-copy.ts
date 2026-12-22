import { IDEA_COMMENTS_SNAPSHOT, type IdeaComments } from "@papertwig/core/comment";
import { PUBLIC_IDEA_STATUSES } from "@papertwig/core/feedback";
import { and, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import type { Db, Tx } from "./outbox.ts";
import { comment, idea, voter } from "./schema/feedback.ts";

// The KV copy of an idea's comments (Phase 7 slice 4; ARCHITECTURE.md, Feedback board),
// built from Postgres. Not a tenant repository: the workspace comes from the board being
// rebuilt (an outbox row) or from the host's project. Changes mark the idea
// (`comments_due`); the board's next rebuild writes its copy and clears the mark.

/** Comments shown on the board: confirmed, not hidden. */
export function shownComments(ws: string) {
  return and(eq(comment.workspaceId, ws), isNotNull(comment.confirmedAt), isNull(comment.hiddenAt));
}

/** The number of comments shown, per idea, for a select on `idea`. */
export function shownCommentCount(ws: string) {
  return sql<number>`(select count(*) from ${comment} where ${comment.workspaceId} = ${ws} and ${comment.ideaId} = ${idea.id} and ${comment.confirmedAt} is not null and ${comment.hiddenAt} is null)`.mapWith(
    Number,
  );
}

/** Marks ideas whose comments' copy must be written again. */
export async function markCommentsDue(tx: Tx, ws: string, ideaIds: string[]): Promise<void> {
  if (ideaIds.length === 0) return;
  await tx
    .update(idea)
    .set({ commentsDue: true })
    .where(and(eq(idea.workspaceId, ws), inArray(idea.id, ideaIds)));
}

/** The idea's copy as it is now: its newest IDEA_COMMENTS_SNAPSHOT shown, oldest first. */
export async function buildIdeaComments(
  db: Db | Tx,
  ws: string,
  ideaId: string,
): Promise<IdeaComments> {
  const rows = await db
    .select({
      id: comment.id,
      author: voter.name,
      body: comment.body,
      createdAt: comment.createdAt,
    })
    .from(comment)
    .innerJoin(voter, and(eq(voter.workspaceId, ws), eq(voter.id, comment.voterId)))
    .where(and(shownComments(ws), eq(comment.ideaId, ideaId)))
    .orderBy(desc(comment.createdAt), desc(comment.id))
    .limit(IDEA_COMMENTS_SNAPSHOT);
  return {
    v: 1,
    ideaId,
    comments: rows.reverse().map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
    builtAt: new Date().toISOString(),
  };
}

export type DueComments = { ideaId: string; copy: IdeaComments | null };

/**
 * For the board.snapshot job: the board's ideas marked due, each with its copy to write, or
 * null to delete it (no comment shown, or the idea is off the board). Clears the marks; a
 * comment that commits after this marks its idea again and queues another job.
 */
export async function takeDueComments(tx: Tx, ws: string, boardId: string): Promise<DueComments[]> {
  const due = await tx
    .update(idea)
    .set({ commentsDue: false })
    .where(and(eq(idea.workspaceId, ws), eq(idea.boardId, boardId), eq(idea.commentsDue, true)))
    .returning({ id: idea.id, status: idea.status });
  const out: DueComments[] = [];
  for (const row of due) {
    const copy = PUBLIC_IDEA_STATUSES.includes(row.status)
      ? await buildIdeaComments(tx, ws, row.id)
      : null;
    out.push({ ideaId: row.id, copy: copy && copy.comments.length > 0 ? copy : null });
  }
  return out;
}
