import { PUBLIC_IDEA_STATUSES } from "@papertwig/core/feedback";
import { DIGEST_STATUSES, type DigestStatus, digestWindow } from "@papertwig/core/feedback-digest";
import {
  and,
  asc,
  desc,
  eq,
  gt,
  gte,
  inArray,
  isNotNull,
  isNull,
  lt,
  or,
  type SQL,
  sql,
} from "drizzle-orm";
import { type Db, insertResolvedOutbox, type Tx } from "./outbox.ts";
import { board, changelogPost, comment, idea, vote, voter } from "./schema/feedback.ts";
import { project } from "./schema/project.ts";

// The board's weekly email (Phase 7 slice 8; ARCHITECTURE.md, Feedback board), for the
// jobs Worker's `board.digest`. Not a tenant repository: the workspace comes from the board
// row being queued, then from the outbox row. A person follows the board's public ideas they
// wrote, or confirmed a vote or a comment on; only the confirmed and subscribed are emailed.
// One job per board per week, in voter id order from `digest_cursor`, so a retry or the
// next batch picks up after the last person emailed. The board's row is locked for the job.

const PUBLIC = sql.raw(PUBLIC_IDEA_STATUSES.map((s) => `'${s}'`).join(", "));

/** `voter` (the outer query's) follows the idea whose id and author are these columns. */
function followsIdea(
  workspaceId: string,
  ideaId: SQL | typeof idea.id,
  author: SQL | typeof idea.authorVoterId,
) {
  return sql`(${author} = ${voter.id}
    or exists (select 1 from ${vote} x where x.workspace_id = ${workspaceId}
      and x.idea_id = ${ideaId} and x.voter_id = ${voter.id} and x.confirmed_at is not null)
    or exists (select 1 from ${comment} c where c.workspace_id = ${workspaceId}
      and c.idea_id = ${ideaId} and c.voter_id = ${voter.id} and c.confirmed_at is not null))`;
}

/** `voter` follows one of the board's public ideas, or one of `ideaIds` when given. */
function follows(workspaceId: string, boardId: string | SQL, ideaIds?: readonly string[]) {
  const among =
    ideaIds === undefined
      ? sql`i.status in (${PUBLIC})`
      : sql`i.id in (${sql.join(
          ideaIds.map((id) => sql`${id}`),
          sql`, `,
        )})`;
  return sql`exists (select 1 from ${idea} i where i.workspace_id = ${workspaceId}
    and i.board_id = ${boardId} and ${among}
    and ${followsIdea(workspaceId, sql`i.id`, sql`i.author_voter_id`)})`;
}

/** Confirmed, subscribed people of the board's project. */
function reachable(workspaceId: string, projectId: string) {
  return and(
    eq(voter.workspaceId, workspaceId),
    eq(voter.projectId, projectId),
    isNotNull(voter.confirmedAt),
    isNull(voter.unsubscribedAt),
  );
}

/** A subquery counting who follows the board's ideas and can be emailed (the dashboard's). */
export function digestFollowers(workspaceId: string, boardId: string | SQL, projectId: string) {
  return sql`select count(*)::int from ${voter}
    where ${reachable(workspaceId, projectId)} and ${follows(workspaceId, boardId)}`;
}

/**
 * The Monday run: one `board.digest` row for each switched-on, open board not yet queued for
 * `week`, which starts that week over (no one emailed yet). A second run the same week
 * finds them queued and writes nothing. Returns the outbox ids to enqueue.
 */
export async function queueBoardDigests(db: Db, key: CryptoKey, week: string): Promise<string[]> {
  return db.transaction(async (tx) => {
    const boards = await tx
      .update(board)
      .set({ digestWeek: week, digestCursor: null, digestSent: 0, digestStoppedAt: null })
      .where(
        and(
          eq(board.digestsOn, true),
          eq(board.enabled, true),
          or(isNull(board.digestWeek), lt(board.digestWeek, week)),
        ),
      )
      .returning({ id: board.id, workspaceId: board.workspaceId });
    const ids: string[] = [];
    for (const b of boards) {
      const payload = { boardId: b.id, week };
      ids.push((await insertResolvedOutbox(b.workspaceId, tx, key, "board.digest", payload)).id);
    }
    return ids;
  });
}

export type DigestIdea = { id: string; title: string; status: DigestStatus };
export type DigestRecipient = { voterId: string; email: string; ideas: DigestIdea[] };

export type DigestBatch =
  /** Switched off, closed, stopped, or another week queued since: nothing to send. */
  | { state: "gone" }
  /** No post and no idea moved that week: nobody is emailed. */
  | { state: "empty" }
  | {
      state: "send";
      projectName: string;
      projectSlug: string;
      /** The week's new posts, newest first. */
      posts: { title: string; slug: string }[];
      recipients: DigestRecipient[];
    };

