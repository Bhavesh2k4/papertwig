"use server";

import {
  canManageWorkspace,
  deleteConfirmed,
  RenameWorkspaceInput,
  UpdateProfileInput,
  WORKSPACE_ERRORS,
} from "@papertwig/core";
import { deleteWorkspace, renameWorkspace } from "@papertwig/db/workspace-data";
import { log } from "@papertwig/platform/log";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { enqueue, outboxKey, withWorkspace } from "@/lib/server.ts";
import type { FormState } from "../../form-state.ts";
import { PROJECTS_HREF } from "../../nav";

// Each action authorises itself: withWorkspace reads this request's session and returns
// the caller's workspace and role. Nothing here takes a workspace or user id from the
// form. vinext refuses actions posted from another origin before they run.

function field(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

const nameError = (error: z.ZodError) =>
  (z.flattenError(error).fieldErrors as Record<string, string[] | undefined>).name?.[0];

// The sidebar shows both names, so the whole dashboard layout is refreshed.
const refresh = () => revalidatePath("/dashboard", "layout");

// Through Better Auth's own user API, so its hooks and checks run. Only the name is sent.
export async function updateProfileAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = { name: field(formData, "name") };
  return withWorkspace(async ({ auth, headers }) => {
    const parsed = UpdateProfileInput.safeParse(values);
    if (!parsed.success) {
      return { status: "error", fields: { name: nameError(parsed.error) }, values };
    }
    await auth.api.updateUser({ headers, body: { name: parsed.data.name } });
    refresh();
    return { status: "done" };
  });
}

export async function renameWorkspaceAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = { name: field(formData, "name") };
  return withWorkspace(async ({ db, workspace }) => {
    if (!canManageWorkspace(workspace.role)) {
      return { status: "error", message: WORKSPACE_ERRORS.notAllowed, values };
    }
    const parsed = RenameWorkspaceInput.safeParse(values);
    if (!parsed.success) {
      return { status: "error", fields: { name: nameError(parsed.error) }, values };
    }
    await renameWorkspace(workspace.id, db, parsed.data.name);
    refresh();
    return { status: "done" };
  });
}

// Deletes the caller's own workspace once they have typed its current name. The account
// stays; the next dashboard visit opens their next workspace, or makes a new, empty one if
// there is none (owner, slice 5; Phase 6b slice 2).
export async function deleteWorkspaceAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = { confirm: field(formData, "confirm") };
  const refused = await withWorkspace(async ({ db, workspace }): Promise<FormState | null> => {
    if (!canManageWorkspace(workspace.role)) {
      return { status: "error", message: WORKSPACE_ERRORS.notAllowed, values };
    }
    if (!deleteConfirmed(values.confirm, workspace.name)) {
      return { status: "error", fields: { confirm: WORKSPACE_ERRORS.confirmMismatch }, values };
    }
    const result = await deleteWorkspace(workspace.id, db, await outboxKey());
    if (result.ok) for (const id of result.jobIds) await enqueue(id); // KV copies, files
    log.info("workspace.deleted", { workspaceId: workspace.id });
    return null;
  });
  if (refused) return refused;
  refresh();
  // The next workspace is another one's, or new and empty: straight to Projects.
  redirect(PROJECTS_HREF);
}
