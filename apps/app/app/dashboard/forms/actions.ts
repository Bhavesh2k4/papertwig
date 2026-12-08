"use server";

import {
  CreateFormInput,
  DeleteFormInput,
  FORM_ERRORS,
  type FormProblem,
  formProblems,
  SaveDraftInput,
} from "@papertwig/core";
import { emptyForm } from "@papertwig/core/form-edit";
import { createForm, deleteForm, saveDraft } from "@papertwig/db/form";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { withWorkspace } from "@/lib/server.ts";
import type { FormState } from "../form-state.ts";

// Each action authorises itself: withWorkspace reads this request's session and returns
// the caller's workspace. The workspace never comes from the request, and a form or
// project id from another workspace is "not found". vinext refuses actions posted from
// another origin before they run, and caps their bodies at 1 MB; FormDraft caps a draft
// at 256 KB.

const LIST = "/dashboard/forms";

function field(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

export async function createFormAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const values = { name: field(formData, "name"), projectId: field(formData, "projectId") };
  const id = await withWorkspace(async ({ db, workspace }): Promise<FormState | string> => {
    const parsed = CreateFormInput.safeParse(values);
    if (!parsed.success) {
      const flat = z.flattenError(parsed.error).fieldErrors;
      return {
        status: "error",
        fields: { name: flat.name?.[0], projectId: flat.projectId?.[0] },
        values,
      };
    }
    const result = await createForm(workspace.id, db, { ...parsed.data, draft: emptyForm() });
    if (!result.ok)
      return { status: "error", fields: { projectId: FORM_ERRORS.projectNotFound }, values };
    return result.id;
  });
  if (typeof id !== "string") return id;
  revalidatePath(LIST);
  // redirect() throws, so it stays outside withWorkspace's database scope.
  redirect(`${LIST}/${id}`);
}

export async function deleteFormAction(_prev: FormState, formData: FormData): Promise<FormState> {
  return withWorkspace(async ({ db, workspace }) => {
    const parsed = DeleteFormInput.safeParse({ id: field(formData, "id") });
    if (!parsed.success) return { status: "error", message: FORM_ERRORS.notFound };
    const result = await deleteForm(workspace.id, db, parsed.data.id);
    if (!result.ok) return { status: "error", message: FORM_ERRORS.notFound };
    revalidatePath(LIST);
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
