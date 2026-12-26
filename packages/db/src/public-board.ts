import { isLocked } from "@papertwig/core";
import type { SubmitIdeaBody } from "@papertwig/core/feedback";
import { PLANS } from "@papertwig/core/plans";
import { normaliseEmail } from "@papertwig/core/waitlist";
import { canonicalEmail } from "@papertwig/core/waitlist-referral";
import { and, eq, inArray, type SQL, sql } from "drizzle-orm";
import { uuidv7 } from "uuidv7";
import { inAccountOf } from "./account.ts";
import { queueFeedbackWebhooks } from "./feedback-webhook.ts";
import { type Db, insertResolvedOutbox, type Tx } from "./outbox.ts";
import { olderProjects } from "./project-order.ts";
import { member } from "./schema/auth.ts";
import { board, idea, ideaCategory, voter } from "./schema/feedback.ts";
import { project } from "./schema/project.ts";
import { workspacePlan } from "./workspace.ts";

// The feedback board seen from outside a signed-in workspace (Phase 7; ARCHITECTURE.md,
// Feedback board): the pages Worker (a visitor's idea, queueing a rebuild), the owner's
// changes (queueing one, or the copy's delete) and billing (a plan change). The snapshot
// itself is built in board-build.ts. Not a tenant repository: the workspace comes from the host's project (its
// globally unique slug), the outbox row's board, or the paying account; never from request
// input (AGENTS.md).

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

export type SlugBoard = {
  boardId: string;
  workspaceId: string;
  projectId: string;
  projectName: string;
  allowNewIdeas: boolean;
  /** Enabled and its project not locked: it takes ideas (if allowed) and votes. */
  open: boolean;
};

/** A picture kept for this project's board page (Phase 10), for its public address. */
export async function findBoardImage(
  db: Db,
  projectSlug: string,
  imageId: string,
): Promise<{ workspaceId: string; projectId: string; contentType: string } | null> {
  const [row] = await db
    .select({ workspaceId: board.workspaceId, projectId: board.projectId, page: board.page })
    .from(board)
    .innerJoin(
      project,
      and(eq(project.workspaceId, board.workspaceId), eq(project.id, board.projectId)),
    )
    .where(eq(project.slug, projectSlug));
  const files = row?.page?.files;
  const contentType = files && Object.hasOwn(files, imageId) ? files[imageId] : undefined;
  if (!row || !contentType) return null;
  return { workspaceId: row.workspaceId, projectId: row.projectId, contentType };
}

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
  /** `webhookJobIds`: the idea's webhook jobs (slice 10), to enqueue now. */
  | { ok: true; ideaId: string; webhookJobIds: string[] }
  | { ok: false; error: "not_found" | "closed" };

/**
 * A visitor's idea for the board at `projectSlug`: checked against the board as it is now
 * (open, taking ideas, its project not locked), then stored as `pending`, for the approval
 * queue, with its author as the project's voter for that inbox (made if new; a name given
 * replaces the one kept). A category not of this board is dropped. Nothing public changes,
 * so no snapshot is queued; its webhooks (slice 10), sealed with `key`, are.
 */
export async function submitIdea(
  db: Db,
  key: CryptoKey,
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
    const [made] = await tx
      .insert(idea)
      .values({
        id,
        workspaceId: ws,
        boardId: row.boardId,
        categoryId: category?.id ?? null,
        authorVoterId: author.id,
        title: input.title,
        details: input.details,
      })
      .returning({ createdAt: idea.createdAt });
    if (!made) throw new Error("idea insert returned no row");
    const webhookJobIds = await queueFeedbackWebhooks(tx, ws, key, [
      { event: "feedback.idea.created", subjectId: id, subjectAt: made.createdAt },
    ]);
    return { ok: true, ideaId: id, webhookJobIds };
  });
}
