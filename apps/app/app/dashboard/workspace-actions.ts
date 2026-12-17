"use server";

import { CreateWorkspaceInput, workspaceLimitMessage } from "@papertwig/core";
import { createWorkspace, setOpenWorkspace } from "@papertwig/db/workspace";
import { log } from "@papertwig/platform/log";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { withWorkspace } from "@/lib/server.ts";
import type { FormState } from "./form-state.ts";
import { PROJECTS_HREF } from "./nav";

// Making and opening workspaces (Phase 6b slice 2), from the sidebar's workspace menu. Both
// act for the signed-in user only: the workspace limit is their own plan's, and only a
// workspace they belong to can be opened. Either way the page goes to Projects, since the
// one open before belongs to the other workspace.

const after = () => {
  revalidatePath("/dashboard", "layout");
  redirect(PROJECTS_HREF);
};

export async function createWorkspaceAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const name = formData.get("name");
  const values = { name: typeof name === "string" ? name : "" };
  const refused = await withWorkspace(
    async ({ db, userId, sessionId }): Promise<FormState | null> => {
      const parsed = CreateWorkspaceInput.safeParse(values);
      if (!parsed.success) {
        const fields = z.flattenError(parsed.error).fieldErrors;
        return { status: "error", fields: { name: fields.name?.[0] }, values };
      }
      const made = await createWorkspace(db, userId, parsed.data.name);
      if (!made.ok) {
        return { status: "error", message: workspaceLimitMessage(made.limit, made.used), values };
      }
      await setOpenWorkspace(db, userId, sessionId, made.id);
      log.info("workspace.created", { workspaceId: made.id });
      return null;
    },
  );
  if (refused) return refused;
  after();
  return { status: "done" };
}

const Id = z.string().min(1).max(64);

/** Opens one of the user's workspaces in this login. Anything else changes nothing. */
export async function openWorkspaceAction(workspaceId: unknown): Promise<void> {
  const id = Id.safeParse(workspaceId);
  if (!id.success) return;
  await withWorkspace(({ db, userId, sessionId }) =>
    setOpenWorkspace(db, userId, sessionId, id.data),
  );
  after();
}
