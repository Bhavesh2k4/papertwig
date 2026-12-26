import {
  BOARD_PAGE_LIMITS,
  type BoardPage,
  boardPageOf,
  keptBoardPage,
  mayUseBlocks,
  NO_BLOCKS,
  type StoredBoardPage,
} from "@papertwig/core/board-page";
import type { PlanKey } from "@papertwig/core/plans";
import type { AvatarType } from "@papertwig/core/testimonial";
import { and, eq } from "drizzle-orm";
import { queue } from "./feedback.ts";
import type { Db, Tx } from "./outbox.ts";
import { board } from "./schema/feedback.ts";
import type { WorkspaceId } from "./tenant.ts";

// Tenant repository for the blocks around a project's feedback board (Phase 10; core
// board-page.ts), on the board's row. What visitors get is in the board's copy (board-build.ts).
// A picture's file goes to R2 first, then its id is kept here; saving the page lets go of the
// ones it does not use, whose files the caller deletes.

const own = (workspaceId: WorkspaceId, projectId: string) =>
  and(eq(board.workspaceId, workspaceId), eq(board.projectId, projectId));

async function lockPage(workspaceId: WorkspaceId, tx: Tx, projectId: string) {
  const [row] = await tx
    .select({ page: board.page })
    .from(board)
    .where(own(workspaceId, projectId))
    .for("update");
  return row;
}

/** The blocks as saved, or null when there is no such board. */
export async function boardPage(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
): Promise<BoardPage | null> {
  const [row] = await db
    .select({ page: board.page })
    .from(board)
    .where(own(workspaceId, projectId));
  return row ? boardPageOf(row.page) : null;
}

export type SaveBoardPageResult =
  | { ok: true; jobIds: string[]; page: BoardPage; unused: string[] }
  | { ok: false; error: "not_found" | "plan" };

export async function saveBoardPage(
  workspaceId: WorkspaceId,
  db: Db,
  key: CryptoKey,
  projectId: string,
  page: BoardPage,
  plan: PlanKey,
): Promise<SaveBoardPageResult> {
  return db.transaction(async (tx): Promise<SaveBoardPageResult> => {
    const row = await lockPage(workspaceId, tx, projectId);
    if (!row) return { ok: false, error: "not_found" };
    if (!mayUseBlocks(page, boardPageOf(row.page), plan)) return { ok: false, error: "plan" };
    const { stored, unused } = keptBoardPage(page, row.page?.files ?? {});
    await tx.update(board).set({ page: stored }).where(own(workspaceId, projectId));
    const jobIds = await queue(workspaceId, tx, key, projectId);
    return { ok: true, jobIds, page: boardPageOf(stored), unused };
  });
}

/**
 * Keeps a picture for the page to use once saved. Past the most a board keeps, the oldest one
 * the saved page does not use goes; `unused` is its id, for the caller to delete the file.
 */
export async function keepBoardImage(
  workspaceId: WorkspaceId,
  db: Db,
  projectId: string,
  image: { id: string; type: AvatarType },
): Promise<{ ok: true; unused: string[] } | { ok: false }> {
  return db.transaction(async (tx) => {
    const row = await lockPage(workspaceId, tx, projectId);
    if (!row) return { ok: false };
    const stored: StoredBoardPage = row.page ?? { ...NO_BLOCKS, files: {} };
    const room = BOARD_PAGE_LIMITS.files - 1 - Object.keys(stored.files).length;
    // Ids are in order of time (newTestimonialId).
    const unused =
      room < 0 ? keptBoardPage(stored, stored.files).unused.toSorted().slice(0, -room) : [];
    const kept = Object.entries(stored.files).filter(([id]) => !unused.includes(id));
    const files = { ...Object.fromEntries(kept), [image.id]: image.type };
    await tx
      .update(board)
      .set({ page: { ...stored, files } })
      .where(own(workspaceId, projectId));
    return { ok: true, unused };
  });
}
