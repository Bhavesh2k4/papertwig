import { isLocked } from "@papertwig/core";
import {
  BOARD_SNAPSHOT_IDEAS,
  type BoardSnapshot,
  boardState,
  PUBLIC_IDEA_STATUSES,
  RECENT_DAYS,
  type SubmitIdeaBody,
} from "@papertwig/core/feedback";
import { PLANS } from "@papertwig/core/plans";
import { normaliseEmail } from "@papertwig/core/waitlist";
import { canonicalEmail } from "@papertwig/core/waitlist-referral";
import { and, asc, count, desc, eq, gte, inArray, type SQL, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { inAccountOf } from "./account.ts";
import { type Db, insertResolvedOutbox, type Tx } from "./outbox.ts";
import { olderProjects } from "./project-order.ts";
import { member } from "./schema/auth.ts";
import { board, idea, ideaCategory, vote, voter } from "./schema/feedback.ts";
import { project } from "./schema/project.ts";
import { workspacePlan } from "./workspace.ts";

// The feedback board seen from outside a signed-in workspace (Phase 7; ARCHITECTURE.md,
// Feedback board): the pages Worker (a visitor's idea, the board when its KV copy is
// missing), the jobs Worker (building that copy) and billing (a plan change). Not a tenant
// repository: the workspace comes from the host's project (its globally unique slug), the
// outbox row's board, or the paying account; never from request input (AGENTS.md).

/** A waiting `board.snapshot` job older than this is taken as lost, and another is added. */
const QUEUED_FOR = "10 minutes";

/**
 * Adds a `board.snapshot` job for each board `where` picks that has none waiting, and marks
 * it as waiting, in one statement per call; the job ids to enqueue. A board whose job is
 * waiting gets none: that job reads the board when it runs, so it sees this change too.
 * `force` adds one even then: an owner's change shows at once, not after a vote's delayed
 * job (pages VOTE_REBUILD_SECONDS).
 */
export async function queueBoardSnapshots(
  tx: Tx,
  key: CryptoKey,
  where: SQL,
  options: { force?: boolean } = {},
): Promise<string[]> {
  const rows = await tx
    .update(board)
    .set({ snapshotQueuedAt: sql`now()` })
    .where(
      options.force
        ? where
        : and(
            where,
            sql`(${board.snapshotQueuedAt} is null or ${board.snapshotQueuedAt} < now() - interval '${sql.raw(QUEUED_FOR)}')`,
          ),
    )
    .returning({ id: board.id, workspaceId: board.workspaceId });
  const ids: string[] = [];
  for (const row of rows) {
    const job = await insertResolvedOutbox(row.workspaceId, tx, key, "board.snapshot", {
      boardId: row.id,
    });
    ids.push(job.id);
  }
  return ids;
}

/** The pages Worker found no KV copy: a rebuild, unless one is waiting already. */
export async function queueBoardRebuild(
  db: Db,
  key: CryptoKey,
  boardId: string,
): Promise<string[]> {
  return db.transaction((tx) => queueBoardSnapshots(tx, key, eq(board.id, boardId)));
}

/**
 * After a change that can lock or unlock projects or change the badge (a plan saved, a
 * project or workspace deleted): rebuilds every board of the account (core isLocked counts
 * the projects of all the owner's workspaces). `account` is the owner's user id, or one of
 * the account's workspaces.
 */
export async function queueAccountBoards(
  tx: Tx,
  key: CryptoKey,
  account: { userId: string } | { workspaceId: string },
): Promise<string[]> {
  const where =
    "userId" in account
      ? inArray(
          board.workspaceId,
          tx
            .select({ id: member.organizationId })
            .from(member)
            .where(and(eq(member.userId, account.userId), eq(member.role, "owner"))),
        )
      : inAccountOf(board.workspaceId, account.workspaceId);
  return queueBoardSnapshots(tx, key, where);
}

/** The project slugs of the boards `where` picks, for their `board.delete` job. */
export async function boardSlugs(tx: Tx, where: SQL): Promise<string[]> {
  const rows = await tx
    .select({ slug: project.slug })
    .from(board)
    .innerJoin(
      project,
      and(eq(project.workspaceId, board.workspaceId), eq(project.id, board.projectId)),
    )
    .where(where);
  return rows.map((r) => r.slug);
}

/** A `board.delete` job for these projects' KV copies; null when there are none. */
export async function queueBoardDelete(
  tx: Tx,
  key: CryptoKey,
  workspaceId: string,
  projectSlugs: string[],
): Promise<string | null> {
  if (projectSlugs.length === 0) return null;
  return (await insertResolvedOutbox(workspaceId, tx, key, "board.delete", { projectSlugs })).id;
}

export type BuiltBoard = { projectSlug: string; snapshot: BoardSnapshot };

/**
 * For the board.snapshot job: clears the board's waiting mark first, so a change that
 * commits while the copy is built queues another job, then reads the board. The board row
 * stays locked until the job's transaction commits, after the KV write, so a project delete
 * (whose board.delete job follows) waits for it. Null when the board is gone.
 */
export async function takeBoardForSnapshot(tx: Tx, boardId: string): Promise<BuiltBoard | null> {
  const [taken] = await tx
    .update(board)
    .set({ snapshotQueuedAt: null })
    .where(eq(board.id, boardId))
    .returning({ id: board.id });
  if (!taken) return null;
  return buildBoard(tx, eq(board.id, boardId));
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
  const plan = PLANS[await workspacePlan(db, ws)];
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
          author: voter.name,
          status: idea.status,
          createdAt: idea.createdAt,
          votes: confirmedVotes(ws),
          replyText: idea.officialReply,
          repliedAt: idea.repliedAt,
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
      categories,
      ideas: ideas.map(({ replyText, repliedAt, ...i }) => {
        const days = recent.get(i.id);
        return {
          ...i,
          createdAt: i.createdAt.toISOString(),
          ...(days ? { recent: days } : {}),
          ...(replyText && repliedAt
            ? { reply: { text: replyText, at: repliedAt.toISOString() } }
            : {}),
        };
      }),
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

/** A confirmed vote count per idea, for a select on `idea`. */
function confirmedVotes(ws: string) {
  return sql<number>`(select count(*) from ${vote} where ${vote.workspaceId} = ${ws} and ${vote.ideaId} = ${idea.id} and ${vote.confirmedAt} is not null)`.mapWith(
    Number,
  );
}

export type SlugBoard = {
  boardId: string;
  workspaceId: string;
  projectId: string;
  projectName: string;
  allowNewIdeas: boolean;
  /** Enabled and its project not locked: it takes ideas (if allowed) and votes. */
  open: boolean;
};

/** The board of the project at `projectSlug` as it is now, for a visitor's idea or vote. */
export async function boardOfSlug(tx: Tx, projectSlug: string): Promise<SlugBoard | null> {
  const [row] = await tx
    .select({
      boardId: board.id,
      workspaceId: board.workspaceId,
      projectId: board.projectId,
      projectName: project.name,
      enabled: board.enabled,
      allowNewIdeas: board.allowNewIdeas,
      olderProjects,
    })
    .from(board)
    .innerJoin(
      project,
      and(eq(project.workspaceId, board.workspaceId), eq(project.id, board.projectId)),
    )
    .where(eq(project.slug, projectSlug));
  if (!row) return null;
  const plan = PLANS[await workspacePlan(tx, row.workspaceId)];
  const locked = isLocked(row.olderProjects, plan.limits.projects);
  const { enabled, olderProjects: _, ...rest } = row;
  return { ...rest, open: enabled && !locked };
}

export type SubmitIdeaResult =
  | { ok: true; ideaId: string }
  | { ok: false; error: "not_found" | "closed" };

/**
 * A visitor's idea for the board at `projectSlug`: checked against the board as it is now
 * (open, taking ideas, its project not locked), then stored as `pending`, for the approval
 * queue, with its author as the project's voter for that inbox (made if new; a name given
 * replaces the one kept). A category not of this board is dropped. Nothing public changes,
 * so no snapshot is queued.
 */
export async function submitIdea(
  db: Db,
  projectSlug: string,
  input: Pick<SubmitIdeaBody, "title" | "details" | "categoryId" | "name" | "email">,
): Promise<SubmitIdeaResult> {
  return db.transaction(async (tx): Promise<SubmitIdeaResult> => {
    const row = await boardOfSlug(tx, projectSlug);
    if (!row) return { ok: false, error: "not_found" };
    const ws = row.workspaceId;
    if (!row.open || !row.allowNewIdeas) return { ok: false, error: "closed" };

    const [category] = input.categoryId
      ? await tx
          .select({ id: ideaCategory.id })
          .from(ideaCategory)
          .where(
            and(
              eq(ideaCategory.workspaceId, ws),
              eq(ideaCategory.boardId, row.boardId),
              eq(ideaCategory.id, input.categoryId),
            ),
          )
      : [];

    const name = input.name === "" ? null : input.name;
    const email = normaliseEmail(input.email);
    const [author] = await tx
      .insert(voter)
      .values({
        id: uuidv7(),
        workspaceId: ws,
        projectId: row.projectId,
        emailNormalised: email,
        emailCanonical: canonicalEmail(email),
        name,
      })
      .onConflictDoUpdate({
        target: [voter.projectId, voter.emailCanonical],
        // Only a name given replaces the one kept; the address stays the first one typed.
        set: { name: sql`coalesce(excluded.name, ${voter.name})`, updatedAt: sql`now()` },
      })
      .returning({ id: voter.id });
    if (!author) throw new Error("voter upsert returned no row");

    const id = uuidv7();
    await tx.insert(idea).values({
      id,
      workspaceId: ws,
      boardId: row.boardId,
      categoryId: category?.id ?? null,
      authorVoterId: author.id,
      title: input.title,
      details: input.details,
    });
    return { ok: true, ideaId: id };
  });
}
