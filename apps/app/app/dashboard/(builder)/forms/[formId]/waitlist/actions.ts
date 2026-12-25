"use server";

import { canManageWorkspace, WORKSPACE_ERRORS } from "@papertwig/core";
import {
  REMOVE_ERRORS,
  RemoveEntryInput,
  WaitlistOrderInput,
  WaitlistQuery,
} from "@papertwig/core/waitlist-owner";
import type { WaitlistOrder } from "@papertwig/core/waitlist-position";
import { setWaitlistOrder } from "@papertwig/db/waitlist-order";
import { removeWaitlistEntry } from "@papertwig/db/waitlist-owner";
import { log } from "@papertwig/platform/log";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { nudgePositions, withWorkspace } from "@/lib/server.ts";
import type { RemoveEntryState } from "./state.ts";

// Remove one person from a waitlist (Phase 4 slice 6): deletes the response they joined
// with, so their place, status link and referral count go and they can join again. With
// `friendsUpTo`, the people who joined through their link go too (owner, 2026-12-25).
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
    friendsUpTo: value(formData, "friendsUpTo") || undefined,
  });
  if (!parsed.success) return { status: "error", message: REMOVE_ERRORS.notFound };
  const { formId, entryId, friendsUpTo } = parsed.data;
  const { page, q } = WaitlistQuery.parse({
    page: value(formData, "page"),
    q: value(formData, "q"),
  });

  const removed = await withWorkspace(
    async ({ db, workspace }): Promise<number | "not_allowed"> =>
      canManageWorkspace(workspace.role)
        ? removeWaitlistEntry(workspace.id, db, formId, entryId, friendsUpTo)
        : "not_allowed",
  );
  if (removed === "not_allowed") return { status: "error", message: WORKSPACE_ERRORS.notAllowed };
  if (!removed) return { status: "error", message: REMOVE_ERRORS.notFound };
  log.info("waitlist.entry_removed", { formId, people: removed });
  await nudgePositions(); // committed: the places behind move up

  revalidatePath(`/dashboard/forms/${formId}`, "layout"); // the list and its Responses
  // redirect() throws, so it stays outside withWorkspace's database scope.
  const back = new URLSearchParams({ removed: String(removed) });
  if (q) back.set("q", q);
  if (page > 1) back.set("page", String(page));
  redirect(`/dashboard/forms/${formId}/waitlist?${back}`);
}

export type WaitlistOrderResult = { ok: true } | { ok: false; message: string };

/** Who gets in first on this waitlist. Applies at once; everyone's place follows in a minute or so. */
export async function setOrderAction(input: {
  formId: string;
  order: WaitlistOrder;
}): Promise<WaitlistOrderResult> {
  const parsed = WaitlistOrderInput.safeParse(input);
  const failed = { ok: false, message: "That could not be saved. Reload the page." } as const;
  if (!parsed.success) return failed;
  const { formId, order } = parsed.data;
  const saved = await withWorkspace(({ db, workspace }) =>
    setWaitlistOrder(workspace.id, db, formId, order),
  );
  if (!saved) return failed;
  await nudgePositions();
  revalidatePath(`/dashboard/forms/${formId}`, "layout");
  return { ok: true };
}
