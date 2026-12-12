"use server";

import {
  CreateProjectInput,
  DeleteProjectInput,
  PLANS,
  PROJECT_ERRORS,
  projectLimitMessage,
  RenameProjectInput,
} from "@papertwig/core";
import { createProject, deleteProject, renameProject } from "@papertwig/db/project";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { enqueue, outboxKey, withWorkspace } from "@/lib/server.ts";
import type { FormState } from "../../form-state.ts";

// Each action authorises itself: withWorkspace reads this request's session and returns
// the caller's workspace. The workspace never comes from form fields, and a project id
// from another workspace is "not found". vinext refuses actions posted from another
// origin (Origin must match Host) before they run.

const PATH = "/dashboard/projects";

function field(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

function fieldErrors(error: z.ZodError): FormState["fields"] {
  const flat = z.flattenError(error).fieldErrors as Record<string, string[] | undefined>;
  return { name: flat.name?.[0], slug: flat.slug?.[0] };
}

export async function createProjectAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = { name: field(formData, "name"), slug: field(formData, "slug") };
  return withWorkspace(async ({ db, workspace }) => {
    const parsed = CreateProjectInput.safeParse(values);
    if (!parsed.success) return { status: "error", fields: fieldErrors(parsed.error), values };
    const result = await createProject(workspace.id, db, workspace.plan, parsed.data);
    if (!result.ok && result.error === "limit_reached") {
      const message = projectLimitMessage(PLANS[workspace.plan].name, result.limit);
      return { status: "error", message, values };
    }
    if (!result.ok) return { status: "error", fields: { slug: PROJECT_ERRORS.slugTaken }, values };
    revalidatePath(PATH);
    return { status: "done" };
  });
}

export async function renameProjectAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const values = { name: field(formData, "name") };
  return withWorkspace(async ({ db, workspace }) => {
    const parsed = RenameProjectInput.safeParse({ id: field(formData, "id"), ...values });
    if (!parsed.success) {
      const fields = fieldErrors(parsed.error);
      if (fields?.name) return { status: "error", fields, values };
      return { status: "error", message: PROJECT_ERRORS.notFound, values };
    }
    const result = await renameProject(workspace.id, db, parsed.data.id, parsed.data.name);
    if (!result.ok) return { status: "error", message: PROJECT_ERRORS.notFound, values };
    revalidatePath(PATH);
    return { status: "done" };
  });
}

export async function deleteProjectAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  return withWorkspace(async ({ db, workspace }) => {
    const parsed = DeleteProjectInput.safeParse({ id: field(formData, "id") });
    if (!parsed.success) return { status: "error", message: PROJECT_ERRORS.notFound };
    const result = await deleteProject(workspace.id, db, await outboxKey(), parsed.data.id);
    if (!result.ok) return { status: "error", message: PROJECT_ERRORS.notFound };
    for (const id of result.jobIds) await enqueue(id); // KV copies and files
    revalidatePath(PATH);
    return { status: "done" };
  });
}
