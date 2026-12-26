import { BOARD_IDEA_STATUSES, type BoardIdeaStatus } from "@papertwig/core/feedback";
import type { IdeaFilters } from "@papertwig/core/idea-board";
import { and, count, desc, eq, ilike, inArray, isNotNull, or, type SQL, sql } from "drizzle-orm";
import { confirmedVotes, type OwnerIdea, selectOwnerIdeas } from "./feedback.ts";
import { likePattern } from "./like.ts";
import type { Db } from "./outbox.ts";
import { board, idea } from "./schema/feedback.ts";
import type { WorkspaceId } from "./tenant.ts";

// Tenant repository for the dashboard's Ideas and Waiting tabs (Phase 10): the board's four
// columns, and the lists of waiting and declined ideas, with a search and a tag. Like
// feedback.ts, every statement is scoped by the workspace and the project's board.

/** The most ideas one column lists; its count covers the rest. */
export const COLUMN_LIMIT = 200;
/** Waiting or declined ideas on one page. */
export const IDEAS_PAGE = 25;

type Match = Pick<IdeaFilters, "q" | "tag">;

function matches({ q, tag }: Match): SQL | undefined {
  const pattern = likePattern(q);
  return and(
    q ? or(ilike(idea.title, pattern), ilike(idea.details, pattern)) : undefined,
    tag ? eq(idea.categoryId, tag) : undefined,
  );
}

/** How many ideas match in each status asked for. */
async function countByStatus(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  where: SQL | undefined,
) {
  const rows = await db
    .select({ status: idea.status, n: count() })
    .from(idea)
    .innerJoin(board, and(eq(board.workspaceId, workspaceId), eq(board.id, idea.boardId)))
    .where(and(eq(idea.workspaceId, workspaceId), eq(board.projectId, projectId), where))
    .groupBy(idea.status);
  return new Map(rows.map((r) => [r.status, r.n]));
}

/** The columns: the most voted ideas of each, but the latest shipped, and the full counts. */
export async function listIdeaColumns(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  match: Match,
): Promise<{ ideas: OwnerIdea[]; totals: Record<BoardIdeaStatus, number> }> {
  const where = matches(match);
  const n = await countByStatus(
    workspaceId,
    db,
    projectId,
    and(inArray(idea.status, [...BOARD_IDEA_STATUSES]), where),
  );
  const moved = sql`coalesce(${idea.statusChangedAt}, ${idea.createdAt})`;
  const ideas: OwnerIdea[] = [];
  for (const status of BOARD_IDEA_STATUSES) {
    if (!n.has(status)) continue;
    const by =
      status === "shipped" ? [desc(moved)] : [desc(confirmedVotes(workspaceId)), desc(moved)];
    ideas.push(
      ...(await selectOwnerIdeas(workspaceId, db, projectId, and(eq(idea.status, status), where))
        .orderBy(...by, desc(idea.id))
        .limit(COLUMN_LIMIT)),
    );
  }
  return {
    ideas,
    totals: {
      open: n.get("open") ?? 0,
      planned: n.get("planned") ?? 0,
      in_progress: n.get("in_progress") ?? 0,
      shipped: n.get("shipped") ?? 0,
    },
  };
}

/** A page of the waiting or the declined ideas, newest first. */
export async function listIdeaPage(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  status: "pending" | "declined",
  { page: asked = 1, ...match }: Match & { page?: number | undefined },
): Promise<{
  ideas: OwnerIdea[];
  matched: number;
  /** The last page when the one asked for is past it. */
  page: number;
}> {
  const where = and(eq(idea.status, status), matches(match));
  const matched = (await countByStatus(workspaceId, db, projectId, where)).get(status) ?? 0;
  const page = Math.min(asked, Math.max(1, Math.ceil(matched / IDEAS_PAGE)));
  const ideas = await selectOwnerIdeas(workspaceId, db, projectId, where)
    .orderBy(desc(idea.createdAt), desc(idea.id))
    .limit(IDEAS_PAGE)
    .offset((page - 1) * IDEAS_PAGE);
  return { ideas, matched, page };
}

/** How many ideas have each of the project's tags, wherever they stand; a tag with none is not listed. */
export async function countTagIdeas(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
): Promise<Record<string, number>> {
  const rows = await db
    .select({ tag: idea.categoryId, n: count() })
    .from(idea)
    .innerJoin(board, and(eq(board.workspaceId, workspaceId), eq(board.id, idea.boardId)))
    .where(
      and(
        eq(idea.workspaceId, workspaceId),
        eq(board.projectId, projectId),
        isNotNull(idea.categoryId),
      ),
    )
    .groupBy(idea.categoryId);
  return Object.fromEntries(rows.flatMap((r) => (r.tag ? [[r.tag, r.n]] : [])));
}
