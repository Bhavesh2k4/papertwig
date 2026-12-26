import type { PostTag } from "@papertwig/core/changelog";
import { type IdeaStatus, PUBLIC_IDEA_STATUSES } from "@papertwig/core/feedback";
import { and, asc, count, desc, eq, ilike, inArray, sql } from "drizzle-orm";
import { onBoardOf } from "./changelog.ts";
import { confirmedVotes } from "./feedback.ts";
import { likePattern } from "./like.ts";
import type { Db } from "./outbox.ts";
import { board, changelogPost, changelogPostIdea, idea } from "./schema/feedback.ts";
import type { WorkspaceId } from "./tenant.ts";

// Tenant repository for what the dashboard's Changelog tab and writing page read (Phase 10):
// a page of posts, a post's ideas, and the search that finds ideas to add to it. Every
// statement is scoped by the workspace; the posts and the search also by the project's board.

/** Posts on one page. */
export const POSTS_PAGE = 25;
/** As much of a post as its row can use. */
const ROW_BODY = 400;
/** The most ideas a search shows; past that, more letters narrow it. */
export const SHIP_IDEAS_LIMIT = 20;

export type PostRow = {
  id: string;
  title: string;
  /** The start of its Markdown. */
  body: string;
  tags: PostTag[];
  status: "draft" | "published";
  publishedAt: Date | null;
  /** How many ideas it ships. */
  ideas: number;
};

export type ShipIdea = { id: string; title: string; status: IdeaStatus; votes: number };

/** A page of the project's posts: drafts first (last edited first), then by publish date. */
export async function listPostPage(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  asked = 1,
): Promise<{
  posts: PostRow[];
  matched: number;
  /** The last page when the one asked for is past it. */
  page: number;
}> {
  const where = onBoardOf(workspaceId, projectId);
  const [all] = await db.select({ n: count() }).from(changelogPost).where(where);
  const matched = all?.n ?? 0;
  const page = Math.min(asked, Math.max(1, Math.ceil(matched / POSTS_PAGE)));
  const posts = await db
    .select({
      id: changelogPost.id,
      title: changelogPost.title,
      body: sql<string>`left(${changelogPost.bodyMd}, ${ROW_BODY})`,
      tags: changelogPost.tags,
      status: changelogPost.status,
      publishedAt: changelogPost.publishedAt,
      ideas: sql<number>`(select count(*)::int from ${changelogPostIdea} where ${changelogPostIdea.workspaceId} = ${workspaceId} and ${changelogPostIdea.postId} = ${changelogPost.id})`,
    })
    .from(changelogPost)
    .where(where)
    .orderBy(
      sql`${changelogPost.status} = 'published'`,
      sql`case when ${changelogPost.status} = 'published' then ${changelogPost.publishedAt} end desc`,
      desc(changelogPost.updatedAt),
      asc(changelogPost.id),
    )
    .limit(POSTS_PAGE)
    .offset((page - 1) * POSTS_PAGE);
  return { posts, matched, page };
}

const shipColumns = (workspaceId: WorkspaceId) => ({
  id: idea.id,
  title: idea.title,
  status: idea.status,
  votes: confirmedVotes(workspaceId),
});

/** The ideas a post ships, in the order they were added. */
export async function postIdeas(
  workspaceId: WorkspaceId,
  db: Db,
  postId: string,
): Promise<ShipIdea[]> {
  return db
    .select(shipColumns(workspaceId))
    .from(changelogPostIdea)
    .innerJoin(idea, and(eq(idea.workspaceId, workspaceId), eq(idea.id, changelogPostIdea.ideaId)))
    .where(
      and(eq(changelogPostIdea.workspaceId, workspaceId), eq(changelogPostIdea.postId, postId)),
    )
    .orderBy(asc(changelogPostIdea.createdAt), asc(changelogPostIdea.ideaId));
}

/**
 * Ideas on the project's board to add to a post, by their title: what is in progress, then
 * planned, then the latest shipped, then the rest by votes. A board can hold thousands, so
 * only the first SHIP_IDEAS_LIMIT come back, and `more` says whether others matched.
 */
export async function findIdeasToShip(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  q: string,
): Promise<{ ideas: ShipIdea[]; more: boolean }> {
  const rows = await db
    .select(shipColumns(workspaceId))
    .from(idea)
    .innerJoin(board, and(eq(board.workspaceId, workspaceId), eq(board.id, idea.boardId)))
    .where(
      and(
        eq(idea.workspaceId, workspaceId),
        eq(board.projectId, projectId),
        inArray(idea.status, [...PUBLIC_IDEA_STATUSES]),
        q ? ilike(idea.title, likePattern(q)) : undefined,
      ),
    )
    .orderBy(
      sql`case ${idea.status} when 'in_progress' then 0 when 'planned' then 1 when 'shipped' then 2 else 3 end`,
      sql`case when ${idea.status} = 'shipped' then coalesce(${idea.statusChangedAt}, ${idea.createdAt}) end desc`,
      desc(confirmedVotes(workspaceId)),
      desc(idea.createdAt),
      desc(idea.id),
    )
    .limit(SHIP_IDEAS_LIMIT + 1);
  return { ideas: rows.slice(0, SHIP_IDEAS_LIMIT), more: rows.length > SHIP_IDEAS_LIMIT };
}
