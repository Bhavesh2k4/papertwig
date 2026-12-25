"use server";

import { canManageWorkspace, WORKSPACE_ERRORS } from "@papertwig/core";
import { actionMessage, RESPONSE_ERRORS, ResponsesInput } from "@papertwig/core/inbox";
import { lockedPast } from "@papertwig/core/plans";
import {
  deleteSubmissions,
  markSubmissionsSpam,
  restoreSubmissions,
} from "@papertwig/db/submission";
import { log } from "@papertwig/platform/log";
import { revalidatePath } from "next/cache";
import { withWorkspace } from "@/lib/server.ts";
import type { ResponsesState } from "./state.ts";

// Delete, move to Spam and restore, for one response or several. Authorised here:
// withWorkspace reads this request's session and gives the caller's workspace; a form or
// response id of another workspace changes nothing and reads as "no longer there".

const value = (formData: FormData, key: string) => {
  const v = formData.get(key);
  return typeof v === "string" ? v : "";
};

export async function responsesAction(
  _prev: ResponsesState,
  formData: FormData,
): Promise<ResponsesState> {
  const parsed = ResponsesInput.safeParse({
    formId: value(formData, "formId"),
    action: value(formData, "action"),
    ids: formData.getAll("ids").filter((v) => typeof v === "string"),
  });
  if (!parsed.success) return { status: "error", message: RESPONSE_ERRORS.invalid };
  const { formId, action, ids } = parsed.data;

  const state = await withWorkspace(async ({ db, workspace }): Promise<ResponsesState> => {
    if (action === "delete") {
      // Deleting is the owner's; a member may move to Spam and back (core canManageWorkspace).
      if (!canManageWorkspace(workspace.role)) {
        return { status: "error", message: WORKSPACE_ERRORS.notAllowed };
      }
      const n = await deleteSubmissions(workspace.id, db, formId, ids);
      if (n === 0) return { status: "error", message: RESPONSE_ERRORS.notFound };
      log.info("responses.deleted", { formId, count: n });
      return { status: "done", message: actionMessage(action, n) };
    }
    if (action === "spam") {
      const n = await markSubmissionsSpam(workspace.id, db, formId, ids);
      if (n === 0) return { status: "error", message: RESPONSE_ERRORS.notFound };
      return { status: "done", message: actionMessage(action, n) };
    }
    const r = await restoreSubmissions(workspace.id, db, formId, ids, {
      responsesLimit: lockedPast(workspace.plan),
      now: new Date(),
    });
    if (r.restored === 0) return { status: "error", message: RESPONSE_ERRORS.notFound };
    const hidden =
      r.overQuota === 0
        ? ""
        : ` ${r.overQuota === 1 ? "1 is" : `${r.overQuota} are`} locked: this month's responses are used up.`;
    return { status: "done", message: `${actionMessage(action, r.restored)}${hidden}` };
  });

  revalidatePath(`/dashboard/forms/${formId}/responses`);
  return state;
}
