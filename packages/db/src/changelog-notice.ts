import { PUBLIC_IDEA_STATUSES } from "@papertwig/core/feedback";
import { and, asc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import type { Db, Tx } from "./outbox.ts";
import {
  board,
  changelogNotice,
  changelogPost,
  changelogPostIdea,
  idea,
  vote,
  voter,
} from "./schema/feedback.ts";
import { project } from "./schema/project.ts";

// The emails a published changelog post sends to the voters of the ideas it shipped (Phase 7
// slice 7; ARCHITECTURE.md, Feedback board), for the jobs Worker's `changelog.notify`. Not
// a tenant repository: the workspace comes from the outbox row. A voter is emailed once per
// post (a `changelog_notice` row), only while confirmed and subscribed, about the ideas of
// the post they voted for (a confirmed vote) or wrote. The post's row is locked for the job,
// so two jobs for one post never pick the same voters.

const PUBLIC = sql.raw(PUBLIC_IDEA_STATUSES.map((s) => `'${s}'`).join(", "));

/** `voter` (the outer query's) voted for or wrote one of the post's ideas on the board. */
function linkedBy(workspaceId: string, postId: string) {
  return sql`select 1 from ${changelogPostIdea} l join ${idea} i
      on i.workspace_id = l.workspace_id and i.id = l.idea_id
    where l.workspace_id = ${workspaceId} and l.post_id = ${postId} and i.status in (${PUBLIC})
      and (i.author_voter_id = ${voter.id} or exists (select 1 from ${vote} x
        where x.workspace_id = ${workspaceId} and x.idea_id = i.id and x.voter_id = ${voter.id}
          and x.confirmed_at is not null))`;
}

/** Who the post still emails: confirmed, subscribed, linked and not emailed about it. */
function waiting(workspaceId: string, postId: string) {
  return and(
    eq(voter.workspaceId, workspaceId),
    isNotNull(voter.confirmedAt),
    isNull(voter.unsubscribedAt),
    sql`exists (${linkedBy(workspaceId, postId)})`,
    sql`not exists (select 1 from ${changelogNotice} n where n.workspace_id = ${workspaceId}
      and n.post_id = ${postId} and n.voter_id = ${voter.id})`,
  );
}

/** A subquery counting the voters the post would still email (the dashboard's count). */
export function waitingVoters(workspaceId: string, postId: string) {
  return sql`select count(*)::int from ${voter} where ${waiting(workspaceId, postId)}`;
}

export type NoticeRecipient = { voterId: string; email: string; ideas: string[] };

export type NoticeBatch =
  | { state: "gone" }
  | { state: "wait"; seconds: number }
  | {
      state: "send";
      projectName: string;
      post: { title: string; slug: string };
      recipients: NoticeRecipient[];
    };

/**
 * The next `limit` voters to email about the post, lowest id first, with the titles of its
 * ideas each voted for or wrote. Locks the post's row until the job's transaction ends.
 * "gone": deleted or a draft again (unpublished in the wait: nothing is sent). "wait": not
 * yet `notify_after`.
 */
export async function takeNoticeBatch(
  tx: Tx,
  workspaceId: string,
  postId: string,
  limit: number,
): Promise<NoticeBatch> {
  const [post] = await tx
    .select({
      status: changelogPost.status,
      title: changelogPost.title,
      slug: changelogPost.slug,
      projectName: project.name,
      wait: sql<number>`ceil(extract(epoch from coalesce(${changelogPost.notifyAfter}, now()) - now()))::int`,
    })
    .from(changelogPost)
    .innerJoin(
      board,
      and(eq(board.workspaceId, changelogPost.workspaceId), eq(board.id, changelogPost.boardId)),
    )
    .innerJoin(
      project,
      and(eq(project.workspaceId, board.workspaceId), eq(project.id, board.projectId)),
    )
    .where(and(eq(changelogPost.workspaceId, workspaceId), eq(changelogPost.id, postId)))
    .for("update", { of: changelogPost });
  if (post?.status !== "published") return { state: "gone" };
  if (post.wait > 0) return { state: "wait", seconds: post.wait };

  const voters = await tx
    .select({ voterId: voter.id, email: voter.emailNormalised })
    .from(voter)
    .where(waiting(workspaceId, postId))
    .orderBy(asc(voter.id))
    .limit(limit);
  const ids = voters.map((v) => v.voterId);
  const titles = new Map<string, Set<string>>(ids.map((id) => [id, new Set()]));
  if (ids.length > 0) {
    const linked = and(
      eq(changelogPostIdea.workspaceId, workspaceId),
      eq(changelogPostIdea.postId, postId),
      inArray(idea.status, [...PUBLIC_IDEA_STATUSES]),
    );
    const onIdea = and(
      eq(idea.workspaceId, changelogPostIdea.workspaceId),
      eq(idea.id, changelogPostIdea.ideaId),
    );
    const voted = await tx
      .select({ voterId: vote.voterId, title: idea.title })
      .from(changelogPostIdea)
      .innerJoin(idea, onIdea)
      .innerJoin(
        vote,
        and(
          eq(vote.workspaceId, idea.workspaceId),
          eq(vote.ideaId, idea.id),
          isNotNull(vote.confirmedAt),
        ),
      )
      .where(and(linked, inArray(vote.voterId, ids)));
    const wrote = await tx
      .select({ voterId: idea.authorVoterId, title: idea.title })
      .from(changelogPostIdea)
      .innerJoin(idea, onIdea)
      .where(and(linked, inArray(idea.authorVoterId, ids)));
    for (const row of [...voted, ...wrote]) {
      if (row.voterId) titles.get(row.voterId)?.add(row.title);
    }
  }
  return {
    state: "send",
    projectName: post.projectName,
    post: { title: post.title, slug: post.slug },
    recipients: voters.map((v) => ({ ...v, ideas: [...(titles.get(v.voterId) ?? [])].sort() })),
  };
}

/** These voters were emailed about the post; the stop note goes, as emails went out. */
export async function recordNotices(
  tx: Tx,
  workspaceId: string,
  postId: string,
  voterIds: readonly string[],
): Promise<void> {
  if (voterIds.length === 0) return;
  await tx
    .insert(changelogNotice)
    .values(voterIds.map((voterId) => ({ workspaceId, postId, voterId })))
    .onConflictDoNothing();
  await tx
    .update(changelogPost)
    .set({ noticeStoppedAt: null })
    .where(and(eq(changelogPost.workspaceId, workspaceId), eq(changelogPost.id, postId)));
}

/** The month's emails ran out: the owner sees it on the post. */
export async function stopNotices(tx: Tx, workspaceId: string, postId: string): Promise<void> {
  await tx
    .update(changelogPost)
    .set({ noticeStoppedAt: sql`now()` })
    .where(and(eq(changelogPost.workspaceId, workspaceId), eq(changelogPost.id, postId)));
}

/**
 * The unsubscribe link: the voter, of the project at `projectSlug`, gets no more of its
 * updates. True when that voter is there (already unsubscribed counts).
 */
export async function unsubscribeVoter(
  db: Db,
  projectSlug: string,
  voterId: string,
): Promise<boolean> {
  const rows = await db
    .update(voter)
    .set({ unsubscribedAt: sql`coalesce(${voter.unsubscribedAt}, now())` })
    .where(
      and(
        eq(voter.id, voterId),
        sql`${voter.projectId} = (select id from ${project} where slug = ${projectSlug})`,
        sql`${voter.workspaceId} = (select workspace_id from ${project} where slug = ${projectSlug})`,
      ),
    )
    .returning({ id: voter.id });
  return rows.length > 0;
}
