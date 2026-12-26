import { isLocked } from "@papertwig/core";
import { shownBoardPage } from "@papertwig/core/board-page";
import type { ChangelogSnapshot } from "@papertwig/core/changelog";
import {
  BOARD_SNAPSHOT_IDEAS,
  type BoardSnapshot,
  boardState,
  PUBLIC_IDEA_STATUSES,
  RECENT_DAYS,
} from "@papertwig/core/feedback";
import { PLANS } from "@papertwig/core/plans";
import { and, asc, count, desc, eq, gte, inArray, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { shippedInPosts, takeDueChangelog } from "./changelog-copy.ts";
import { type DueComments, shownCommentCount, takeDueComments } from "./comment-copy.ts";
import type { Db, Tx } from "./outbox.ts";
import { olderProjects } from "./project-order.ts";
import { board, idea, ideaCategory, vote, voter } from "./schema/feedback.ts";
import { project } from "./schema/project.ts";
import { workspacePlan } from "./workspace.ts";

// The board snapshot (Phase 7; ARCHITECTURE.md, Feedback board), built from the database:
// the jobs Worker's board.snapshot job writes it to KV, and the pages Worker reads it here
// when that copy is missing. Not a tenant repository: the board comes from the outbox row
// or the host's project (its globally unique slug), never from request input (AGENTS.md).

export type BuiltBoard = { projectSlug: string; snapshot: BoardSnapshot };

/**
 * For the board.snapshot job: clears the board's waiting mark first, so a change that
 * commits while the copy is built queues another job, then reads the board, and the
 * comments of its ideas marked due (slice 4) to write or delete. The board row stays locked
 * until the job's transaction commits, after the KV writes, so a project delete (whose
 * board.delete job follows) waits for it. Null when the board is gone.
 */
export async function takeBoardForSnapshot(
  tx: Tx,
  boardId: string,
): Promise<
  (BuiltBoard & { comments: DueComments[]; changelog: ChangelogSnapshot | undefined }) | null
> {
  const [taken] = await tx
    .update(board)
    .set({ snapshotQueuedAt: null })
    .where(eq(board.id, boardId))
    .returning({ id: board.id, workspaceId: board.workspaceId });
  if (!taken) return null;
  const comments = await takeDueComments(tx, taken.workspaceId, boardId);
  const changelog = await takeDueChangelog(tx, taken.workspaceId, boardId);
  const built = await buildBoard(tx, eq(board.id, boardId));
  return built && { ...built, comments, changelog };
}

/**
 * The board of the project at `projectSlug`, read from the database: the pages Worker's
 * fallback when the KV copy is missing. Null when the project has no board.
 */
export async function readBoardOfSlug(
  db: Db,
  projectSlug: string,
): Promise<(BuiltBoard & { boardId: string; workspaceId: string }) | null> {
  return buildBoard(db, eq(project.slug, projectSlug));
}

async function buildBoard(
  db: Db | Tx,
  where: SQL,
): Promise<(BuiltBoard & { boardId: string; workspaceId: string }) | null> {
  const [row] = await db
    .select({
      boardId: board.id,
      workspaceId: board.workspaceId,
      enabled: board.enabled,
      allowNewIdeas: board.allowNewIdeas,
      page: board.page,
      projectName: project.name,
      projectSlug: project.slug,
      olderProjects,
    })
    .from(board)
    .innerJoin(
      project,
      and(eq(project.workspaceId, board.workspaceId), eq(project.id, board.projectId)),
    )
    .where(where);
  if (!row) return null;
  const ws = row.workspaceId;
  const planKey = await workspacePlan(db, ws);
  const plan = PLANS[planKey];
  const page = shownBoardPage(row.page, planKey);
  const state = boardState({
    enabled: row.enabled,
    locked: isLocked(row.olderProjects, plan.limits.projects),
  });
  const open = state === "open";
  const categories = open
    ? await db
        .select({ id: ideaCategory.id, name: ideaCategory.name })
        .from(ideaCategory)
        .where(and(eq(ideaCategory.workspaceId, ws), eq(ideaCategory.boardId, row.boardId)))
        .orderBy(asc(ideaCategory.position), asc(ideaCategory.name))
    : [];
  const ideas = open
    ? await db
        .select({
          id: idea.id,
          title: idea.title,
          details: idea.details,
          categoryId: idea.categoryId,
          authorId: idea.authorVoterId,
          author: voter.name,
          status: idea.status,
          createdAt: idea.createdAt,
          statusAt: idea.statusChangedAt,
          votes: confirmedVotes(ws),
          replyText: idea.officialReply,
          repliedAt: idea.repliedAt,
          commentCount: shownCommentCount(ws),
        })
        .from(idea)
        .leftJoin(voter, and(eq(voter.workspaceId, ws), eq(voter.id, idea.authorVoterId)))
        .where(
          and(
            eq(idea.workspaceId, ws),
            eq(idea.boardId, row.boardId),
            inArray(idea.status, [...PUBLIC_IDEA_STATUSES]),
          ),
        )
        .orderBy(desc(idea.createdAt), desc(idea.id))
        .limit(BOARD_SNAPSHOT_IDEAS)
    : [];
  const builtAt = new Date();
  const recent = open ? await recentVoteDays(db, ws, row.boardId, builtAt) : new Map();
  const merged = open ? await mergedIdeas(db, ws, row.boardId) : {};
  const shippedIn = open ? await shippedInPosts(db, ws, row.boardId) : new Map();
  return {
    boardId: row.boardId,
    workspaceId: ws,
    projectSlug: row.projectSlug,
    snapshot: {
      v: 3,
      state,
      projectName: row.projectName,
      allowNewIdeas: row.allowNewIdeas,
      badge: !plan.badgeRemovable,
      ...(page ? { page } : {}),
      categories,
      ideas: ideas.map(({ replyText, repliedAt, commentCount, statusAt, authorId, ...i }) => {
        const days = recent.get(i.id);
        return {
          ...i,
          // Without one, the owner added it (idea-owner.ts addIdea).
          author: authorId ? i.author : row.projectName,
          createdAt: i.createdAt.toISOString(),
          ...(days ? { recent: days } : {}),
          ...(replyText && repliedAt
            ? { reply: { text: replyText, at: repliedAt.toISOString() } }
            : {}),
          ...(commentCount > 0 ? { comments: commentCount } : {}),
          ...(i.status === "shipped" ? { shippedAt: (statusAt ?? i.createdAt).toISOString() } : {}),
          ...(shippedIn.has(i.id) ? { shippedIn: shippedIn.get(i.id) } : {}),
        };
      }),
      ...(Object.keys(merged).length > 0 ? { merged } : {}),
      builtAt: builtAt.toISOString(),
    },
  };
}

/**
 * Votes confirmed on each of the last RECENT_DAYS days (UTC) per idea of the board, the
 * build's day first, for Trending (core recentVotes). Ideas with none are left out.
 */
async function recentVoteDays(
  db: Db | Tx,
  ws: string,
  boardId: string,
  builtAt: Date,
): Promise<Map<string, number[]>> {
  const today = Math.floor(builtAt.getTime() / DAY_MS);
  const since = new Date((today - (RECENT_DAYS - 1)) * DAY_MS);
  const rows = await db
    .select({
      ideaId: vote.ideaId,
      day: sql<number>`floor(extract(epoch from ${vote.confirmedAt}) / 86400)`.mapWith(Number),
      n: count(),
    })
    .from(vote)
    .innerJoin(
      idea,
      and(eq(idea.workspaceId, ws), eq(idea.id, vote.ideaId), eq(idea.boardId, boardId)),
    )
    .where(and(eq(vote.workspaceId, ws), gte(vote.confirmedAt, since)))
    .groupBy(vote.ideaId, sql`2`);
  const days = new Map<string, number[]>();
  for (const r of rows) {
    const age = today - r.day;
    if (age < 0 || age >= RECENT_DAYS) continue;
    const counts = days.get(r.ideaId) ?? Array<number>(RECENT_DAYS).fill(0);
    counts[age] = (counts[age] ?? 0) + r.n;
    days.set(r.ideaId, counts);
  }
  return days;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The board's merged ideas whose idea is on the board (slice 4): merged id to that idea's,
 * so an old link goes on. Merges never chain (db idea-owner.ts). At most as many as ideas.
 */
async function mergedIdeas(
  db: Db | Tx,
  ws: string,
  boardId: string,
): Promise<Record<string, string>> {
  const into = alias(idea, "into");
  const rows = await db
    .select({ id: idea.id, into: into.id })
    .from(idea)
    .innerJoin(into, and(eq(into.workspaceId, ws), eq(into.id, idea.mergedIntoId)))
    .where(
      and(
        eq(idea.workspaceId, ws),
        eq(idea.boardId, boardId),
        inArray(into.status, [...PUBLIC_IDEA_STATUSES]),
      ),
    )
    .orderBy(desc(idea.createdAt))
    .limit(BOARD_SNAPSHOT_IDEAS);
  return Object.fromEntries(rows.map((r) => [r.id, r.into]));
}

/** A confirmed vote count per idea, for a select on `idea`. */
function confirmedVotes(ws: string) {
  return sql<number>`(select count(*) from ${vote} where ${vote.workspaceId} = ${ws} and ${vote.ideaId} = ${idea.id} and ${vote.confirmedAt} is not null)`.mapWith(
    Number,
  );
}
