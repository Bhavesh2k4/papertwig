"use server";

import { BOARD_PAGE_ERRORS, type BoardPage, SaveBoardPage } from "@papertwig/core/board-page";
import { saveBoardPage } from "@papertwig/db/board-page";
import { avatarKey, deleteFiles } from "@papertwig/platform/files";
import { revalidatePath } from "next/cache";
import { enqueue, outboxKey, uploads, withWorkspace } from "@/lib/server.ts";

export type SavedBoardPage = { ok: true; page: BoardPage } | { ok: false; message: string };

/**
 * The blocks around the feedback board (Phase 10; core board-page.ts), all at once. It
 * authorises itself through the session's workspace: another workspace's project is "not
 * found". Open to members, as the board's switches are. Rebuilds the public board, then
 * deletes the pictures the page no longer uses.
 */
export async function saveBoardPageAction(input: unknown): Promise<SavedBoardPage> {
  const parsed = SaveBoardPage.safeParse(input);
  if (!parsed.success) {
    return { ok: false, message: parsed.error.issues[0]?.message ?? BOARD_PAGE_ERRORS.invalid };
  }
  const { projectId, page } = parsed.data;
  return withWorkspace(async ({ db, workspace }): Promise<SavedBoardPage> => {
    const saved = await saveBoardPage(
      workspace.id,
      db,
      await outboxKey(),
      projectId,
      page,
      workspace.plan,
    );
    if (!saved.ok) {
      const { logoPlan, notFound } = BOARD_PAGE_ERRORS;
      return { ok: false, message: saved.error === "plan" ? logoPlan : notFound };
    }
    for (const id of saved.jobIds) await enqueue(id);
    if (saved.unused.length > 0) {
      const keys = saved.unused.map((id) => avatarKey(workspace.id, projectId, id));
      await deleteFiles(uploads(), keys);
    }
    revalidatePath("/dashboard", "layout");
    return { ok: true, page: saved.page };
  });
}
