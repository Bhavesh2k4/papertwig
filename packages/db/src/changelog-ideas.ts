import { PUBLIC_IDEA_STATUSES } from "@papertwig/core/feedback";
import { type PagesSite, pagesHost } from "@papertwig/core/pages-url";
import { and, asc, eq, inArray, notInArray, sql } from "drizzle-orm";
import { waitingVoters } from "./changelog-notice.ts";
import { queueFeedbackWebhooks, statusChange } from "./feedback-webhook.ts";
import { type Db, insertOutbox, type Tx } from "./outbox.ts";
import {
  board,
  changelogNotice,
  changelogPost,
  changelogPostIdea,
  idea,
} from "./schema/feedback.ts";
import { project } from "./schema/project.ts";
import type { WorkspaceId } from "./tenant.ts";

// Tenant repository for what a changelog post shipped (Phase 7 slice 7; DECISIONS
// 2026-12-22): the ideas it links, marking them shipped when it is published, and queueing
// the emails to their voters (`changelog.notify`, db changelog-notice.ts). Every statement
// is scoped by the workspace; a post's links are only ideas public on its own board.

export type NoticeStatus = {
  /** Voters emailed about this post so far. */
  sent: number;
  /** Confirmed, subscribed voters of its ideas not emailed yet. */
  waiting: number;
  /** No one is emailed before this; null before the first publish. */
  notifyAfter: Date | null;
  /** The month's emails ran out while sending. */
  stoppedAt: Date | null;
};

/** The post's links become `ideaIds`, keeping only ideas public on its board. */
export async function setPostIdeas(
  workspaceId: WorkspaceId,
  tx: Tx,
  post: { id: string; boardId: string },
  ideaIds: readonly string[],
): Promise<void> {
  await tx
    .delete(changelogPostIdea)
    .where(
      and(
        eq(changelogPostIdea.workspaceId, workspaceId),
        eq(changelogPostIdea.postId, post.id),
        ideaIds.length > 0 ? notInArray(changelogPostIdea.ideaId, [...ideaIds]) : undefined,
      ),
    );
  if (ideaIds.length === 0) return;
  await tx
    .insert(changelogPostIdea)
    .select(
      tx
        .select({
          workspaceId: idea.workspaceId,
          postId: sql<string>`${post.id}::uuid`.as("post_id"),
          ideaId: idea.id,
          createdAt: sql<Date>`now()`.as("created_at"),
        })
        .from(idea)
        .where(
          and(
            eq(idea.workspaceId, workspaceId),
            eq(idea.boardId, post.boardId),
            inArray(idea.id, [...ideaIds]),
            inArray(idea.status, [...PUBLIC_IDEA_STATUSES]),
          ),
        ),
    )
    .onConflictDoNothing();
}

/** The ids of the ideas a post links, oldest link first. */
export async function postIdeaIds(
  workspaceId: WorkspaceId,
  db: Db | Tx,
  postId: string,
): Promise<string[]> {
  const rows = await db
    .select({ id: changelogPostIdea.ideaId })
    .from(changelogPostIdea)
    .where(
      and(eq(changelogPostIdea.workspaceId, workspaceId), eq(changelogPostIdea.postId, postId)),
    )
    .orderBy(asc(changelogPostIdea.createdAt), asc(changelogPostIdea.ideaId));
  return rows.map((r) => r.id);
}

/**
 * For a published post: marks its linked ideas shipped (those still open, planned or in
 * progress) and, when `notify` is given (a paid plan), queues the emails to their voters.
 * The job waits for `notify_after`, sends only to voters not emailed about this post, and
 * finds nothing to do when nobody is linked. Each idea shipped is a status change for
 * webhooks (slice 10). Returns the outbox ids to enqueue.
 */
export async function shipPostIdeas(
  workspaceId: WorkspaceId,
  tx: Tx,
  key: CryptoKey,
  postId: string,
  notify: { pages: PagesSite } | null,
): Promise<string[]> {
  const linked = await postIdeaIds(workspaceId, tx, postId);
  if (linked.length === 0) return [];
  const shipping = await tx
    .select({ id: idea.id, status: idea.status })
    .from(idea)
    .where(
      and(
        eq(idea.workspaceId, workspaceId),
        inArray(idea.id, linked),
        inArray(idea.status, ["open", "planned", "in_progress"]),
      ),
    )
    .orderBy(asc(idea.id))
    .for("update");
  const shipped =
    shipping.length === 0
      ? []
      : await tx
          .update(idea)
          .set({ status: "shipped", statusChangedAt: sql`now()` })
          .where(
            and(
              eq(idea.workspaceId, workspaceId),
              inArray(
                idea.id,
                shipping.map((i) => i.id),
              ),
            ),
          )
          .returning({ id: idea.id, at: idea.statusChangedAt });
  const webhooks = await queueFeedbackWebhooks(
    tx,
    workspaceId,
    key,
    shipped.flatMap((i) => {
      const from = shipping.find((s) => s.id === i.id)?.status;
      return from && i.at ? [statusChange(i.id, i.at, from, "shipped")] : [];
    }),
  );
  if (!notify) return webhooks;
  // The links go to the post's own project, read here rather than taken from the request.
  const [owner] = await tx
    .select({ slug: project.slug })
    .from(changelogPost)
    .innerJoin(board, eq(board.id, changelogPost.boardId))
    .innerJoin(project, eq(project.id, board.projectId))
    .where(and(eq(changelogPost.workspaceId, workspaceId), eq(changelogPost.id, postId)));
  if (!owner) return webhooks;
  const site = `${notify.pages.protocol}//${pagesHost(notify.pages, owner.slug)}`;
  const job = await insertOutbox(workspaceId, tx, key, "changelog.notify", { postId, site });
  return [...webhooks, job.id];
}

/** What the dashboard shows about a post's emails. */
export async function noticeStatus(
  workspaceId: WorkspaceId,
  db: Db,
  postId: string,
): Promise<NoticeStatus> {
  const [post] = await db
    .select({
      notifyAfter: changelogPost.notifyAfter,
      stoppedAt: changelogPost.noticeStoppedAt,
      sent: sql<number>`(select count(*)::int from ${changelogNotice} n where n.workspace_id = ${workspaceId} and n.post_id = ${postId})`,
      waiting: sql<number>`(${waitingVoters(workspaceId, postId)})`,
    })
    .from(changelogPost)
    .where(and(eq(changelogPost.workspaceId, workspaceId), eq(changelogPost.id, postId)));
  return post ?? { sent: 0, waiting: 0, notifyAfter: null, stoppedAt: null };
}
