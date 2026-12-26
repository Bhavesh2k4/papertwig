import { type NewIdea, PUBLIC_IDEA_STATUSES } from "@papertwig/core/feedback";
import { and, asc, count, desc, eq, ilike, inArray, isNull, or, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { markCommentsDue } from "./comment-copy.ts";
import { type OwnerIdea, queue, selectOwnerIdeas } from "./feedback.ts";
import { queueFeedbackWebhooks, statusChange } from "./feedback-webhook.ts";
import { likePattern } from "./like.ts";
import type { Db } from "./outbox.ts";
import { board, comment, idea, ideaCategory, vote, voter } from "./schema/feedback.ts";
import type { WorkspaceId } from "./tenant.ts";

// Tenant repository for the owner's tools on one idea (Phase 7 slice 3): its page in the
// dashboard, who voted, the official reply, merging a duplicate, and adding an idea. Like feedback.ts, every statement is scoped by the workspace and the project's
// board, and each change queues the board's rebuild at once (`jobIds`).
//
// Nobody can add a vote for someone else (owner, 2026-12-26): every vote is the voter's own.

/** Voters on one page of an idea's list. */
export const VOTERS_PAGE = 10;

export type IdeaVoter = {
  id: string;
  name: string | null;
  email: string;
  /** False while the vote waits for its emailed link (it doesn't count yet). */
  confirmed: boolean;
  votedAt: Date;
};

export type OwnerIdeaPage = OwnerIdea & {
  reply: { text: string; at: Date } | null;
};

export type IdeaChange =
  | { ok: true; jobIds: string[] }
  | { ok: false; error: "not_found" | "merge_target" };

/** One idea of the project's board with its reply, or null when not found. */
export async function getIdea(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  ideaId: string,
): Promise<OwnerIdeaPage | null> {
  const [row] = await selectOwnerIdeas(workspaceId, db, projectId, eq(idea.id, ideaId));
  if (!row) return null;
  const [extra] = await db
    .select({ text: idea.officialReply, at: idea.repliedAt })
    .from(idea)
    .where(and(eq(idea.workspaceId, workspaceId), eq(idea.id, ideaId)));
  return {
    ...row,
    reply: extra?.text && extra.at ? { text: extra.text, at: extra.at } : null,
  };
}

export type IdeaVoters = {
  voters: IdeaVoter[];
  /** Everyone who voted, waiting votes too, and how many of them match `q`. */
  all: number;
  matched: number;
  /** The page shown: the last one when the one asked for is past it. */
  page: number;
};

/** A page of who voted for an idea, newest first; `q` is part of a name or an email. */
export async function listIdeaVoters(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  ideaId: string,
  { q, page: asked, size = VOTERS_PAGE }: { q: string; page: number; size?: number },
): Promise<IdeaVoters> {
  const pattern = likePattern(q);
  const match = q
    ? or(ilike(voter.name, pattern), ilike(voter.emailNormalised, pattern))
    : sql`true`;
  const theirs = and(
    eq(voter.workspaceId, workspaceId),
    eq(voter.projectId, projectId),
    eq(voter.id, vote.voterId),
  );
  const mine = and(eq(vote.workspaceId, workspaceId), eq(vote.ideaId, ideaId));
  const [counts] = await db
    .select({ all: count(), matched: sql<number>`count(*) filter (where ${match})::int` })
    .from(vote)
    .innerJoin(voter, theirs)
    .where(mine);
  const { all, matched } = counts ?? { all: 0, matched: 0 };
  const page = Math.min(asked, Math.max(1, Math.ceil(matched / size)));
  const voters = await db
    .select({
      id: voter.id,
      name: voter.name,
      email: voter.emailNormalised,
      confirmed: sql<boolean>`${vote.confirmedAt} is not null`,
      votedAt: vote.createdAt,
    })
    .from(vote)
    .innerJoin(voter, theirs)
    .where(and(mine, match))
    .orderBy(desc(vote.createdAt), asc(voter.id))
    .limit(size)
    .offset((page - 1) * size);
  return { voters, all, matched, page };
}

/** Saves the idea's official reply (dated now), or removes it when `text` is empty. */
export async function setIdeaReply(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  projectId: string,
  ideaId: string,
  text: string,
): Promise<IdeaChange> {
  return db.transaction(async (tx): Promise<IdeaChange> => {
    const rows = await tx
      .update(idea)
      .set(
        text === ""
          ? { officialReply: null, repliedAt: null }
          : { officialReply: text, repliedAt: sql`now()` },
      )
      .where(and(ideaOf(workspaceId, projectId, ideaId), isNull(idea.mergedIntoId)))
      .returning({ id: idea.id });
    if (rows.length === 0) return { ok: false, error: "not_found" };
    return { ok: true, jobIds: await queue(workspaceId, tx, key, projectId) };
  });
}

/**
 * Merges `sourceId` into `targetId`, for good (there is no unmerge): the source's votes
 * move to the target, each voter's once (a confirmed vote stays confirmed), its comments
 * move too (slice 4), and the source
 * is declined with `merged_into_id` set, so it leaves the board. Ideas merged into the
 * source before now point at the target, so a merge never chains. The target must be on the
 * board (a public status) and the source not merged already. Both rows are locked in id
 * order, so merges at once run one after the other without deadlock, and a visitor's vote
 * on the source waits and then finds it closed (public-vote.ts locks it for key share).
 */
export async function mergeIdea(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  projectId: string,
  sourceId: string,
  targetId: string,
): Promise<IdeaChange> {
  return db.transaction(async (tx): Promise<IdeaChange> => {
    if (sourceId === targetId) return { ok: false, error: "merge_target" };
    const rows = await tx
      .select({ id: idea.id, status: idea.status, mergedIntoId: idea.mergedIntoId })
      .from(idea)
      .where(
        and(
          eq(idea.workspaceId, workspaceId),
          inArray(idea.id, [sourceId, targetId]),
          boardOf(workspaceId, projectId),
        ),
      )
      .orderBy(asc(idea.id))
      .for("update");
    const source = rows.find((r) => r.id === sourceId);
    const target = rows.find((r) => r.id === targetId);
    if (!source || source.mergedIntoId !== null) return { ok: false, error: "not_found" };
    if (!target || !PUBLIC_IDEA_STATUSES.includes(target.status)) {
      return { ok: false, error: "merge_target" };
    }

    await tx.execute(sql`
      insert into ${vote} (workspace_id, idea_id, voter_id, confirmed_at, created_at)
      select workspace_id, ${targetId}, voter_id, confirmed_at, created_at
      from ${vote}
      where workspace_id = ${workspaceId} and idea_id = ${sourceId}
      on conflict (idea_id, voter_id)
      do update set confirmed_at = coalesce(vote.confirmed_at, excluded.confirmed_at)`);
    await tx.delete(vote).where(and(eq(vote.workspaceId, workspaceId), eq(vote.ideaId, sourceId)));
    // Comments move too, waiting ones included (slice 4); both ideas' copies are rewritten.
    await tx
      .update(comment)
      .set({ ideaId: targetId })
      .where(and(eq(comment.workspaceId, workspaceId), eq(comment.ideaId, sourceId)));
    await markCommentsDue(tx, workspaceId, [sourceId, targetId]);
    await tx
      .update(idea)
      .set({ mergedIntoId: targetId })
      .where(and(eq(idea.workspaceId, workspaceId), eq(idea.mergedIntoId, sourceId)));
    const [declined] = await tx
      .update(idea)
      .set({ status: "declined", mergedIntoId: targetId, statusChangedAt: sql`now()` })
      .where(and(eq(idea.workspaceId, workspaceId), eq(idea.id, sourceId)))
      .returning({ at: idea.statusChangedAt });
    const events =
      declined?.at && source.status !== "declined"
        ? [statusChange(sourceId, declined.at, source.status, "declined")]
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

/**
 * The owner's own idea: straight onto the board as open (no approval), at no votes. It has no
 * author, which only these have (a visitor's stays while their idea does), so the board shows
 * the project's name. A category not of this board is dropped.
 */
export async function addIdea(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  projectId: string,
  input: NewIdea,
): Promise<{ ok: true; ideaId: string; jobIds: string[] } | { ok: false; error: "not_found" }> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ id: board.id })
      .from(board)
      .where(and(eq(board.workspaceId, workspaceId), eq(board.projectId, projectId)));
    if (!row) return { ok: false, error: "not_found" } as const;
    const [category] = input.categoryId
      ? await tx
          .select({ id: ideaCategory.id })
          .from(ideaCategory)
          .where(
            and(
              eq(ideaCategory.workspaceId, workspaceId),
              eq(ideaCategory.boardId, row.id),
              eq(ideaCategory.id, input.categoryId),
            ),
          )
      : [];
    const ideaId = uuidv7();
    const [made] = await tx
      .insert(idea)
      .values({
        id: ideaId,
        workspaceId,
        boardId: row.id,
        categoryId: category?.id ?? null,
        title: input.title,
        details: input.details,
        status: "open",
      })
      .returning({ createdAt: idea.createdAt });
    if (!made) throw new Error("idea insert returned no row");
    const webhooks = await queueFeedbackWebhooks(tx, workspaceId, key, [
      { event: "feedback.idea.created", subjectId: ideaId, subjectAt: made.createdAt },
    ]);
    const jobIds = [...(await queue(workspaceId, tx, key, projectId)), ...webhooks];
    return { ok: true, ideaId, jobIds } as const;
  });
}

function boardOf(workspaceId: WorkspaceId, projectId: string) {
  return sql`${idea.boardId} in (select id from board where workspace_id = ${workspaceId} and project_id = ${projectId})`;
}

function ideaOf(workspaceId: WorkspaceId, projectId: string, ideaId: string) {
  return and(
    eq(idea.workspaceId, workspaceId),
    eq(idea.id, ideaId),
    boardOf(workspaceId, projectId),
  );
}
