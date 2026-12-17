"use server";

import { canManageWorkspace, WORKSPACE_ERRORS } from "@papertwig/core";
import { leaveWorkspace, removeMember } from "@papertwig/db/members";
import { log } from "@papertwig/platform/log";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { withWorkspace } from "@/lib/server.ts";
import type { FormState } from "../../../form-state.ts";
import { PROJECTS_HREF } from "../../../nav";

// Settings › People (Phase 6b slice 3a). The workspace and the caller come from the
// session; the form sends only the membership to remove. Only the owner removes; only a
// member leaves (the owner deletes the workspace instead).

const MembershipId = z.string().min(1).max(64);

export async function removePersonAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const id = MembershipId.safeParse(formData.get("id"));
  if (!id.success) return { status: "error", message: WORKSPACE_ERRORS.memberGone };
  return withWorkspace(async ({ db, workspace }) => {
    if (!canManageWorkspace(workspace.role)) {
      return { status: "error", message: WORKSPACE_ERRORS.notAllowed };
    }
    if (!(await removeMember(workspace.id, db, id.data))) {
      return { status: "error", message: WORKSPACE_ERRORS.memberGone };
    }
    log.info("workspace.member_removed", { workspaceId: workspace.id });
    revalidatePath("/dashboard", "layout");
    return { status: "done" };
  });
}

export async function leaveWorkspaceAction(_prev: FormState): Promise<FormState> {
  const left = await withWorkspace(async ({ db, workspace, userId }) => {
    const ok = await leaveWorkspace(workspace.id, db, userId);
    if (ok) log.info("workspace.member_left", { workspaceId: workspace.id });
    return ok;
  });
  // An owner has no member row to drop.
  if (!left) return { status: "error", message: WORKSPACE_ERRORS.notAllowed };
  revalidatePath("/dashboard", "layout");
  // The next workspace they belong to opens, or a new empty one of their own.
  redirect(PROJECTS_HREF);
}
