"use server";

import {
  BOARD_IDEA_STATUSES,
  CategoryId,
  CategoryName,
  IdeaId,
  MAX_CATEGORIES,
} from "@papertwig/core/feedback";
import { hasFeature } from "@papertwig/core/plans";
import {
  addCategory,
  type BoardChange,
  openBoard,
  removeCategory,
  renameCategory,
  saveBoardSettings,
  setBoardDigests,
  setIdeaStatus,
} from "@papertwig/db/feedback";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { enqueue, outboxKey, withWorkspace } from "@/lib/server.ts";
import type { FormState } from "../../../../form-state.ts";

// A project's feedback board (Phase 7 slice 1a): open it, its settings and categories, and
// the approval queue. Each action authorises itself through the session's workspace
// (withWorkspace); a project, idea or category of another workspace is "not found". Open to
// members as well as the owner (owner, 2026-12-18): moderating ideas is everyday work.
// Each change queues a rebuild of the public board, enqueued at once.

const ProjectId = z.uuid();

const MESSAGES: Record<Exclude<BoardChange, { ok: true }>["error"], string> = {
  not_found: "That board, idea or category no longer exists. Reload the page.",
  name_taken: "There is already a category with that name.",
  too_many: `A board can have up to ${MAX_CATEGORIES} categories.`,
};

function field(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

async function done(result: BoardChange, values?: FormState["values"]): Promise<FormState> {
  if (!result.ok) return { status: "error", message: MESSAGES[result.error], values };
  for (const id of result.jobIds) await enqueue(id);
  revalidatePath("/dashboard", "layout");
  return { status: "done" };
}

export async function openBoardAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const project = ProjectId.safeParse(field(formData, "projectId"));
  if (!project.success) return { status: "error", message: MESSAGES.not_found };
  return withWorkspace(async ({ db, workspace }) =>
    done(await openBoard(workspace.id, db, await outboxKey(), project.data)),
  );
}

export async function saveBoardSettingsAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const project = ProjectId.safeParse(field(formData, "projectId"));
  if (!project.success) return { status: "error", message: MESSAGES.not_found };
  const settings = {
    enabled: field(formData, "enabled") === "on",
    allowNewIdeas: field(formData, "allowNewIdeas") === "on",
  };
  return withWorkspace(async ({ db, workspace }) =>
    done(await saveBoardSettings(workspace.id, db, await outboxKey(), project.data, settings)),
  );
}

/**
 * The board's weekly email (slice 8): on a paid plan only (core plans.ts); switching it off
 * always works, so a downgraded workspace can still turn it off.
 */
export async function saveDigestsAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const project = ProjectId.safeParse(field(formData, "projectId"));
  if (!project.success) return { status: "error", message: MESSAGES.not_found };
  const on = field(formData, "digestsOn") === "on";
  return withWorkspace(async ({ db, workspace }) => {
    if (on && !hasFeature(workspace.plan, "feedbackDigest")) {
      return {
        status: "error",
        message: "The weekly email is on paid plans. Upgrade to switch it on.",
      };
    }
    return done(await setBoardDigests(workspace.id, db, project.data, on));
  });
}

export async function addCategoryAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const typed = field(formData, "name");
  const values = { name: typed };
  const project = ProjectId.safeParse(field(formData, "projectId"));
  if (!project.success) return { status: "error", message: MESSAGES.not_found, values };
  const name = CategoryName.safeParse(typed);
  if (!name.success) {
    return { status: "error", fields: { name: name.error.issues[0]?.message }, values };
  }
  return withWorkspace(async ({ db, workspace }) =>
    done(await addCategory(workspace.id, db, await outboxKey(), project.data, name.data), values),
  );
}

export async function renameCategoryAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const typed = field(formData, "name");
  const values = { name: typed };
  const project = ProjectId.safeParse(field(formData, "projectId"));
  const category = CategoryId.safeParse(field(formData, "categoryId"));
  if (!project.success || !category.success) {
    return { status: "error", message: MESSAGES.not_found, values };
  }
  const name = CategoryName.safeParse(typed);
  if (!name.success) {
    return { status: "error", fields: { name: name.error.issues[0]?.message }, values };
  }
  return withWorkspace(async ({ db, workspace }) =>
    done(
      await renameCategory(
        workspace.id,
        db,
        await outboxKey(),
        project.data,
        category.data,
        name.data,
      ),
      values,
    ),
  );
}

export async function removeCategoryAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const project = ProjectId.safeParse(field(formData, "projectId"));
  const category = CategoryId.safeParse(field(formData, "categoryId"));
  if (!project.success || !category.success) {
    return { status: "error", message: MESSAGES.not_found };
  }
  return withWorkspace(async ({ db, workspace }) =>
    done(await removeCategory(workspace.id, db, await outboxKey(), project.data, category.data)),
  );
}

const Decision = z.enum([...BOARD_IDEA_STATUSES, "declined"]);

/**
 * Approve (on the board) or decline (off it) one idea, or move one on the board along the
 * roadmap (slice 5: planned, in progress, shipped).
 */
export async function setIdeaStatusAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const project = ProjectId.safeParse(field(formData, "projectId"));
  const idea = IdeaId.safeParse(field(formData, "ideaId"));
  const status = Decision.safeParse(field(formData, "status"));
  if (!project.success || !idea.success || !status.success) {
    return { status: "error", message: MESSAGES.not_found };
  }
  return withWorkspace(async ({ db, workspace }) =>
    done(
      await setIdeaStatus(
        workspace.id,
        db,
        await outboxKey(),
        project.data,
        idea.data,
        status.data,
      ),
    ),
  );
}
