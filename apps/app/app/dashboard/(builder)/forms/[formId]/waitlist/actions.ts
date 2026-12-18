"use server";

import { canManageWorkspace, WORKSPACE_ERRORS } from "@papertwig/core";
import { REMOVE_ERRORS, RemoveEntryInput, WaitlistQuery } from "@papertwig/core/waitlist-owner";
import { removeWaitlistEntry } from "@papertwig/db/waitlist-owner";
import { log } from "@papertwig/platform/log";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { nudgePositions, withWorkspace } from "@/lib/server.ts";
import type { RemoveEntryState } from "./state.ts";

// Remove one person from a waitlist (Phase 4 slice 6): deletes the response they joined
// with, so their place, status link and referral count go and they can join again.
// Authorised here: withWorkspace reads this request's session and gives the caller's
// workspace; a form or entry id of another workspace, or of a plain form, removes nothing
// and reads as "no longer on the list". Done, it returns to the same page of the list.

const value = (formData: FormData, key: string) => {
  const v = formData.get(key);
  return typeof v === "string" ? v : "";
};

export async function removeEntryAction(
  _prev: RemoveEntryState,
  formData: FormData,
): Promise<RemoveEntryState> {
  const parsed = RemoveEntryInput.safeParse({
    formId: value(formData, "formId"),
    entryId: value(formData, "entryId"),
  });
  if (!parsed.success) return { status: "error", message: REMOVE_ERRORS.notFound };
  const { formId, entryId } = parsed.data;
  const { after } = WaitlistQuery.parse({ after: value(formData, "after") });

  const removed = await withWorkspace(
    async ({ db, workspace }): Promise<boolean | "not_allowed"> =>
      canManageWorkspace(workspace.role)
        ? removeWaitlistEntry(workspace.id, db, formId, entryId)
        : "not_allowed",
  );
  if (removed === "not_allowed") return { status: "error", message: WORKSPACE_ERRORS.notAllowed };
  if (!removed) return { status: "error", message: REMOVE_ERRORS.notFound };
  log.info("waitlist.entry_removed", { formId });
  await nudgePositions(); // committed: the places behind move up

  revalidatePath(`/dashboard/forms/${formId}`, "layout"); // the list and its Responses
  // redirect() throws, so it stays outside withWorkspace's database scope.
  const back = new URLSearchParams({ removed: "1" });
  if (after !== undefined) back.set("after", String(after));
  redirect(`/dashboard/forms/${formId}/waitlist?${back}`);
}