/**
 * The next `limit` people to email for the board's `week`, after `digest_cursor`, each with
 * the ideas they follow that moved that week. Locks the board's row until the job's
 * transaction ends.
 */
export async function takeDigestBatch(
  tx: Tx,
  workspaceId: string,
  boardId: string,
  week: string,
  limit: number,
): Promise<DigestBatch> {
  const [row] = await tx
    .select({
      on: board.digestsOn,
      enabled: board.enabled,
      week: board.digestWeek,
      cursor: board.digestCursor,
      stoppedAt: board.digestStoppedAt,
      projectId: board.projectId,
      projectName: project.name,
      projectSlug: project.slug,
    })
    .from(board)
    .innerJoin(
      project,
      and(eq(project.workspaceId, board.workspaceId), eq(project.id, board.projectId)),
    )
    .where(and(eq(board.workspaceId, workspaceId), eq(board.id, boardId)))
    .for("update", { of: board });
  if (!row?.on || !row.enabled || row.week !== week || row.stoppedAt) return { state: "gone" };

  const { from, to } = digestWindow(week);
  const posts = await tx
    .select({ title: changelogPost.title, slug: changelogPost.slug })
    .from(changelogPost)
    .where(
      and(
        eq(changelogPost.workspaceId, workspaceId),
        eq(changelogPost.boardId, boardId),
        eq(changelogPost.status, "published"),
        gte(changelogPost.publishedAt, from),
        lt(changelogPost.publishedAt, to),
      ),
    )
    .orderBy(desc(changelogPost.publishedAt));
  const moved = await tx
    .select({ id: idea.id, title: idea.title, status: idea.status })
    .from(idea)
    .where(
      and(
        eq(idea.workspaceId, workspaceId),
        eq(idea.boardId, boardId),
        inArray(idea.status, [...DIGEST_STATUSES]),
        gte(idea.statusChangedAt, from),
        lt(idea.statusChangedAt, to),
      ),
    )
    .orderBy(asc(idea.title));
  if (posts.length === 0 && moved.length === 0) return { state: "empty" };

  const movedIds = moved.map((i) => i.id);
  const people = await tx
    .select({ voterId: voter.id, email: voter.emailNormalised })
    .from(voter)
    .where(
      and(
        reachable(workspaceId, row.projectId),
        row.cursor ? gt(voter.id, row.cursor) : undefined,
        // With a new post everyone following the board hears; else only those whose ideas moved.
        posts.length > 0 ? follows(workspaceId, boardId) : follows(workspaceId, boardId, movedIds),
      ),
    )
    .orderBy(asc(voter.id))
    .limit(limit);

  const theirs = new Map<string, Set<string>>(people.map((p) => [p.voterId, new Set()]));
  if (people.length > 0 && movedIds.length > 0) {
    const ids = people.map((p) => p.voterId);
    const pairs = await tx
      .select({ voterId: voter.id, ideaId: idea.id })
      .from(voter)
      .innerJoin(
        idea,
        and(
          eq(idea.workspaceId, workspaceId),
          inArray(idea.id, movedIds),
          followsIdea(workspaceId, idea.id, idea.authorVoterId),
        ),
      )
      .where(and(eq(voter.workspaceId, workspaceId), inArray(voter.id, ids)));
    for (const p of pairs) theirs.get(p.voterId)?.add(p.ideaId);
  }
  return {
    state: "send",
    projectName: row.projectName,
    projectSlug: row.projectSlug,
    posts,
    recipients: people.map((p) => {
      const followed = theirs.get(p.voterId) ?? new Set<string>();
      const ideas = moved
        .filter((i) => followed.has(i.id))
        .map((i) => ({ id: i.id, title: i.title, status: i.status as DigestStatus }));
      return { ...p, ideas };
    }),
  };
}

/** These people were emailed: the next batch starts after `lastVoterId`. */
export async function advanceDigest(
  tx: Tx,
  workspaceId: string,
  boardId: string,
  lastVoterId: string,
  sent: number,
): Promise<void> {
  await tx
    .update(board)
    .set({ digestCursor: lastVoterId, digestSent: sql`${board.digestSent} + ${sent}` })
    .where(and(eq(board.workspaceId, workspaceId), eq(board.id, boardId)));
}

/** The month's emails ran out: the week stops here, and the owner sees it. */
export async function stopDigest(tx: Tx, workspaceId: string, boardId: string): Promise<void> {
  await tx
    .update(board)
    .set({ digestStoppedAt: sql`now()` })
    .where(and(eq(board.workspaceId, workspaceId), eq(board.id, boardId)));
}
