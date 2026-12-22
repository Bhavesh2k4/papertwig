"use server";

import { CommentId } from "@papertwig/core/comment";
import { type CommentChange, deleteComment, setCommentHidden } from "@papertwig/db/comment-owner";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { enqueue, outboxKey, withWorkspace } from "@/lib/server.ts";
import type { FormState } from "../../../../form-state.ts";

// The owner's tools on comments (Phase 7 slice 4b): hide, show and delete. Each action
// authorises itself through the session's workspace (withWorkspace); another workspace's
// project or comment is "not found". Open to members, like the other moderation. Each change
// rebuilds the public board at once, so a hidden comment is gone within about a minute.

const ProjectId = z.uuid();
const NOT_FOUND = "That comment no longer exists. Reload the page.";

function field(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

async function done(result: CommentChange): Promise<FormState> {
  if (!result.ok) return { status: "error", message: NOT_FOUND };
  for (const id of result.jobIds) await enqueue(id);
  revalidatePath("/dashboard", "layout");
  return { status: "done" };
}

function ids(formData: FormData) {
  const project = ProjectId.safeParse(field(formData, "projectId"));
  const comment = CommentId.safeParse(field(formData, "commentId"));
  return project.success && comment.success
    ? { projectId: project.data, commentId: comment.data }
    : null;
}

/** Hides the comment from the board (`hidden=1`), or shows it again (`hidden=0`). */
export async function setCommentHiddenAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const found = ids(formData);
  if (!found) return { status: "error", message: NOT_FOUND };
  const hidden = field(formData, "hidden") === "1";
  return withWorkspace(async ({ db, workspace }) =>
    done(
      await setCommentHidden(
        workspace.id,
        db,
        await outboxKey(),
        found.projectId,
        found.commentId,
        hidden,
      ),
    ),
  );
}

/** Deletes the comment for good. */
export async function deleteCommentAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const found = ids(formData);
  if (!found) return { status: "error", message: NOT_FOUND };
  return withWorkspace(async ({ db, workspace }) =>
    done(
      await deleteComment(workspace.id, db, await outboxKey(), found.projectId, found.commentId),
    ),
  );
}
