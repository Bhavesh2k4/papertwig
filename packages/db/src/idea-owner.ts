import {
  type CustomerIdea,
  type CustomerVote,
  PUBLIC_IDEA_STATUSES,
} from "@papertwig/core/feedback";
import { normaliseEmail } from "@papertwig/core/waitlist";
import { canonicalEmail } from "@papertwig/core/waitlist-referral";
import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { markCommentsDue } from "./comment-copy.ts";
import { type OwnerIdea, queue, selectOwnerIdeas } from "./feedback.ts";
import { queueFeedbackWebhooks, statusChange } from "./feedback-webhook.ts";
import type { Db, Tx } from "./outbox.ts";
import { board, comment, idea, ideaCategory, vote, voter } from "./schema/feedback.ts";
import type { WorkspaceId } from "./tenant.ts";

// Tenant repository for the owner's tools on one idea (Phase 7 slice 3): its page in the
// dashboard, the official reply, merging a duplicate, and adding an idea or a vote for a
// customer. Like feedback.ts, every statement is scoped by the workspace and the project's
// board, and each change queues the board's rebuild at once (`jobIds`).
//
// An address the owner adds gets no email: its voter stays unconfirmed (so the hourly
// cleanup keeps it only while it has a vote or an idea) and nothing goes to the outbox but
// the rebuild. Its votes count at once; the person confirms only if they vote themselves.

/** The most voters an idea's page lists, newest first. */
export const IDEA_VOTERS_LIMIT = 500;

export type IdeaVoter = {
  id: string;
  name: string | null;
  email: string;
  /** False while the vote waits for its emailed link (it doesn't count yet). */
  confirmed: boolean;
  votedAt: Date;
};

export type OwnerIdeaPage = OwnerIdea & {
  categoryId: string | null;
  reply: { text: string; at: Date } | null;
  voters: IdeaVoter[];
};

export type IdeaChange =
  | { ok: true; jobIds: string[] }
  | { ok: false; error: "not_found" | "merge_target" | "already_voted" };

/** One idea of the project's board with its reply and voters, or null when not found. */
export async function getIdea(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  ideaId: string,
): Promise<OwnerIdeaPage | null> {
  const [row] = await selectOwnerIdeas(workspaceId, db, projectId, eq(idea.id, ideaId));
  if (!row) return null;
  const [extra] = await db
    .select({ categoryId: idea.categoryId, text: idea.officialReply, at: idea.repliedAt })
    .from(idea)
    .where(and(eq(idea.workspaceId, workspaceId), eq(idea.id, ideaId)));
  const voters = await db
    .select({
      id: voter.id,
      name: voter.name,
      email: voter.emailNormalised,
      confirmed: sql<boolean>`${vote.confirmedAt} is not null`,
      votedAt: vote.createdAt,
    })
    .from(vote)
    .innerJoin(voter, and(eq(voter.workspaceId, workspaceId), eq(voter.id, vote.voterId)))
    .where(and(eq(vote.workspaceId, workspaceId), eq(vote.ideaId, ideaId)))
    .orderBy(desc(vote.createdAt), asc(voter.id))
    .limit(IDEA_VOTERS_LIMIT);
  return {
    ...row,
    categoryId: extra?.categoryId ?? null,
    reply: extra?.text && extra.at ? { text: extra.text, at: extra.at } : null,
    voters,
  };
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
 * A vote for a customer on an idea on the board, by their address: counted at once, under
 * the project's voter for that inbox (made if new, unconfirmed; a name given replaces the
 * one kept). `already_voted` when that voter's vote already counts; a waiting one now counts.
 */
export async function addCustomerVote(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  projectId: string,
  ideaId: string,
  input: CustomerVote,
): Promise<IdeaChange> {
  return db.transaction(async (tx): Promise<IdeaChange> => {
    // Locked for key share, like a visitor's vote: a merge of this idea waits or is waited for.
    const [found] = await tx
      .select({ id: idea.id })
      .from(idea)
      .where(
        and(
          ideaOf(workspaceId, projectId, ideaId),
          inArray(idea.status, [...PUBLIC_IDEA_STATUSES]),
        ),
      )
      .for("key share");
    if (!found) return { ok: false, error: "not_found" };
    const voterId = await upsertVoter(workspaceId, tx, projectId, input);
    const counted = await tx
      .insert(vote)
      .values({ workspaceId, ideaId, voterId, confirmedAt: sql`now()` })
      .onConflictDoUpdate({
        target: [vote.ideaId, vote.voterId],
        set: { confirmedAt: sql`now()` },
        setWhere: isNull(vote.confirmedAt),
      })
      .returning({ ideaId: vote.ideaId });
    if (counted.length === 0) return { ok: false, error: "already_voted" };
    return { ok: true, jobIds: await queue(workspaceId, tx, key, projectId) };
  });
}

/**
 * An idea for a customer: straight onto the board as open (no approval), with the customer
 * as its author and their vote counted. A category not of this board is dropped.
 */
export async function addCustomerIdea(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  projectId: string,
  input: CustomerIdea,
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
    const voterId = await upsertVoter(workspaceId, tx, projectId, input);
    const ideaId = uuidv7();
    const [made] = await tx
      .insert(idea)
      .values({
        id: ideaId,
        workspaceId,
        boardId: row.id,
        categoryId: category?.id ?? null,
        authorVoterId: voterId,
        title: input.title,
        details: input.details,
        status: "open",
      })
      .returning({ createdAt: idea.createdAt });
    if (!made) throw new Error("idea insert returned no row");
    await tx.insert(vote).values({ workspaceId, ideaId, voterId, confirmedAt: sql`now()` });
    const webhooks = await queueFeedbackWebhooks(tx, workspaceId, key, [
      { event: "feedback.idea.created", subjectId: ideaId, subjectAt: made.createdAt },
    ]);
    const jobIds = [...(await queue(workspaceId, tx, key, projectId)), ...webhooks];
    return { ok: true, ideaId, jobIds } as const;
  });
}

/** The project's voter for this inbox, made if new (unconfirmed, no link sent). */
async function upsertVoter(
  workspaceId: WorkspaceId,
  tx: Tx,
  projectId: string,
  input: CustomerVote,
): Promise<string> {
  const email = normaliseEmail(input.email);
  const [row] = await tx
    .insert(voter)
    .values({
      id: uuidv7(),
      workspaceId,
      projectId,
      emailNormalised: email,
      emailCanonical: canonicalEmail(email),
      name: input.name === "" ? null : input.name,
    })
    .onConflictDoUpdate({
      target: [voter.projectId, voter.emailCanonical],
      set: { name: sql`coalesce(excluded.name, ${voter.name})`, updatedAt: sql`now()` },
    })
    .returning({ id: voter.id });
  if (!row) throw new Error("voter upsert returned no row");
  return row.id;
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
