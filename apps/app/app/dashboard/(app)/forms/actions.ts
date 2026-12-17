"use server";

import {
  CreateFormInput,
  canManageWorkspace,
  DeleteFormInput,
  FORM_ERRORS,
  type FormProblem,
  formProblems,
  PublishFormInput,
  SaveDraftInput,
  WORKSPACE_ERRORS,
} from "@papertwig/core";
import { templateForm } from "@papertwig/core/form-templates";
import { createForm, deleteForm, publishForm, saveDraft } from "@papertwig/db/form";
import { log } from "@papertwig/platform/log";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { enqueue, outboxKey, withWorkspace } from "@/lib/server.ts";
import type { FormState } from "../../form-state.ts";

// Each action authorises itself: withWorkspace reads this request's session and returns
// the caller's workspace. The workspace never comes from the request, and a form or
// project id from another workspace is "not found". vinext refuses actions posted from
// another origin before they run, and caps their bodies at 1 MB; FormDraft caps a draft
// at 256 KB.

// The builder's address. Lists of forms (a project's Forms, Overview, the sidebar's counts)
// sit under the dashboard layout, so a change refreshes it all.
const BUILDER = "/dashboard/forms";
const refresh = () => revalidatePath("/dashboard", "layout");

function field(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

export async function createFormAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = {
    name: field(formData, "name"),
    projectId: field(formData, "projectId"),
    template: field(formData, "template"),
  };
  const id = await withWorkspace(async ({ db, workspace }): Promise<FormState | string> => {
    const parsed = CreateFormInput.safeParse(values);
    if (!parsed.success) {
      const flat = z.flattenError(parsed.error).fieldErrors;
      const message = flat.template?.[0];
      return {
        status: "error",
        ...(message ? { message } : {}),
        fields: { name: flat.name?.[0], projectId: flat.projectId?.[0] },
        values,
      };
    }
    // Kind and draft come from the server's template, picked by the checked name only.
    const { name, projectId, template } = parsed.data;
    const result = await createForm(workspace.id, db, {
      name,
      projectId,
      ...templateForm(template),
    });
    if (!result.ok)
      return { status: "error", fields: { projectId: FORM_ERRORS.projectNotFound }, values };
    return result.id;
  });
  if (typeof id !== "string") return id;
  refresh();
  // redirect() throws, so it stays outside withWorkspace's database scope.
  redirect(`${BUILDER}/${id}`);
}

export async function deleteFormAction(_prev: FormState, formData: FormData): Promise<FormState> {
  return withWorkspace(async ({ db, workspace }) => {
    if (!canManageWorkspace(workspace.role)) {
      return { status: "error", message: WORKSPACE_ERRORS.notAllowed };
    }
    const parsed = DeleteFormInput.safeParse({ id: field(formData, "id") });
    if (!parsed.success) return { status: "error", message: FORM_ERRORS.notFound };
    const result = await deleteForm(workspace.id, db, await outboxKey(), parsed.data.id);
    if (!result.ok) return { status: "error", message: FORM_ERRORS.notFound };
    for (const id of result.jobIds) await enqueue(id); // KV copies and files
    refresh();
    return { status: "done" };
  });
}

export type SaveResult =
  | { ok: true; revision: number; problems: FormProblem[] }
  | { ok: false; error: "not_found" | "conflict"; message: string }
  /** The draft's shape is wrong (an empty label, say); `problems` say where. Nothing saved. */
  | { ok: false; error: "invalid"; message: string; problems: FormProblem[] };

// Called by the builder's autosave with the whole draft. The draft must have the right
// shape; its logic may be broken (owner, slice 4: allow and flag), and the problems that
// would stop a publish come back with the new revision.
export async function saveDraftAction(input: unknown): Promise<SaveResult> {
  return withWorkspace(async ({ db, workspace }): Promise<SaveResult> => {
    const parsed = SaveDraftInput.safeParse(input);
    if (!parsed.success) {
      const problems = parsed.error.issues
        .filter((i) => i.path[0] === "draft" || i.path[0] === "name")
        .map((i) => {
          const path = i.path.filter((p): p is string | number => typeof p !== "symbol");
          // Paths inside the draft, as formProblems gives them; ["name"] for the name.
          return { path: path[0] === "draft" ? path.slice(1) : path, message: i.message };
        });
      return { ok: false, error: "invalid", message: FORM_ERRORS.invalid, problems };
    }
    const result = await saveDraft(workspace.id, db, parsed.data);
    if (!result.ok) {
      const message = result.error === "conflict" ? FORM_ERRORS.conflict : FORM_ERRORS.notFound;
      return { ok: false, error: result.error, message };
    }
    return { ok: true, revision: result.revision, problems: formProblems(parsed.data.draft) };
  });
}

export type PublishActionResult =
  | { ok: true; number: number }
  | { ok: false; error: "not_found" | "conflict"; message: string }
  /** What stops the draft from being published, as the builder's problems list shows it. */
  | { ok: false; error: "invalid"; message: string; problems: FormProblem[] };

// Publishes the saved draft at `revision` (the builder saves first). The draft is read and
// checked again inside the publish transaction, against the workspace's plan; nothing from
// the browser but the form id and revision is used. The live page reads the version from
// Postgres at once; the snapshot job copies it to KV for later views.
export async function publishFormAction(input: unknown): Promise<PublishActionResult> {
  return withWorkspace(async ({ db, workspace }): Promise<PublishActionResult> => {
    const parsed = PublishFormInput.safeParse(input);
    if (!parsed.success) return { ok: false, error: "not_found", message: FORM_ERRORS.notFound };
    const result = await publishForm(
      workspace.id,
      db,
      await outboxKey(),
      workspace.plan,
      parsed.data,
    );
    if (!result.ok) {
      if (result.error === "invalid") {
        return {
          ok: false,
          error: "invalid",
          message: "Fix the problems listed, then publish.",
          problems: result.problems,
        };
      }
      const message = result.error === "conflict" ? FORM_ERRORS.conflict : FORM_ERRORS.notFound;
      return { ok: false, error: result.error, message };
    }
    await enqueue(result.jobId);
    log.info("form.published", { formId: parsed.data.id, version: result.number });
    refresh();
    return { ok: true, number: result.number };
  });
}
