"use server";

import { hasFeature } from "@papertwig/core/plans";
import { firstProblems } from "@papertwig/core/testimonial";
import {
  INVITES_ERRORS,
  InviteCustomersInput,
  type InviteProblems,
  invitesAddedMessage,
} from "@papertwig/core/testimonial-invite";
import { addInvites, removeInvite } from "@papertwig/db/testimonial-invite";
import { log } from "@papertwig/platform/log";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { nudgeInvites, withWorkspace } from "@/lib/server.ts";

// A project's invites to leave a testimonial (Phase 10; core testimonial-invite.ts). Owner and
// members alike, as collecting is everyday work; each action authorises itself through the
// session's workspace. The jobs Worker sends them. Addresses are never logged.

export type InviteResult =
  | { ok: true; message: string }
  | { ok: false; message?: string | undefined; problems?: InviteProblems };

export async function inviteCustomersAction(input: unknown): Promise<InviteResult> {
  const parsed = InviteCustomersInput.safeParse(input);
  if (!parsed.success) {
    const { projectId, ...problems } = firstProblems(
      InviteCustomersInput.shape,
      parsed.error.issues,
    );
    const known = Object.keys(problems).length > 0;
    return {
      ok: false,
      message: projectId ?? (known ? undefined : INVITES_ERRORS.invalid),
      problems,
    };
  }
  const { projectId, emails, message } = parsed.data;
  const result = await withWorkspace(async ({ db, workspace }) => {
    if (!hasFeature(workspace.plan, "testimonialInvites"))
      return { ok: false, error: "plan" } as const;
    return addInvites(workspace.id, db, projectId, { emails, message });
  });
  if (!result.ok) {
    if (result.error === "waiting")
      return { ok: false, problems: { emails: INVITES_ERRORS.waiting } };
    return { ok: false, message: INVITES_ERRORS[result.error === "plan" ? "plan" : "notFound"] };
  }
  if (result.added > 0) await nudgeInvites();
  log.info("testimonial.invites.added", { projectId, count: result.added });
  revalidatePath("/dashboard", "layout");
  return { ok: true, message: invitesAddedMessage(result) };
}

const RemoveInput = z.object({ projectId: z.uuid(), id: z.uuid() });

/** Takes back an invite that never went out; why not, or null once it is gone. */
export async function removeInviteAction(input: unknown): Promise<string | null> {
  const parsed = RemoveInput.safeParse(input);
  if (!parsed.success) return INVITES_ERRORS.gone;
  const { projectId, id } = parsed.data;
  const removed = await withWorkspace(({ db, workspace }) =>
    removeInvite(workspace.id, db, projectId, id),
  );
  revalidatePath("/dashboard", "layout");
  return removed ? null : INVITES_ERRORS.gone;
}
