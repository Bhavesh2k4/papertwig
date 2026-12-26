import {
  type BoardIdeaStatus,
  type IdeaStatus,
  MAX_CATEGORIES,
  PUBLIC_IDEA_STATUSES,
} from "@papertwig/core/feedback";
import { and, asc, count, desc, eq, inArray, isNull, type SQL, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { uuidv7 } from "uuidv7";
import { digestFollowers } from "./feedback-digest.ts";
import { queueFeedbackWebhooks, statusChange } from "./feedback-webhook.ts";
import type { Db, Tx } from "./outbox.ts";
import { queueBoardSnapshots } from "./public-board.ts";
import { board, comment, idea, ideaCategory, vote, voter } from "./schema/feedback.ts";
import { project } from "./schema/project.ts";
import type { WorkspaceId } from "./tenant.ts";

// Tenant repository for the feedback board (Phase 7 slice 1a): the dashboard's Project ›
// Feedback. Every function takes the workspace id first and scopes every statement by it,
// so another workspace's project, idea or category reads as not found and changes nothing.
// Each change that shows on the public board queues a rebuild of its KV copy (`jobIds`, to
// enqueue at once: owner changes show without waiting, even while a vote's waits).

export type BoardSettings = {
  id: string;
  enabled: boolean;
  allowNewIdeas: boolean;
  categories: { id: string; name: string }[];
  /** The weekly email (slice 8): its switch and how the last week went. */
  digest: {
    on: boolean;
    /** The Monday of the last week queued; null before the first. */
    week: string | null;
    sent: number;
    /** Who follows the board's ideas and can be emailed now. */
    followers: number;
  };
};

export type OwnerIdea = {
  id: string;
  title: string;
  details: string;
  status: IdeaStatus;
  /** When its status last changed; null while it never has. */
  statusChangedAt: Date | null;
  categoryId: string | null;
  categoryName: string | null;
  authorName: string | null;
  /** The address the author typed: the owner and members see it, never the public. */
  authorEmail: string | null;
  createdAt: Date;
  /** Confirmed votes (slice 1b). */
  votes: number;
  /** The idea this one was merged into (slice 3), declined since. */
  mergedInto: { id: string; title: string } | null;
  /** Comments the board shows. */
  comments: number;
  /** Of those, the ones visitors reported (slice 4b), for the owner to look at. */
  reported: number;
};

export type BoardChange =
  | { ok: true; jobIds: string[] }
  | { ok: false; error: "not_found" | "name_taken" | "too_many" };

/** The most ideas the dashboard lists in each group (waiting, on the board, declined). */
export const OWNER_IDEAS_LIMIT = 500;

/** The project's board with its categories in order, or null before it is opened. */
export async function getBoard(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
): Promise<BoardSettings | null> {
  const [found] = await db
    .select({
      id: board.id,
      enabled: board.enabled,
      allowNewIdeas: board.allowNewIdeas,
      on: board.digestsOn,
      week: board.digestWeek,
      sent: board.digestSent,
      followers: sql<number>`(${digestFollowers(workspaceId, sql`${board.id}`, projectId)})`,
    })
    .from(board)
    .where(and(eq(board.workspaceId, workspaceId), eq(board.projectId, projectId)));
  if (!found) return null;
  const { on, week, sent, followers, ...row } = found;
  const categories = await db
    .select({ id: ideaCategory.id, name: ideaCategory.name })
    .from(ideaCategory)
    .where(and(eq(ideaCategory.workspaceId, workspaceId), eq(ideaCategory.boardId, row.id)))
    .orderBy(asc(ideaCategory.position), asc(ideaCategory.name));
  return { ...row, categories, digest: { on, week, sent, followers } };
}

/**
 * Switches the board's weekly email on or off (slice 8). The caller checks the plan before
 * switching it on. Nothing public changes, so nothing is rebuilt.
 */
export async function setBoardDigests(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  on: boolean,
): Promise<BoardChange> {
  const rows = await db
    .update(board)
    .set({ digestsOn: on })
    .where(and(eq(board.workspaceId, workspaceId), eq(board.projectId, projectId)))
    .returning({ id: board.id });
  return rows.length === 0 ? { ok: false, error: "not_found" } : { ok: true, jobIds: [] };
}

/** Opens the project's board: made the first time, switched on again after that. */
export async function openBoard(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  projectId: string,
): Promise<BoardChange> {
  return db.transaction(async (tx): Promise<BoardChange> => {
    const [owned] = await tx
      .select({ id: project.id })
      .from(project)
      .where(and(eq(project.workspaceId, workspaceId), eq(project.id, projectId)));
    if (!owned) return { ok: false, error: "not_found" };
    await tx
      .insert(board)
      .values({ id: uuidv7(), workspaceId, projectId })
      .onConflictDoUpdate({ target: board.projectId, set: { enabled: true } });
    return { ok: true, jobIds: await queue(workspaceId, tx, key, projectId) };
  });
}

/** Switches the board on or off, and whether visitors may suggest ideas. */
export async function saveBoardSettings(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  projectId: string,
  settings: { enabled: boolean; allowNewIdeas: boolean },
): Promise<BoardChange> {
  return db.transaction(async (tx): Promise<BoardChange> => {
    const rows = await tx
      .update(board)
      .set(settings)
      .where(and(eq(board.workspaceId, workspaceId), eq(board.projectId, projectId)))
      .returning({ id: board.id });
    if (rows.length === 0) return { ok: false, error: "not_found" };
    return { ok: true, jobIds: await queue(workspaceId, tx, key, projectId) };
  });
}

/** A new category, last in order. The board row is locked so two adds count right. */
export async function addCategory(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  projectId: string,
  name: string,
): Promise<BoardChange> {
  return db.transaction(async (tx): Promise<BoardChange> => {
    const [row] = await tx
      .select({ id: board.id })
      .from(board)
      .where(and(eq(board.workspaceId, workspaceId), eq(board.projectId, projectId)))
      .for("update");
    if (!row) return { ok: false, error: "not_found" };
    const [stats] = await tx
      .select({ n: count(), last: sql<number>`coalesce(max(${ideaCategory.position}), -1)` })
      .from(ideaCategory)
      .where(and(eq(ideaCategory.workspaceId, workspaceId), eq(ideaCategory.boardId, row.id)));
    if ((stats?.n ?? 0) >= MAX_CATEGORIES) return { ok: false, error: "too_many" };
    const added = await tx
      .insert(ideaCategory)
      .values({
        id: uuidv7(),
        workspaceId,
        boardId: row.id,
        name,
        position: Number(stats?.last ?? -1) + 1,
      })
      .onConflictDoNothing()
      .returning({ id: ideaCategory.id });
    if (added.length === 0) return { ok: false, error: "name_taken" };
    return { ok: true, jobIds: await queue(workspaceId, tx, key, projectId) };
  });
}

export async function renameCategory(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  projectId: string,
  categoryId: string,
  name: string,
): Promise<BoardChange> {
  return db.transaction(async (tx): Promise<BoardChange> => {
    const taken = await tx
      .select({ id: ideaCategory.id })
      .from(ideaCategory)
      .innerJoin(board, and(eq(board.workspaceId, workspaceId), eq(board.id, ideaCategory.boardId)))
      .where(
        and(
          eq(ideaCategory.workspaceId, workspaceId),
          eq(board.projectId, projectId),
          sql`lower(${ideaCategory.name}) = lower(${name})`,
          sql`${ideaCategory.id} <> ${categoryId}`,
        ),
      );
    if (taken.length > 0) return { ok: false, error: "name_taken" };
    const rows = await tx
      .update(ideaCategory)
      .set({ name })
      .where(categoryOf(workspaceId, projectId, categoryId))
      .returning({ id: ideaCategory.id });
    if (rows.length === 0) return { ok: false, error: "not_found" };
    return { ok: true, jobIds: await queue(workspaceId, tx, key, projectId) };
  });
}

/** Removes a category; its ideas stay, without a category (the key clears only that). */
export async function removeCategory(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  projectId: string,
  categoryId: string,
): Promise<BoardChange> {
  return db.transaction(async (tx): Promise<BoardChange> => {
    const rows = await tx
      .delete(ideaCategory)
      .where(categoryOf(workspaceId, projectId, categoryId))
      .returning({ id: ideaCategory.id });
    if (rows.length === 0) return { ok: false, error: "not_found" };
    return { ok: true, jobIds: await queue(workspaceId, tx, key, projectId) };
  });
}

/**
 * The board's ideas in one status group (`pending` is the approval queue), newest first,
 * with their author's name and address.
 */
export async function listIdeas(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  group: "pending" | "public" | "declined",
): Promise<OwnerIdea[]> {
  const statuses =
    group === "public"
      ? sql`${idea.status} not in ('pending', 'declined')`
      : eq(idea.status, group);
  return selectOwnerIdeas(workspaceId, db, projectId, statuses)
    .orderBy(desc(idea.createdAt), desc(idea.id))
    .limit(OWNER_IDEAS_LIMIT);
}

/**
 * OwnerIdea rows of the project's board that `where` picks: each idea with its category,
 * author, confirmed votes and the idea it was merged into.
 */
export function selectOwnerIdeas(
  workspaceId: WorkspaceId,
  db: Db | Tx,
  projectId: string,
  where: SQL | undefined,
) {
  return db
    .select(ownerIdeaColumns(workspaceId))
    .from(idea)
    .innerJoin(board, and(eq(board.workspaceId, workspaceId), eq(board.id, idea.boardId)))
    .leftJoin(
      ideaCategory,
      and(eq(ideaCategory.workspaceId, workspaceId), eq(ideaCategory.id, idea.categoryId)),
    )
    .leftJoin(voter, and(eq(voter.workspaceId, workspaceId), eq(voter.id, idea.authorVoterId)))
    .leftJoin(
      mergedInto,
      and(eq(mergedInto.workspaceId, workspaceId), eq(mergedInto.id, idea.mergedIntoId)),
    )
    .where(and(eq(idea.workspaceId, workspaceId), eq(board.projectId, projectId), where));
}

const mergedInto = alias(idea, "merged_into");

/** An idea's confirmed votes, in a select from `idea`. */
export function confirmedVotes(workspaceId: WorkspaceId) {
  return sql<number>`(select count(*) from ${vote} where ${vote.workspaceId} = ${workspaceId} and ${vote.ideaId} = ${idea.id} and ${vote.confirmedAt} is not null)`.mapWith(
    Number,
  );
}

/** OwnerIdea's columns, for a select from `idea` joined to its category, author and merge. */
function ownerIdeaColumns(workspaceId: WorkspaceId) {
  return {
    id: idea.id,
    title: idea.title,
    details: idea.details,
    status: idea.status,
    statusChangedAt: idea.statusChangedAt,
    categoryId: idea.categoryId,
    categoryName: ideaCategory.name,
    authorName: voter.name,
    authorEmail: voter.emailNormalised,
    createdAt: idea.createdAt,
    votes: confirmedVotes(workspaceId),
    // Drizzle makes this null when the left join found no idea.
    mergedInto: { id: mergedInto.id, title: mergedInto.title },
    comments:
      sql<number>`(select count(*) from ${comment} where ${comment.workspaceId} = ${workspaceId} and ${comment.ideaId} = ${idea.id} and ${comment.confirmedAt} is not null and ${comment.hiddenAt} is null)`.mapWith(
        Number,
      ),
    reported:
      sql<number>`(select count(*) from ${comment} where ${comment.workspaceId} = ${workspaceId} and ${comment.ideaId} = ${idea.id} and ${comment.reportCount} > 0 and ${comment.hiddenAt} is null)`.mapWith(
        Number,
      ),
  };
}

/** How many ideas are in each group, for the filter's counts. */
export async function ideaCounts(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
): Promise<Record<"pending" | "public" | "declined", number>> {
  const rows = await db
    .select({ status: idea.status, n: count() })
    .from(idea)
    .innerJoin(board, and(eq(board.workspaceId, workspaceId), eq(board.id, idea.boardId)))
    .where(and(eq(idea.workspaceId, workspaceId), eq(board.projectId, projectId)))
    .groupBy(idea.status);
  const counts = { pending: 0, public: 0, declined: 0 };
  for (const r of rows) {
    const group = r.status === "pending" || r.status === "declined" ? r.status : "public";
    counts[group] += r.n;
  }
  return counts;
}

/**
 * Approves an idea (on the board, as open), declines it (off the board), or moves one on
 * the board along the roadmap (slice 5: planned, in progress, shipped; approve it first).
 * Records when, for the roadmap's order, and sends a change to webhooks (slice 10). An
 * idea merged into another stays declined: there is no unmerge.
 */
export async function setIdeaStatus(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  projectId: string,
  ideaId: string,
  status: BoardIdeaStatus | "declined",
): Promise<BoardChange> {
  return db.transaction(async (tx): Promise<BoardChange> => {
    const [current] = await tx
      .select({ status: idea.status })
      .from(idea)
      .where(
        and(
          eq(idea.workspaceId, workspaceId),
          eq(idea.id, ideaId),
          isNull(idea.mergedIntoId),
          status === "open" || status === "declined"
            ? undefined
            : inArray(idea.status, [...PUBLIC_IDEA_STATUSES]),
          sql`${idea.boardId} in (select id from board where workspace_id = ${workspaceId} and project_id = ${projectId})`,
        ),
      )
      .for("update");
    if (!current) return { ok: false, error: "not_found" };
    const [changed] = await tx
      .update(idea)
      .set({ status, statusChangedAt: sql`now()` })
      .where(and(eq(idea.workspaceId, workspaceId), eq(idea.id, ideaId)))
      .returning({ at: idea.statusChangedAt });
    const events =
      changed?.at && current.status !== status
        ? [statusChange(ideaId, changed.at, current.status, status)]
        : [];
    return {
      ok: true,
      jobIds: [
        ...(await queue(workspaceId, tx, key, projectId)),
        ...(await queueFeedbackWebhooks(tx, workspaceId, key, events)),
      ],
    };
  });
}

function categoryOf(workspaceId: WorkspaceId, projectId: string, categoryId: string) {
  return and(
    eq(ideaCategory.workspaceId, workspaceId),
    eq(ideaCategory.id, categoryId),
    sql`${ideaCategory.boardId} in (select id from board where workspace_id = ${workspaceId} and project_id = ${projectId})`,
  );
}

/** Queues the project's board rebuild now (an owner's change shows at once). */
export function queue(workspaceId: WorkspaceId, tx: Tx, key: CryptoKey, projectId: string) {
  return queueBoardSnapshots(
    tx,
    key,
    and(eq(board.workspaceId, workspaceId), eq(board.projectId, projectId)) ?? sql`false`,
    { force: true },
  );
}
